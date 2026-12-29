import { NextRequest, NextResponse } from 'next/server';

import { reportAppError } from '@/lib/app-error';
import { getLxPlaybackSongInfo, getMusicQualityFallbackChain, isMusicSource, lxPostJson, normalizeMusicQuality, normalizeSong } from '@/lib/music-v2';
import { badRequest } from '@/lib/music-v2-api';
import { LxStreamCandidate, MusicStreamFailure, openMusicStream } from '@/lib/music-v2-stream';

export const runtime = 'nodejs';

const STREAM_URL_CACHE_TTL_MS = 10 * 60 * 1000;
type StreamUrlCacheValue = LxStreamCandidate & { url: string; expiresAt: number };
const globalMusicStreamCache = globalThis as typeof globalThis & {
  __musicV2ValidatedStreamUrlCache?: Map<string, StreamUrlCacheValue>;
};
const streamUrlCache = globalMusicStreamCache.__musicV2ValidatedStreamUrlCache ??
  new Map<string, StreamUrlCacheValue>();
globalMusicStreamCache.__musicV2ValidatedStreamUrlCache = streamUrlCache;

export async function GET(request: NextRequest) {
  let cacheKey = '';
  let source = '';
  let songId = '';
  let quality = '';
  try {
    const { searchParams } = new URL(request.url);
    source = searchParams.get('source') || '';
    songId = searchParams.get('songId') || '';
    quality = normalizeMusicQuality(searchParams.get('quality') || 'flac24bit');

    if (!isMusicSource(source)) return badRequest('不支持的音源');
    if (!songId) return badRequest('缺少歌曲ID');

    const song = normalizeSong({
      songId,
      source,
      songmid: searchParams.get('songmid') || undefined,
      name: searchParams.get('name') || '',
      artist: searchParams.get('artist') || '',
      durationText: searchParams.get('durationText') || undefined,
      hash: searchParams.get('hash') || undefined,
      copyrightId: searchParams.get('copyrightId') || undefined,
      albumId: searchParams.get('albumId') || undefined,
      lrcUrl: searchParams.get('lrcUrl') || undefined,
      mrcUrl: searchParams.get('mrcUrl') || undefined,
      trcUrl: searchParams.get('trcUrl') || undefined,
    });

    cacheKey = song.source + ':' + song.songId + ':' + quality;
    const entry = streamUrlCache.get(cacheKey);
    const cached = entry && entry.expiresAt > Date.now() ? entry : null;
    if (!cached) streamUrlCache.delete(cacheKey);
    let songInfo: Awaited<ReturnType<typeof getLxPlaybackSongInfo>> | undefined =
      cached ? undefined : await getLxPlaybackSongInfo(song);

    const qualities = getMusicQualityFallbackChain(quality);
    const result = await openMusicStream({
      cached,
      qualities,
      range: request.headers.get('range'),
      signal: request.signal,
      resolve: async (excluded, signal, targetQuality) => {
        songInfo = songInfo || await getLxPlaybackSongInfo(song);
        return lxPostJson<LxStreamCandidate>('/api/music/url', {
          songInfo,
          quality: targetQuality || quality,
          enableAutoSwitchApiSource: true,
          excludeApiSources: excluded,
        }, 'auto', signal);
      },
    });

    if (result.response.status === 416) {
      const headers = new Headers({ 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' });
      const contentRange = result.response.headers.get('content-range');
      if (contentRange) headers.set('Content-Range', contentRange);
      return new NextResponse(null, { status: 416, headers });
    }

    // Cache only after the upstream has returned non-error audio bytes.
    if (streamUrlCache.size >= 256 && !streamUrlCache.has(cacheKey)) {
      const oldest = streamUrlCache.keys().next().value;
      if (oldest !== undefined) streamUrlCache.delete(oldest);
    }
    const resolvedQuality = result.quality || result.candidate.type || quality;
    streamUrlCache.set(cacheKey, {
      ...result.candidate,
      type: resolvedQuality,
      url: String(result.candidate.url),
      expiresAt: Date.now() + STREAM_URL_CACHE_TTL_MS,
    });
    if (result.attempts.length) {
      reportAppError({ code: 'STREAM_FALLBACK', message: '部分音源不可用，已切换到其他音源' }, '播放音乐', { level: 'warn' });
    }

    const upstream = result.response;
    const headers = new Headers({
      'Content-Type': upstream.headers.get('content-type') || 'audio/mpeg',
      'Cache-Control': 'private, no-store',
      'Accept-Ranges': upstream.headers.get('accept-ranges') || 'bytes',
      'Access-Control-Allow-Origin': '*',
      'X-Music-Quality': resolvedQuality,
    });
    for (const name of ['content-length', 'content-range', 'etag', 'last-modified']) {
      // fetch may decompress the body, making the original length invalid.
      if (name === 'content-length' && upstream.headers.get('content-encoding')) continue;
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch (error) {
    if (cacheKey) streamUrlCache.delete(cacheKey);
    const attempts = error instanceof MusicStreamFailure
      ? error.attempts.map(({ quality: attemptedQuality, stage, reason, status }) => ({
          ...(attemptedQuality ? { quality: attemptedQuality } : {}),
          stage,
          reason,
          status,
        }))
      : [];
    const upstreamStatus = [...attempts].reverse().find((attempt) => attempt.status)?.status;
    reportAppError({ code: 'STREAM_FAILED', message: '当前音源未返回可播放音频', status: 502, upstreamStatus }, '播放音乐');
    return NextResponse.json({
      success: false,
      error: { code: 'STREAM_FAILED', message: '当前音源未返回可播放音频', upstreamStatus, attempts },
    }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
