/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { searchOnlineSubtitles } from '@/lib/online-subtitles';

export const runtime = 'nodejs';

/**
 * GET /api/subtitle/search?q=沙丘&year=2021&fileName=...&mediaType=movie&tmdbId=...
 * 聚合搜索免 API Key 免费在线字幕（迅雷影音公开字幕 + OpenSubtitles v3）
 */
export async function GET(request: NextRequest) {
  try {
    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: '未授权' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const query = (searchParams.get('q') || '').trim();
    const fileName = (searchParams.get('fileName') || '').trim();
    const year = (searchParams.get('year') || '').trim();
    const rawMediaType = (searchParams.get('mediaType') || '').trim().toLowerCase();
    const mediaType =
      rawMediaType === 'tv' ? 'tv' : rawMediaType === 'movie' ? 'movie' : undefined;
    const seasonNum = Number(searchParams.get('season') || 0);
    const episodeNum = Number(searchParams.get('episode') || 0);
    const tmdbIdNum = Number(searchParams.get('tmdbId') || 0);
    const imdbId = (searchParams.get('imdbId') || '').trim();

    if (!query && !fileName && !imdbId) {
      return NextResponse.json(
        { error: '请输入片名或文件名进行搜索' },
        { status: 400 }
      );
    }

    const result = await searchOnlineSubtitles({
      query,
      fileName: fileName || undefined,
      year: year || undefined,
      mediaType,
      season: Number.isInteger(seasonNum) && seasonNum > 0 ? seasonNum : undefined,
      episode: Number.isInteger(episodeNum) && episodeNum > 0 ? episodeNum : undefined,
      tmdbId: Number.isInteger(tmdbIdNum) && tmdbIdNum > 0 ? tmdbIdNum : undefined,
      imdbId: imdbId || undefined,
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    console.error('[Online Subtitle Search] 搜索失败:', error);
    return NextResponse.json(
      {
        error: '在线字幕搜索失败',
        details: error instanceof Error ? error.message : '未知错误',
      },
      { status: 500 }
    );
  }
}
