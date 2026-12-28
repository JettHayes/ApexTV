/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import {
  isAllowedOnlineSubtitleUrl,
  normalizeOnlineSubtitleExt,
} from '@/lib/online-subtitles';
import { decodeSubtitleBytes } from '@/lib/openlist-subtitles';
import { convertSubtitleTextToVtt } from '@/lib/subtitle-converter';

export const runtime = 'nodejs';

const MAX_ONLINE_SUBTITLE_BYTES = 10 * 1024 * 1024; // 10MB
const FETCH_TIMEOUT_MS = 15000;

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
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let buffer: ArrayBuffer;
    try {
      const response = await fetch(targetUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept: '*/*',
        },
        signal: controller.signal,
      });

      if (response.url && !isAllowedOnlineSubtitleUrl(response.url)) {
        return NextResponse.json(
          { error: '字幕重定向目标不在受信任域名白名单内' },
          { status: 400 }
        );
      }

      if (!response.ok) {
        return NextResponse.json(
          { error: `拉取字幕失败 (HTTP ${response.status})` },
          { status: 502 }
        );
      }

      const contentLength = Number(response.headers.get('content-length') || 0);
      if (Number.isFinite(contentLength) && contentLength > MAX_ONLINE_SUBTITLE_BYTES) {
        return NextResponse.json({ error: '字幕文件体积超出限制' }, { status: 413 });
      }

      buffer = await response.arrayBuffer();
      if (buffer.byteLength > MAX_ONLINE_SUBTITLE_BYTES) {
        return NextResponse.json({ error: '字幕文件体积超出限制' }, { status: 413 });
      }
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
    console.error('[Online Subtitle Fetch] 拉取字幕异常:', error);
    return NextResponse.json(
      {
        error: '拉取在线字幕失败',
        details: error instanceof Error ? error.message : '未知错误',
      },
      { status: 500 }
    );
  }
}
