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

export const runtime = 'nodejs';

function isCloudflareEnvironment(): boolean {
  return (
    process.env.CF_PAGES === '1' ||
    process.env.BUILD_TARGET === 'cloudflare' ||
    process.env.EDGEONE_PAGES === '1' ||
    process.env.BUILD_TARGET === 'edgeone'
  );
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

function applyBangumiImageBaseUrl(
  imageUrl: string,
  imageBaseUrl?: string
): string {
  const normalizedBaseUrl = normalizeBaseUrl(imageBaseUrl || '');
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
  return /^(?:image\/|application\/octet-stream|binary\/octet-stream)/i.test(
    contentType.trim()
  );
}

function releaseResponseBody(response: Response): void {
  const body = response.body as
    | { cancel?: () => unknown; destroy?: () => unknown }
    | null
    | undefined;
  if (typeof body?.cancel === 'function') {
    void body.cancel();
  } else if (typeof body?.destroy === 'function') {
    body.destroy();
  }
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
  options?: { source?: string }
): Promise<Response> {
  const isBangumiImage =
    options?.source === 'bangumi' || isBangumiImageUrl(imageUrl);
  const isKuwoImage = isKuwoImageUrl(imageUrl);
  const headers = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
    Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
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

  const isEdge = isCloudflareEnvironment();
  const proxy = config?.SiteConfig.BangumiProxy?.trim();
  const baseFetchOptions: any = {
    headers,
  };

  if (proxy && isBangumiImage && !isEdge) {
    baseFetchOptions.agent = new HttpsProxyAgent(proxy, {
      timeout: 30000,
      keepAlive: false,
    });
  }

  const fetchImageUrl = (url: string, timeoutMs?: number) => {
    const effectiveTimeout = Math.max(
      1000,
      timeoutMs ?? (proxy && isBangumiImage && !isEdge ? 30000 : 15000)
    );
    return !isBangumiImage || isEdge
      ? fetch(url, { headers, signal: AbortSignal.timeout(effectiveTimeout) })
      : (nodeFetch(url, {
          ...baseFetchOptions,
          signal: AbortSignal.timeout(effectiveTimeout),
        }) as unknown as Promise<Response>);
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
      releaseResponseBody(response);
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
    const imageResponse = await fetchImage(imageUrl, { source });

    if (!imageResponse.ok) {
      releaseResponseBody(imageResponse);
      return NextResponse.json(
        { error: imageResponse.statusText },
        { status: imageResponse.status }
      );
    }

    const contentType = imageResponse.headers.get('content-type');
    if (!isAllowedImageContentType(contentType)) {
      releaseResponseBody(imageResponse);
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

    // 创建响应头
    const headers = new Headers();
    if (contentType) {
      headers.set('Content-Type', contentType);
    }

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

    // 直接返回图片流
    return new Response(imageResponse.body, {
      status: 200,
      headers,
    });
  } catch (error) {
    console.error('图片代理请求失败:', error);
    return NextResponse.json(
      { error: 'Error fetching image' },
      { status: 500 }
    );
  }
}
