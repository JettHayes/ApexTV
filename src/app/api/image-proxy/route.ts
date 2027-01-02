/* eslint-disable @typescript-eslint/no-explicit-any */

import { HttpsProxyAgent } from 'https-proxy-agent';
import { NextResponse } from 'next/server';
import nodeFetch from 'node-fetch';

import {
  BANGUMI_FALLBACK_MIRROR,
  getBangumiImagePath,
  resolveDefaultBangumiServerProxyMode,
} from '@/lib/bangumi-mirrors';
import { getBangumiMirrors } from '@/lib/bangumi-mirrors.server';
import { getConfig } from '@/lib/config';
import { isEdgeRuntimeEnvironment } from '@/lib/runtime-env';
import {
  cancelResponseBody,
  isProxyTimeoutError,
  ProxyResponseSizeLimitError,
  readResponseBufferWithLimit,
  resolveDefaultProxyPolicy,
  safeProxyFetch,
  SsrfBlockedError,
} from '@/lib/server/ssrf';
import { normalizeApiBaseUrl } from '@/lib/url';

export const runtime = 'nodejs';

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15MB

function applyBangumiImageBaseUrl(
  imageUrl: string,
  imageBaseUrl?: string
): string {
  const normalizedBaseUrl = normalizeApiBaseUrl(imageBaseUrl);
  if (!normalizedBaseUrl) {
    return imageUrl;
  }

  if (imageUrl.startsWith(`${normalizedBaseUrl}/`)) {
    return imageUrl;
  }

  return `${normalizedBaseUrl}/${imageUrl}`;
}

function isBangumiImageUrl(url: string): boolean {
  if (getBangumiImagePath(url) !== null) return true;
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return (
      hostname === 'lain.bgm.tv' ||
      hostname === 'r.bgm.tv' ||
      hostname === 'bgm.lat' ||
      hostname === 'lain.agm.lat' ||
      hostname.endsWith('.bgm.tv') ||
      hostname.endsWith('.bangumi.tv') ||
      hostname.endsWith('.bgm.lat')
    );
  } catch {
    return false;
  }
}

function isAllowedImageContentType(contentType: string | null): boolean {
  if (!contentType) return true;
  const mime = contentType.split(';')[0].trim().toLowerCase();
  if (!mime) return true;
  if (mime === 'image/svg+xml' || mime.startsWith('image/svg')) {
    return false;
  }
  return /^(?:image\/|application\/octet-stream|binary\/octet-stream)/.test(
    mime
  );
}

const MAX_IMAGE_MIRROR_ATTEMPTS = 3;
const IMAGE_MIRROR_PER_ATTEMPT_MS = 4000;
const IMAGE_MIRROR_TOTAL_BUDGET_MS = 10000;

function isKuwoImageUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    const normalizedHost = hostname.toLowerCase();
    return (
      (protocol === 'http:' || protocol === 'https:') &&
      (normalizedHost === 'kwcdn.kuwo.cn' ||
        normalizedHost.endsWith('.kwcdn.kuwo.cn'))
    );
  } catch {
    return false;
  }
}

async function fetchImage(
  imageUrl: string,
  options?: { source?: string; signal?: AbortSignal }
): Promise<Response> {
  const isBangumiImage =
    options?.source === 'bangumi' || isBangumiImageUrl(imageUrl);
  const isKuwoImage = isKuwoImageUrl(imageUrl);
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
    Referer: isBangumiImage
      ? 'https://bgm.tv/'
      : isKuwoImage
      ? 'http://www.kuwo.cn/'
      : 'https://movie.douban.com/',
  };

  const config = isBangumiImage ? await getConfig() : null;
  const mode =
    config?.SiteConfig.BangumiServerProxyMode ||
    resolveDefaultBangumiServerProxyMode(
      config?.SiteConfig.BangumiApiBaseUrl,
      config?.SiteConfig.BangumiImageBaseUrl
    );
  const imagePath = isBangumiImage ? getBangumiImagePath(imageUrl) : null;
  const mirrorUrls =
    isBangumiImage && mode === 'sakura' && imagePath
      ? (await getBangumiMirrors(config?.SiteConfig.BangumiProxy)).mirrors
          .concat(BANGUMI_FALLBACK_MIRROR)
          .map((mirror) => `${mirror.lainUrl}${imagePath}`)
      : [];
  const rawTargetUrl = isBangumiImage
    ? mode === 'custom-baseurl'
      ? applyBangumiImageBaseUrl(imageUrl, config?.SiteConfig.BangumiImageBaseUrl)
      : imageUrl
    : imageUrl;
  // 酷我 CDN HTTPS 证书异常，统一降级为 HTTP 访问
  const targetUrl = isKuwoImage
    ? rawTargetUrl.replace(/^https:/i, 'http:')
    : rawTargetUrl;

  const isEdge = isEdgeRuntimeEnvironment();
  const proxy = config?.SiteConfig.BangumiProxy?.trim();
  const agent =
    proxy && isBangumiImage && !isEdge
      ? new HttpsProxyAgent(proxy, {
          timeout: 30000,
          keepAlive: false,
        })
      : undefined;

  const policy = resolveDefaultProxyPolicy('untrusted');

  const fetchImageUrl = (url: string, timeoutMs?: number) => {
    const effectiveTimeout = Math.max(
      1000,
      timeoutMs ?? 15000
    );
    return safeProxyFetch(url, {
      headers,
      policy,
      timeoutMs: effectiveTimeout,
      signal: options?.signal,
      fetchImpl:
        !isBangumiImage || isEdge
          ? undefined
          : (hopUrl, hopInit) => {
              const hopHeaders: Record<string, string> = {};
              new Headers(hopInit?.headers).forEach((v, k) => {
                hopHeaders[k] = v;
              });
              return nodeFetch(hopUrl, {
                ...(hopInit as any),
                headers: hopHeaders,
                agent,
              }) as unknown as Promise<Response>;
            },
    });
  };

  if (!mirrorUrls.length) return fetchImageUrl(targetUrl);

  const uniqueMirrorUrls = Array.from(new Set(mirrorUrls)).slice(
    0,
    MAX_IMAGE_MIRROR_ATTEMPTS
  );
  const deadline = Date.now() + IMAGE_MIRROR_TOTAL_BUDGET_MS;
  for (const mirrorUrl of uniqueMirrorUrls) {
    const remainingMs = deadline - Date.now();
    if (remainingMs < 500) break;
    try {
      const response = await fetchImageUrl(
        mirrorUrl,
        Math.min(IMAGE_MIRROR_PER_ATTEMPT_MS, remainingMs)
      );
      if (
        response.ok &&
        isAllowedImageContentType(response.headers.get('content-type'))
      ) {
        return response;
      }
      cancelResponseBody(response);
    } catch {
      // Try the next automatically selected mirror.
    }
  }
  const fallbackTimeout = Math.max(
    3000,
    Math.min(8000, deadline - Date.now())
  );
  return fetchImageUrl(targetUrl, fallbackTimeout);
}

// OrionTV 兼容接口
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const imageUrl = searchParams.get('url');
  const source = searchParams.get('source') || undefined;

  if (!imageUrl) {
    return NextResponse.json({ error: 'Missing image URL' }, { status: 400 });
  }

  const isKuwoImage = isKuwoImageUrl(imageUrl);
  if (source === 'kuwo' && !isKuwoImage) {
    return NextResponse.json(
      { error: 'Disallowed Kuwo image host' },
      { status: 403 }
    );
  }

  try {
    const imageResponse = await fetchImage(imageUrl, {
      source,
      signal: request.signal,
    });

    if (!imageResponse.ok) {
      cancelResponseBody(imageResponse);
      return NextResponse.json(
        { error: imageResponse.statusText },
        { status: imageResponse.status }
      );
    }

    const contentType = imageResponse.headers.get('content-type');
    if (!isAllowedImageContentType(contentType)) {
      cancelResponseBody(imageResponse);
      return NextResponse.json(
        { error: 'Upstream returned non-image content' },
        { status: 502 }
      );
    }

    if (!imageResponse.body) {
      return NextResponse.json(
        { error: 'Image response has no body' },
        { status: 500 }
      );
    }

    const imageBytes = await readResponseBufferWithLimit(
      imageResponse,
      MAX_IMAGE_BYTES
    );

    // 创建响应头
    const headers = new Headers();
    headers.set(
      'Content-Type',
      contentType || 'application/octet-stream'
    );
    headers.set('Content-Length', String(imageBytes.byteLength));
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Content-Security-Policy', "sandbox; default-src 'none'");

    // 设置缓存头：酷我榜单封面可能同 URL 覆盖更新，采用 1 小时缓存；其余海报缓存半年
    const cacheSeconds = isKuwoImage ? 3600 : 15720000;
    headers.set(
      'Cache-Control',
      `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds}`
    );
    headers.set('CDN-Cache-Control', `public, s-maxage=${cacheSeconds}`);
    headers.set(
      'Vercel-CDN-Cache-Control',
      `public, s-maxage=${cacheSeconds}`
    );
    headers.set('Netlify-Vary', 'query');

    return new Response(imageBytes, {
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
        { error: 'Image size exceeds limit' },
        { status: 413 }
      );
    }
    if (isProxyTimeoutError(error)) {
      return NextResponse.json(
        { error: 'Image request timed out' },
        { status: 504 }
      );
    }
    console.error('图片代理请求失败:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json(
      { error: 'Error fetching image' },
      { status: 500 }
    );
  }
}
