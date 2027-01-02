/* eslint-disable no-console,@typescript-eslint/no-explicit-any */

import { NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { buildProxyStreamHeaders } from '@/lib/server/proxy-headers';
import {
  cancelResponseBody,
  isProxyTimeoutError,
  ProxyResponseSizeLimitError,
  readResponseBufferWithLimit,
  resolveDefaultProxyPolicy,
  safeProxyFetch,
  SsrfBlockedError,
} from '@/lib/server/ssrf';

export const runtime = 'nodejs';

const MAX_KEY_BYTES = 64 * 1024; // 64KB

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const url = searchParams.get('url');
  const source = searchParams.get('source');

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

  try {
    const decodedUrl = decodeURIComponent(url);

    const response = await safeProxyFetch(decodedUrl, {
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
      cancelResponseBody(response);
      return NextResponse.json(
        { error: 'Failed to fetch key' },
        { status: 500 }
      );
    }

    const keyData = await readResponseBufferWithLimit(response, MAX_KEY_BYTES);

    const headers = buildProxyStreamHeaders(
      response.headers.get('Content-Type') || 'application/octet-stream',
      String(keyData.byteLength)
    );

    return new Response(keyData, { headers });
  } catch (error) {
    if (error instanceof SsrfBlockedError) {
      return NextResponse.json(
        { error: 'Proxy request to local or invalid network is forbidden' },
        { status: 403 }
      );
    }
    if (error instanceof ProxyResponseSizeLimitError) {
      return NextResponse.json(
        { error: 'Key response exceeds size limit' },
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
      { error: 'Failed to fetch key' },
      { status: 500 }
    );
  }
}
