/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

import { NextResponse } from 'next/server';

import { resolveUrl } from '@/lib/live';
import {
  cancelResponseBody,
  type ProxyNetworkPolicy,
  resolveDefaultProxyPolicy,
  validateProxyUrlServerSide,
} from '@/lib/server/ssrf';

export const DEFAULT_STREAM_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

export const PREVIEW_QUALITY_ORDER: Record<string, number> = {
  QHD: 1,
  FHD: 2,
  HD: 3,
  SD: 4,
  LD: 5,
};

export interface ResolveRedirectOptions {
  maxRedirects?: number;
  timeoutMs?: number;
  policy?: ProxyNetworkPolicy;
  userAgent?: string;
  logPrefix?: string;
  fetchImpl?: typeof fetch;
}

function resolveRedirectLocation(currentUrl: string, location: string): string {
  return new URL(location, currentUrl).href;
}

/**
 * 使用 HEAD 请求逐跳跟随重定向获取最终 URL（绝不降级为无校验 redirect: 'follow'）。
 * HEAD 不支持（405/501）或请求异常时，降级使用 GET（redirect: 'manual' + 逐跳校验 + 单跳超时）并立即 cancel body。
 */
export async function resolveRedirectFinalUrl(
  url: string,
  options: ResolveRedirectOptions = {}
): Promise<string> {
  const {
    maxRedirects = 5,
    timeoutMs = 10000,
    policy = resolveDefaultProxyPolicy('configured-source'),
    userAgent = DEFAULT_STREAM_USER_AGENT,
    logPrefix = '[stream-proxy]',
    fetchImpl = fetch,
  } = options;

  let currentUrl = url;
  if (!(await validateProxyUrlServerSide(currentUrl, { policy }))) {
    console.warn(`${logPrefix} 初始 URL 未通过安全校验，跳过重定向解析`);
    return currentUrl;
  }

  const fetchHop = async (
    targetUrl: string,
    method: 'HEAD' | 'GET'
  ): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchImpl(targetUrl, {
        method,
        redirect: 'manual',
        headers: {
          'User-Agent': userAgent,
        },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let redirectCount = 0;
  let useGetFallback = false;

  while (redirectCount < maxRedirects) {
    let response: Response | null = null;

    if (!useGetFallback) {
      // 1) HEAD 请求跟随重定向（无响应体，成本低）
      try {
        response = await fetchHop(currentUrl, 'HEAD');
      } catch (error) {
        console.log(
          `${logPrefix} HEAD 请求失败，降级使用逐跳手动 GET:`,
          (error as Error).message
        );
      }
    }

    // 2) 服务器不支持 HEAD（返回 405/501 或直接抛错）时，降级为手动逐跳 GET（redirect: 'manual'）
    if (!response || response.status === 405 || response.status === 501) {
      if (response) {
        cancelResponseBody(response);
      }
      useGetFallback = true;
      try {
        response = await fetchHop(currentUrl, 'GET');
      } catch (error) {
        console.error(
          `${logPrefix} 获取最终 URL 失败:`,
          error instanceof Error ? error.message : 'Unknown error'
        );
        return currentUrl;
      }
    }

    const status = response.status;
    const location = response.headers.get('location');
    cancelResponseBody(response);

    if (status >= 300 && status < 400) {
      if (!location) {
        return currentUrl;
      }

      let nextUrl: string;
      try {
        nextUrl = resolveRedirectLocation(currentUrl, location);
      } catch {
        return currentUrl;
      }

      if (!(await validateProxyUrlServerSide(nextUrl, { policy }))) {
        console.warn(`${logPrefix} 拦截不安全的重定向目标，停止跟随`);
        return currentUrl;
      }

      currentUrl = nextUrl;
      redirectCount++;
    } else {
      return currentUrl;
    }
  }

  return currentUrl;
}

export interface PreviewQuality {
  name: string;
  url: string;
}

/**
 * 从视频预览响应或任务列表中提取已完成且非空的清晰度列表，按 QHD > FHD > HD > SD > LD 排序
 */
export function extractSortedPreviewQualities(
  previewDataOrTasks: any
): PreviewQuality[] {
  const taskList = Array.isArray(previewDataOrTasks)
    ? previewDataOrTasks
    : previewDataOrTasks?.data?.video_preview_play_info
        ?.live_transcoding_task_list;

  if (!Array.isArray(taskList) || taskList.length === 0) {
    return [];
  }

  return taskList
    .filter((task: any) => task?.status === 'finished')
    .map((task: any) => ({
      name: String(task.template_id ?? ''),
      url: String(task.url ?? ''),
    }))
    .filter((quality: PreviewQuality) => quality.url.trim() !== '')
    .sort(
      (a: PreviewQuality, b: PreviewQuality) =>
        (PREVIEW_QUALITY_ORDER[a.name] || 999) -
        (PREVIEW_QUALITY_ORDER[b.name] || 999)
    );
}

export interface SelectBestPreviewVideoUrlOptions {
  disableVideoPreview?: boolean;
  getPreviewData: () => Promise<any>;
  getDirectUrl: () => Promise<string>;
  logPrefix?: string;
}

export interface SelectBestPreviewVideoUrlResult {
  url: string;
  qualities?: PreviewQuality[];
  isPreview: boolean;
}

/**
 * 统一优先视频预览流（QHD > FHD > HD > SD > LD），禁用或失败时自动降级到直连
 */
export async function selectBestPreviewVideoUrl(
  options: SelectBestPreviewVideoUrlOptions
): Promise<SelectBestPreviewVideoUrlResult> {
  const {
    disableVideoPreview = false,
    getPreviewData,
    getDirectUrl,
    logPrefix = '[stream-proxy]',
  } = options;

  if (disableVideoPreview) {
    const url = await getDirectUrl();
    return { url, isPreview: false };
  }

  try {
    const previewData = await getPreviewData();
    const taskList = Array.isArray(previewData)
      ? previewData
      : previewData?.data?.video_preview_play_info?.live_transcoding_task_list;
    if (!Array.isArray(taskList) || taskList.length === 0) {
      throw new Error('未找到可用的播放链接');
    }

    const qualities = extractSortedPreviewQualities(taskList);
    if (qualities.length === 0) {
      throw new Error('未找到已完成的播放链接');
    }

    return {
      url: qualities[0].url,
      qualities,
      isPreview: true,
    };
  } catch (error) {
    console.log(
      `${logPrefix} 视频预览流失败，降级到直连方法:`,
      (error as Error).message
    );
    const url = await getDirectUrl();
    return { url, isPreview: false };
  }
}

export interface UpstreamStreamResponseOptions {
  filename: string;
  defaultContentType?: string;
  logPrefix?: string;
  logInterrupt?: boolean;
}

/**
 * 统一流式响应头复制 + TransformStream 可中断管道传输
 */
export function createUpstreamStreamResponse(
  upstreamResponse: Response,
  options: UpstreamStreamResponseOptions
): NextResponse {
  const contentType =
    upstreamResponse.headers.get('content-type') ||
    options.defaultContentType ||
    'video/mp4';

  const headers = new Headers();
  headers.set('Content-Type', contentType);

  const contentLength = upstreamResponse.headers.get('content-length');
  if (contentLength) {
    headers.set('Content-Length', contentLength);
  }

  const acceptRanges = upstreamResponse.headers.get('accept-ranges');
  if (acceptRanges) {
    headers.set('Accept-Ranges', acceptRanges);
  }

  const contentRange = upstreamResponse.headers.get('content-range');
  if (contentRange) {
    headers.set('Content-Range', contentRange);
  }

  headers.set('Content-Disposition', `inline; filename="${options.filename}"`);

  const reader = upstreamResponse.body?.getReader();
  if (!reader) {
    return NextResponse.json({ error: '无法读取视频流' }, { status: 500 });
  }

  const { readable, writable } = new TransformStream();

  // 异步管道传输，确保在客户端断开时清理资源
  (async () => {
    const writer = writable.getWriter();
    try {
      let done = false;
      while (!done) {
        const chunk = await reader.read();
        done = chunk.done;
        if (!done) {
          await writer.write(chunk.value);
        }
      }
    } catch (error) {
      if (options.logInterrupt && options.logPrefix) {
        console.log(
          `${options.logPrefix} 流传输中断:`,
          error instanceof Error ? error.message : 'Unknown error'
        );
      }
      // 取消上游 fetch，停止继续下载
      try {
        await reader.cancel();
      } catch {
        // 忽略取消错误
      }
    } finally {
      // 确保资源被释放
      try {
        reader.releaseLock();
        await writer.close();
      } catch {
        // 忽略关闭错误
      }
    }
  })();

  return new NextResponse(readable, {
    status: upstreamResponse.status,
    headers,
  });
}

export function getProxyBaseFromRequest(
  request: Request,
  proxyPath: string
): string {
  const referer = request.headers.get('referer');
  let protocol = 'http';
  if (referer) {
    try {
      const refererUrl = new URL(referer);
      protocol = refererUrl.protocol.replace(':', '');
    } catch {
      // ignore
    }
  }

  const host = request.headers.get('host');
  return `${protocol}://${host}${proxyPath}`;
}

export interface RewriteM3u8PlaylistOptions {
  content: string;
  baseUrl: string;
  proxyBase: string;
  sourceParamName: 'apextv-source' | 'source';
  source: string;
  allowCORS?: boolean;
  resolveUrlFn?: (baseUrl: string, relativePath: string) => string;
}

function rewriteTagUri(
  line: string,
  baseUrl: string,
  proxyBase: string,
  endpoint: 'segment' | 'key',
  sourceParamName: string,
  source: string,
  allowCORS: boolean,
  resolveUrlFn: (baseUrl: string, relativePath: string) => string
): string {
  const uriMatch = line.match(/URI="([^"]+)"/);
  if (!uriMatch) return line;
  const resolvedUrl = resolveUrlFn(baseUrl, uriMatch[1]);
  const proxyUrl = allowCORS
    ? resolvedUrl
    : `${proxyBase}/${endpoint}?url=${encodeURIComponent(resolvedUrl)}&${sourceParamName}=${source}`;
  return line.replace(uriMatch[0], `URI="${proxyUrl}"`);
}

/**
 * 重写 M3U8 播放列表中的分片、MAP、KEY 及嵌套流地址
 */
export function rewriteM3u8Playlist(
  options: RewriteM3u8PlaylistOptions
): string {
  const {
    content,
    baseUrl,
    proxyBase,
    sourceParamName,
    source,
    allowCORS = false,
    resolveUrlFn = resolveUrl,
  } = options;

  const lines = content.split('\n');
  const rewrittenLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();

    // 处理 TS 片段 URL 和其他媒体文件
    if (line && !line.startsWith('#')) {
      const resolvedUrl = resolveUrlFn(baseUrl, line);
      const proxyUrl = allowCORS
        ? resolvedUrl
        : `${proxyBase}/segment?url=${encodeURIComponent(resolvedUrl)}&${sourceParamName}=${source}`;
      rewrittenLines.push(proxyUrl);
      continue;
    }

    // 处理 EXT-X-MAP 标签中的 URI
    if (line.startsWith('#EXT-X-MAP:')) {
      line = rewriteTagUri(
        line,
        baseUrl,
        proxyBase,
        'segment',
        sourceParamName,
        source,
        allowCORS,
        resolveUrlFn
      );
    }

    // 处理 EXT-X-KEY 标签中的 URI
    if (line.startsWith('#EXT-X-KEY:')) {
      line = rewriteTagUri(
        line,
        baseUrl,
        proxyBase,
        'key',
        sourceParamName,
        source,
        allowCORS,
        resolveUrlFn
      );
    }

    // 处理嵌套的 M3U8 文件 (EXT-X-STREAM-INF)
    if (line.startsWith('#EXT-X-STREAM-INF:')) {
      rewrittenLines.push(line);
      if (i + 1 < lines.length) {
        i++;
        const nextLine = lines[i].trim();
        if (nextLine && !nextLine.startsWith('#')) {
          const resolvedUrl = resolveUrlFn(baseUrl, nextLine);
          const proxyUrl = `${proxyBase}/m3u8?url=${encodeURIComponent(resolvedUrl)}&${sourceParamName}=${source}`;
          rewrittenLines.push(proxyUrl);
        } else {
          rewrittenLines.push(nextLine);
        }
      }
      continue;
    }

    rewrittenLines.push(line);
  }

  return rewrittenLines.join('\n');
}

/**
 * 将上游分片流包装为支持取消清理资源的透传 ReadableStream
 */
export function createPassthroughSegmentStream(
  bodyStream: ReadableStream<Uint8Array> | null
): ReadableStream<Uint8Array> {
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  let isCancelled = false;

  const cleanup = () => {
    if (reader) {
      try {
        reader.releaseLock();
      } catch {
        // reader 可能已经被释放，忽略错误
      }
      reader = null;
    }
  };

  return new ReadableStream<Uint8Array>({
    start(controller) {
      if (!bodyStream) {
        controller.close();
        return;
      }

      reader = bodyStream.getReader();

      function pump() {
        if (isCancelled || !reader) {
          return;
        }

        reader
          .read()
          .then(({ done, value }) => {
            if (isCancelled) {
              return;
            }

            if (done) {
              controller.close();
              cleanup();
              return;
            }

            controller.enqueue(value);
            pump();
          })
          .catch((error) => {
            if (!isCancelled) {
              controller.error(error);
              cleanup();
            }
          });
      }

      pump();
    },
    cancel() {
      isCancelled = true;
      cleanup();

      if (bodyStream) {
        try {
          bodyStream.cancel();
        } catch {
          // 忽略取消时的错误
        }
      }
    },
  });
}
