import { NextRequest, NextResponse } from 'next/server';

import { reportAppError } from '@/lib/app-error';
import { extractSongmid, fetchLxLyric, getLxPlaybackSongInfo, getMusicQualityFallbackChain, lxPostJson, MusicQuality, normalizeMusicQuality, normalizeSong } from '@/lib/music-v2';
import { badRequest, internalError } from '@/lib/music-v2-api';
import { LxStreamCandidate, MusicStreamFailure, openMusicStream } from '@/lib/music-v2-stream';

export const runtime = 'nodejs';

const PLAY_META_CACHE_TTL_MS = 2 * 60 * 60 * 1000;

type PlayMetaPayload = {
  song: ReturnType<typeof normalizeSong>;
  lyric: {
    lyric?: string;
    tlyric?: string;
  };
  meta: {
    attempts: any[];
  };
};

const globalMusicPlayMetaCache = globalThis as typeof globalThis & {
  __musicV2PlayMetaCache?: Map<string, { expiresAt: number; payload: PlayMetaPayload }>;
};

const playMetaCache = globalMusicPlayMetaCache.__musicV2PlayMetaCache ?? new Map<string, { expiresAt: number; payload: PlayMetaPayload }>();
globalMusicPlayMetaCache.__musicV2PlayMetaCache = playMetaCache;

function buildStableStreamUrl(song: ReturnType<typeof normalizeSong>, quality: string) {
  const params = new URLSearchParams({
    songId: song.songId,
    source: song.source,
    quality,
    songmid: extractSongmid(song),
    name: song.name,
    artist: song.artist,
  });

  if (song.durationText) params.set('durationText', song.durationText);
  if (song.hash) params.set('hash', song.hash);
  if (song.copyrightId) params.set('copyrightId', song.copyrightId);
  if (song.albumId) params.set('albumId', song.albumId);
  if (song.lrcUrl) params.set('lrcUrl', song.lrcUrl);
  if (song.mrcUrl) params.set('mrcUrl', song.mrcUrl);
  if (song.trcUrl) params.set('trcUrl', song.trcUrl);

  return `/api/music/v2/stream?${params.toString()}`;
}

function getPlayMetaCacheKey(song: ReturnType<typeof normalizeSong>, quality: string) {
  return `${song.source}:${song.songId}:${quality}`;
}

function getCachedPlayMeta(cacheKey: string) {
  const cached = playMetaCache.get(cacheKey);
  if (!cached) return null;
  if (cached.expiresAt <= Date.now()) {
    playMetaCache.delete(cacheKey);
    return null;
  }
  return cached.payload;
}

function setCachedPlayMeta(cacheKey: string, payload: PlayMetaPayload) {
  playMetaCache.set(cacheKey, {
    expiresAt: Date.now() + PLAY_META_CACHE_TTL_MS,
    payload,
  });
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const requestedQuality = ((body?.quality || 'flac24bit') as MusicQuality);
    const quality = normalizeMusicQuality(requestedQuality);
    const includeUrl = body?.includeUrl !== false;
    const song = normalizeSong(body?.song || {});

    if (!song.songId || !song.source || !song.name || !song.artist) {
      return badRequest('歌曲信息不完整，请重新选择歌曲');
    }

    const cacheKey = getPlayMetaCacheKey(song, quality);
    let cachedMeta = getCachedPlayMeta(cacheKey);

    if (!cachedMeta) {
      let lyric: { lyric?: string; tlyric?: string } = { lyric: '', tlyric: '' };
      try {
        lyric = await fetchLxLyric(song);
      } catch {
        // ignore lyric failure
      }

      cachedMeta = {
        song,
        lyric,
        meta: {
          attempts: [],
        },
      };
      setCachedPlayMeta(cacheKey, cachedMeta);
    }

    let play: {
      url: string;
      directUrl: string;
      quality: string;
      requestedQuality: MusicQuality;
    } | undefined;
    let attempts = cachedMeta.meta.attempts || [];

    if (includeUrl) {
      const songInfo = await getLxPlaybackSongInfo(song);
      const qualities = getMusicQualityFallbackChain(quality);
      const result = await openMusicStream({
        qualities,
        range: 'bytes=0-4095',
        signal: request.signal,
        resolve: (excluded, signal, targetQuality) => lxPostJson<LxStreamCandidate>(
          '/api/music/url',
          { songInfo, quality: targetQuality || quality, enableAutoSwitchApiSource: true, excludeApiSources: excluded },
          'auto',
          signal
        ),
      });
      // This endpoint only returns metadata; release the validation stream.
      await result.response.body?.cancel();
      attempts = result.attempts;
      const actualQuality = result.quality || result.candidate.type || quality;
      play = {
        url: buildStableStreamUrl(song, actualQuality),
        directUrl: String(result.candidate.url),
        quality: actualQuality,
        requestedQuality,
      };
    }

    return NextResponse.json({
      success: true,
      data: {
        song: cachedMeta.song,
        ...(play ? { play } : {}),
        lyric: {
          lyric: cachedMeta.lyric.lyric || '',
          tlyric: cachedMeta.lyric.tlyric || '',
        },
        meta: {
          attempts,
          includeUrl,
        },
      },
    });
  } catch (error) {
    const attempts = error instanceof MusicStreamFailure ? error.attempts : [];
    const upstreamStatus = [...attempts].reverse().find((attempt) => attempt.status)?.status;
    reportAppError(error instanceof MusicStreamFailure ? { code: 'STREAM_FAILED', message: '所有音源均未返回可播放音频', upstreamStatus } : error, '获取播放信息');
    if (error instanceof MusicStreamFailure) {
      return NextResponse.json({ success: false, error: { code: 'STREAM_FAILED', message: '所有音源均未返回可播放音频', upstreamStatus } }, { status: 502 });
    }
    return internalError('获取播放信息失败', error);
  }
}
