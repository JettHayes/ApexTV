import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

import { BoundedCache } from '@/lib/bounded-cache';
import { legadoClient } from '@/lib/legado.client';
import {
  cancelResponseBody,
  createLimitedPassthroughStream,
  isProxyTimeoutError,
  ProxyResponseSizeLimitError,
  readResponseBufferWithLimit,
  resolveDefaultProxyPolicy,
  safeProxyFetch,
  SsrfBlockedError,
} from '@/lib/server/ssrf';

import { getAuthorizedBooksUsername } from '../_utils';

export const runtime = 'nodejs';

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15MB
const MAX_CACHED_IMAGE_BYTES = 2 * 1024 * 1024; // 2MB

const imageCache = new BoundedCache<{ contentType: string; data: Uint8Array }>(
  128,
  16 * 1024 * 1024
);
const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "sandbox; default-src 'none'",
};

function asObjectHeader(
  value?: string | Record<string, string>
): Record<string, string> {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return value.split('\n').reduce<Record<string, string>>((headers, line) => {
      const index = line.indexOf(':');
      if (index > 0)
        headers[line.slice(0, index).trim()] = line.slice(index + 1).trim();
      return headers;
    }, {});
  }
}

export async function GET(request: NextRequest) {
  const username = await getAuthorizedBooksUsername(request);
  if (username instanceof NextResponse) return username;

  try {
    const { searchParams } = new URL(request.url);
    const sourceId = searchParams.get('sourceId') || '';
    const url = searchParams.get('url') || '';
    if (!sourceId || !url)
      return NextResponse.json(
        { error: '缺少 sourceId 或 url' },
        { status: 400 }
      );
    let parsedTargetUrl: URL;
    try {
      parsedTargetUrl = new URL(url);
    } catch {
      return NextResponse.json(
        { error: '图片地址格式无效' },
        { status: 400 }
      );
    }
    let imageOptions: any = {};
    try {
      const rawOptions = searchParams.get('options') || '';
      const parsed = rawOptions ? JSON.parse(rawOptions) : null;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
        imageOptions = parsed;
    } catch {
      imageOptions = {};
    }
    const source = await legadoClient.getSourceById(sourceId);
    const range = request.headers.get('range');
    const cacheKey = crypto
      .createHash('sha256')
      .update(
        JSON.stringify([
          username,
          sourceId,
          source.revision,
          url,
          imageOptions.headers || null,
        ])
      )
      .digest('hex');
    const cached = !range && imageCache.get(cacheKey);
    if (cached)
      return new NextResponse(new Uint8Array(cached.data), {
        headers: { ...privateHeaders, 'Content-Type': cached.contentType },
      });
    // 图片 URL 来自请求参数。书源凭据只发送到书源自身，CDN 只携带公开请求头。
    const sourceUrl = source.legado?.bookSourceUrl || source.url;
    let origin = '';
    try {
      origin = new URL(sourceUrl).origin;
    } catch {
      // 部分旧书源的地址包含非 URL 规则。
    }
    const sameOrigin = origin === parsedTargetUrl.origin;
    const sourceHeaders = asObjectHeader(source.legado?.header);
    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
      ...(origin ? { Referer: origin + '/' } : {}),
      ...(sameOrigin
        ? sourceHeaders
        : Object.fromEntries(
            Object.entries(sourceHeaders).filter(([key]) =>
              /^(user-agent|accept|accept-language)$/i.test(key)
            )
          )),
      ...(imageOptions.headers && typeof imageOptions.headers === 'object'
        ? imageOptions.headers
        : {}),
    };
    for (const key of Object.keys(headers))
      if (
        /^(host|connection|transfer-encoding|content-length|range)$/i.test(key)
      )
        delete headers[key];
    if (range) headers.Range = range;

    // 仅允许 GET 方法，忽略来自外部 options 的任意 method/body
    const res = await safeProxyFetch(url, {
      method: 'GET',
      headers,
      cache: 'no-store',
      policy: resolveDefaultProxyPolicy('untrusted'),
      timeoutMs: 15000,
      stripSensitiveHeadersOnCrossOrigin: true,
      signal: request.signal,
    });
    if (!res.ok) {
      cancelResponseBody(res);
      return NextResponse.json(
        { error: '图片请求失败' },
        { status: res.status >= 400 ? res.status : 502 }
      );
    }
    const mime = res.headers
      .get('content-type')
      ?.split(';')[0]
      .trim()
      .toLowerCase();
    const contentType =
      mime === 'application/octet-stream' || !mime ? 'image/jpeg' : mime;
    if (!/^image\/[a-z0-9.+-]+$/.test(contentType)) {
      cancelResponseBody(res);
      return NextResponse.json(
        { error: '上游未返回可代理的图片' },
        { status: 502 }
      );
    }
    const length = Number(res.headers.get('content-length'));
    if (Number.isFinite(length) && length > MAX_IMAGE_BYTES) {
      cancelResponseBody(res);
      return NextResponse.json(
        { error: '图片体积超出限制' },
        { status: 413 }
      );
    }
    const outputHeaders = new Headers({
      ...privateHeaders,
      'Content-Type': contentType,
    });
    for (const name of ['content-range', 'accept-ranges']) {
      const value = res.headers.get(name);
      if (value) outputHeaders.set(name, value);
    }
    if (
      !range &&
      res.status === 200 &&
      length > 0 &&
      length <= MAX_CACHED_IMAGE_BYTES &&
      !res.headers.has('content-encoding') &&
      !res.headers.has('content-range')
    ) {
      const data = await readResponseBufferWithLimit(
        res,
        MAX_CACHED_IMAGE_BYTES
      );
      if (data.byteLength === length)
        imageCache.set(
          cacheKey,
          { data, contentType },
          600000,
          data.byteLength
        );
      return new NextResponse(data, { headers: outputHeaders });
    }
    const limitedStream = createLimitedPassthroughStream(
      res.body,
      MAX_IMAGE_BYTES
    );
    return new NextResponse(limitedStream, {
      status: res.status,
      headers: outputHeaders,
    });
  } catch (error) {
    if (error instanceof SsrfBlockedError) {
      return NextResponse.json(
        { error: '图片地址未通过安全校验' },
        { status: 403 }
      );
    }
    if (error instanceof ProxyResponseSizeLimitError) {
      return NextResponse.json(
        { error: '图片体积超出限制' },
        { status: 413 }
      );
    }
    if (isProxyTimeoutError(error)) {
      return NextResponse.json(
        { error: '图片请求超时' },
        { status: 504 }
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '图片代理失败' },
      { status: 500 }
    );
  }
}
