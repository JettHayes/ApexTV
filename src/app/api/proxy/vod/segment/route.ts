/* eslint-disable no-console,@typescript-eslint/no-explicit-any */

import { NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { buildProxyStreamHeaders } from '@/lib/server/proxy-headers';
import {
  cancelResponseBody,
  isProxyTimeoutError,
  resolveDefaultProxyPolicy,
  safeProxyFetch,
  SsrfBlockedError,
} from '@/lib/server/ssrf';
import { createPassthroughSegmentStream } from '@/lib/stream-proxy';

export const runtime = 'nodejs';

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

  // 定义直链播放模式常量
  const DIRECT_PLAY_SOURCE = 'directplay';

  // 直链播放模式：跳过源站配置检查，直接代理
  if (source !== DIRECT_PLAY_SOURCE) {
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
  }

  let response: Response | null = null;

  try {
    const decodedUrl = decodeURIComponent(url);

    response = await safeProxyFetch(decodedUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Referer: decodedUrl,
      },
      policy: resolveDefaultProxyPolicy('untrusted'),
      timeoutMs: 20000,
      signal: request.signal,
    });
    if (!response.ok) {
      cancelResponseBody(response);
      return NextResponse.json(
        { error: 'Failed to fetch segment' },
        { status: 500 }
      );
    }

    const headers = buildProxyStreamHeaders(
      response.headers.get('Content-Type') || 'video/mp2t',
      response.headers.get('content-length')
    );
    const stream = createPassthroughSegmentStream(response.body);

    return new Response(stream, { headers });
  } catch (error) {
    cancelResponseBody(response);

    if (error instanceof SsrfBlockedError) {
      return NextResponse.json(
        { error: 'Proxy request to local or invalid network is forbidden' },
        { status: 403 }
      );
    }
    if (isProxyTimeoutError(error)) {
      return NextResponse.json(
        { error: 'Upstream request timed out' },
        { status: 504 }
      );
    }

    return NextResponse.json(
      { error: 'Failed to fetch segment' },
      { status: 500 }
    );
  }
}
