/* eslint-disable no-console,@typescript-eslint/no-explicit-any */

import { NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { getBaseUrl } from '@/lib/live';
import {
  buildProxyM3u8Headers,
  buildProxyStreamHeaders,
} from '@/lib/server/proxy-headers';
import {
  cancelResponseBody,
  isProxyTimeoutError,
  ProxyResponseSizeLimitError,
  readResponseTextWithLimit,
  resolveDefaultProxyPolicy,
  safeProxyFetch,
  SsrfBlockedError,
} from '@/lib/server/ssrf';
import {
  getProxyBaseFromRequest,
  rewriteM3u8Playlist,
} from '@/lib/stream-proxy';

export const runtime = 'nodejs';

const MAX_M3U8_BYTES = 2 * 1024 * 1024; // 2MB

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get('url');
  const source = searchParams.get('source'); // 视频源key

  if (!url) {
    return NextResponse.json({ error: 'Missing url' }, { status: 400 });
  }

  if (!source) {
    return NextResponse.json({ error: 'Missing source' }, { status: 400 });
  }

  // 检查该视频源是否启用了代理模式
  const config = await getConfig();
  const videoSource = config.SourceConfig?.find((s: any) => s.key === source);

  if (!videoSource) {
    return NextResponse.json({ error: 'Source not found' }, { status: 404 });
  }

  if (!videoSource.proxyMode) {
    return NextResponse.json(
      { error: 'Proxy mode not enabled for this source' },
      { status: 403 }
    );
  }

  let response: Response | null = null;
  let responseUsed = false;

  try {
    const decodedUrl = decodeURIComponent(url);

    response = await safeProxyFetch(decodedUrl, {
      cache: 'no-cache',
      credentials: 'same-origin',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Referer: decodedUrl,
      },
      policy: resolveDefaultProxyPolicy('untrusted'),
      timeoutMs: 15000,
      signal: request.signal,
    });

    if (!response.ok) {
      return NextResponse.json(
        { error: 'Failed to fetch m3u8' },
        { status: 500 }
      );
    }

    const contentType = response.headers.get('Content-Type') || '';
    // rewrite m3u8
    if (
      contentType.toLowerCase().includes('mpegurl') ||
      contentType.toLowerCase().includes('octet-stream') ||
      decodedUrl.includes('.m3u8')
    ) {
      // 获取最终的响应URL（处理重定向后的URL）
      const finalUrl = response.url || decodedUrl;
      const m3u8Content = await readResponseTextWithLimit(
        response,
        MAX_M3U8_BYTES
      );
      responseUsed = true; // 标记 response 已被使用

      // 使用最终的响应URL作为baseUrl，而不是原始的请求URL
      const baseUrl = getBaseUrl(finalUrl);

      // 重写 M3U8 内容
      const modifiedContent = rewriteM3u8Playlist({
        content: m3u8Content,
        baseUrl,
        proxyBase: getProxyBaseFromRequest(request, '/api/proxy/vod'),
        sourceParamName: 'source',
        source,
      });

      const headers = buildProxyM3u8Headers(contentType || undefined);
      return new Response(modifiedContent, { headers });
    }

    // just proxy
    const headers = buildProxyStreamHeaders(
      response.headers.get('Content-Type') || 'application/vnd.apple.mpegurl'
    );
    headers.set('Cache-Control', 'no-cache');

    responseUsed = true;
    // 直接返回视频流
    return new Response(response.body, {
      status: 200,
      headers,
    });
  } catch (error) {
    if (error instanceof SsrfBlockedError) {
      return NextResponse.json(
        { error: 'Proxy request to local or invalid network is forbidden' },
        { status: 403 }
      );
    }
    if (error instanceof ProxyResponseSizeLimitError) {
      return NextResponse.json(
        { error: 'M3U8 playlist exceeds size limit' },
        { status: 413 }
      );
    }
    if (isProxyTimeoutError(error)) {
      return NextResponse.json(
        { error: 'Upstream request timed out' },
        { status: 504 }
      );
    }
    return NextResponse.json(
      { error: 'Failed to fetch m3u8' },
      { status: 500 }
    );
  } finally {
    // 确保 response 被正确关闭以释放资源
    if (response && !responseUsed) {
      cancelResponseBody(response);
    }
  }
}
