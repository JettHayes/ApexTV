/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import {
  isAllowedOnlineSubtitleUrl,
  normalizeOnlineSubtitleExt,
} from '@/lib/online-subtitles';
import { decodeSubtitleBytes } from '@/lib/openlist-subtitles';
import {
  cancelResponseBody,
  isProxyTimeoutError,
  ProxyResponseSizeLimitError,
  readResponseBufferWithLimit,
  validateProxyUrlServerSide,
} from '@/lib/server/ssrf';
import { convertSubtitleTextToVtt } from '@/lib/subtitle-converter';

export const runtime = 'nodejs';

const MAX_ONLINE_SUBTITLE_BYTES = 10 * 1024 * 1024; // 10MB
const FETCH_TIMEOUT_MS = 15000;
const MAX_REDIRECTS = 5;
const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308]);

/**
 * GET /api/subtitle/fetch?url=...&format=srt&convert=vtt
 * 代理拉取受信任在线字幕源（迅雷 / OpenSubtitles v3），统一智能解码（UTF-8 / GB18030）与 WebVTT 转换。
 */
export async function GET(request: NextRequest) {
  try {
    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: '未授权' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const targetUrl = (searchParams.get('url') || '').trim();
    const rawFormat = (searchParams.get('format') || '').trim().toLowerCase();
    const convertMode = (searchParams.get('convert') || '').trim().toLowerCase();

    if (!targetUrl || !isAllowedOnlineSubtitleUrl(targetUrl)) {
      return NextResponse.json(
        { error: '字幕链接不在受信任域名白名单内' },
        { status: 400 }
      );
    }

    const ext = normalizeOnlineSubtitleExt(rawFormat, targetUrl) || 'srt';

    const controller = new AbortController();
    const timer = setTimeout(() => {
      const timeoutError = new Error('Subtitle fetch timeout');
      timeoutError.name = 'TimeoutError';
      controller.abort(timeoutError);
    }, FETCH_TIMEOUT_MS);

    let buffer: ArrayBuffer;
    try {
      let currentUrl = targetUrl;
      let response: Response | null = null;

      for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
        if (!isAllowedOnlineSubtitleUrl(currentUrl)) {
          return NextResponse.json(
            {
              error:
                hop === 0
                  ? '字幕链接不在受信任域名白名单内'
                  : '字幕重定向目标不在受信任域名白名单内',
            },
            { status: 400 }
          );
        }

        const isSafe = await validateProxyUrlServerSide(currentUrl, {
          policy: 'strict-public',
        });
        if (!isSafe) {
          return NextResponse.json(
            { error: '字幕链接未通过网络安全校验' },
            { status: 403 }
          );
        }

        const hopResponse = await fetch(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            Accept: '*/*',
          },
          signal: controller.signal,
        });

        if (REDIRECT_STATUS_CODES.has(hopResponse.status)) {
          const location = hopResponse.headers.get('location');
          cancelResponseBody(hopResponse);
          if (!location) {
            return NextResponse.json(
              { error: '字幕重定向缺少目标地址' },
              { status: 502 }
            );
          }
          if (hop >= MAX_REDIRECTS) {
            return NextResponse.json(
              { error: '字幕重定向次数超出限制' },
              { status: 502 }
            );
          }
          try {
            currentUrl = new URL(location, currentUrl).href;
          } catch {
            return NextResponse.json(
              { error: '字幕重定向地址格式无效' },
              { status: 502 }
            );
          }
          continue;
        }

        response = hopResponse;
        break;
      }

      if (!response) {
        return NextResponse.json(
          { error: '字幕重定向次数超出限制' },
          { status: 502 }
        );
      }

      if (!response.ok) {
        cancelResponseBody(response);
        return NextResponse.json(
          { error: `拉取字幕失败 (HTTP ${response.status})` },
          { status: 502 }
        );
      }

      const bytes = await readResponseBufferWithLimit(
        response,
        MAX_ONLINE_SUBTITLE_BYTES
      );
      buffer = bytes.buffer as ArrayBuffer;
    } finally {
      clearTimeout(timer);
    }

    const decodedText = decodeSubtitleBytes(buffer);
    const commonHeaders = {
      'Cache-Control': 'private, max-age=600',
      'X-Content-Type-Options': 'nosniff',
    };

    if ((ext === 'ass' || ext === 'ssa') && convertMode !== 'vtt') {
      return new NextResponse(decodedText, {
        status: 200,
        headers: {
          ...commonHeaders,
          'Content-Type': 'text/plain; charset=utf-8',
        },
      });
    }

    const vttText = convertSubtitleTextToVtt(decodedText, ext);
    return new NextResponse(vttText, {
      status: 200,
      headers: {
        ...commonHeaders,
        'Content-Type': 'text/vtt; charset=utf-8',
      },
    });
  } catch (error) {
    if (error instanceof ProxyResponseSizeLimitError) {
      return NextResponse.json(
        { error: '字幕文件体积超出限制' },
        { status: 413 }
      );
    }
    if (isProxyTimeoutError(error)) {
      return NextResponse.json(
        { error: '拉取在线字幕超时' },
        { status: 504 }
      );
    }
    console.error('[Online Subtitle Fetch] 拉取字幕异常:', error);
    return NextResponse.json(
      {
        error: '拉取在线字幕失败',
      },
      { status: 500 }
    );
  }
}
