/* eslint-disable no-console,@typescript-eslint/no-explicit-any */

import { NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { fetchLive, toWebStream } from '@/lib/live-http';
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
  const source =
    searchParams.get('apextv-source') || searchParams.get('moontv-source');
  if (!url) {
    return NextResponse.json({ error: 'Missing url' }, { status: 400 });
  }

  const config = await getConfig();
  const liveSource = config.LiveConfig?.find((s: any) => s.key === source);
  if (!liveSource) {
    return NextResponse.json({ error: 'Source not found' }, { status: 404 });
  }
  const ua = liveSource.ua || 'AptvPlayer/1.4.10';

  let bodyStream: ReadableStream<Uint8Array> | null = null;

  try {
    const decodedUrl = decodeURIComponent(url);
    const response = await safeProxyFetch(decodedUrl, {
      policy: resolveDefaultProxyPolicy('configured-source'),
      timeoutMs: 20000,
      signal: request.signal,
      fetchImpl: (targetUrl, reqInit) => fetchLive(targetUrl, ua, reqInit),
    });
    if (!response.ok) {
      cancelResponseBody(response);
      return NextResponse.json(
        { error: 'Failed to fetch segment' },
        { status: 500 }
      );
    }
    bodyStream = toWebStream(response.body);

    const headers = buildProxyStreamHeaders('video/mp2t');
    const stream = createPassthroughSegmentStream(bodyStream);

    return new Response(stream, { headers });
  } catch (error) {
    if (bodyStream) {
      try {
        bodyStream.cancel();
      } catch {
        // 忽略错误
      }
    }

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
