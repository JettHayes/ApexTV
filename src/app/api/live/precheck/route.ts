/* eslint-disable @typescript-eslint/no-explicit-any */

import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { fetchLive } from '@/lib/live-http';
import { requireFeaturePermission } from '@/lib/permissions';
import {
  cancelResponseBody,
  isProxyTimeoutError,
  resolveDefaultProxyPolicy,
  safeProxyFetch,
  SsrfBlockedError,
} from '@/lib/server/ssrf';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const authResult = await requireFeaturePermission(request, 'live', '无权限访问电视直播');
  if (authResult instanceof NextResponse) return authResult;
  const { searchParams } = new URL(request.url);
  const url = searchParams.get('url');
  const source = searchParams.get('apextv-source') || searchParams.get('moontv-source');

  if (!url) {
    return NextResponse.json({ error: 'Missing url' }, { status: 400 });
  }
  const config = await getConfig();
  const liveSource = config.LiveConfig?.find((s: any) => s.key === source);
  if (!liveSource) {
    return NextResponse.json({ error: 'Source not found' }, { status: 404 });
  }
  const ua = liveSource.ua || 'AptvPlayer/1.4.10';

  try {
    const decodedUrl = decodeURIComponent(url);

    const response = await safeProxyFetch(decodedUrl, {
      policy: resolveDefaultProxyPolicy('configured-source'),
      timeoutMs: 10000,
      signal: request.signal,
      fetchImpl: (targetUrl, reqInit) => fetchLive(targetUrl, ua, reqInit),
    });

    if (!response.ok) {
      cancelResponseBody(response);
      return NextResponse.json({ error: 'Failed to fetch', message: response.statusText }, { status: 500 });
    }

    const contentType = response.headers.get('Content-Type') || '';
    const normalizedContentType = contentType.toLowerCase();
    const finalUrl = response.url || decodedUrl;
    const normalizedUrl = finalUrl.toLowerCase().split('?')[0];
    cancelResponseBody(response);
    if (normalizedContentType.includes('video/mp4') || normalizedUrl.endsWith('.mp4')) {
      return NextResponse.json({ success: true, type: 'mp4' }, { status: 200 });
    }
    if (
      normalizedContentType.includes('video/x-flv') ||
      normalizedContentType.includes('video/flv') ||
      normalizedUrl.endsWith('.flv')
    ) {
      return NextResponse.json({ success: true, type: 'flv' }, { status: 200 });
    }
    if (
      normalizedContentType.includes('mpegurl') ||
      normalizedContentType.includes('application/vnd.apple') ||
      normalizedUrl.endsWith('.m3u8') ||
      normalizedUrl.endsWith('.m3u')
    ) {
      return NextResponse.json({ success: true, type: 'm3u8' }, { status: 200 });
    }
    return NextResponse.json(
      {
        error: 'Unsupported live stream type',
        contentType,
      },
      { status: 415 }
    );
  } catch (error) {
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
    return NextResponse.json({ error: 'Failed to fetch' }, { status: 500 });
  }
}
