import { NextRequest, NextResponse } from 'next/server';

import { db } from '@/lib/db';
import { MusicV2PlaylistItem, normalizeSong } from '@/lib/music-v2';
import { badRequest, getMusicV2Username, internalError, unauthorized } from '@/lib/music-v2-api';

export const runtime = 'nodejs';

export async function GET(request: NextRequest, { params }: { params: Promise<{ playlistId: string }> }) {
  const username = await getMusicV2Username(request);
  if (!username) return unauthorized();

  try {
    const { playlistId } = await params;
    const playlist = await db.getMusicV2Playlist(playlistId);
    if (!playlist) return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: '歌单不存在' } }, { status: 404 });
    if (playlist.username !== username) return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: '无权限访问此歌单' } }, { status: 403 });

    const songs = await db.listMusicV2PlaylistItems(playlistId);
    return NextResponse.json({ success: true, data: { songs } });
  } catch (error) {
    return internalError('获取歌单歌曲失败', error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ playlistId: string }> }) {
  const username = await getMusicV2Username(request);
  if (!username) return unauthorized();

  try {
    const { playlistId } = await params;
    const playlist = await db.getMusicV2Playlist(playlistId);
    if (!playlist) return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: '歌单不存在' } }, { status: 404 });
    if (playlist.username !== username) return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: '无权限操作此歌单' } }, { status: 403 });

    const body = await request.json();
    const song = normalizeSong(body?.song || {});
    if (!song.songId || !song.source || !song.name || !song.artist) return badRequest('歌曲信息不完整');
    const exists = await db.hasMusicV2PlaylistItem(playlistId, song.songId);
    if (exists) return badRequest('歌曲已在歌单中', 'DUPLICATE_SONG');

    const item: MusicV2PlaylistItem = {
      ...song,
      playlistId,
      sortOrder: Number(body?.sortOrder || 0),
      addedAt: Date.now(),
      updatedAt: Date.now(),
    };
    await db.addMusicV2PlaylistItem(playlistId, item);
    return NextResponse.json({ success: true });
  } catch (error) {
    return internalError('添加歌曲失败', error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ playlistId: string }> }) {
  const username = await getMusicV2Username(request);
  if (!username) return unauthorized();

  try {
    const { playlistId } = await params;
    const playlist = await db.getMusicV2Playlist(playlistId);
    if (!playlist) return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: '歌单不存在' } }, { status: 404 });
    if (playlist.username !== username) return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: '无权限操作此歌单' } }, { status: 403 });

    const body = await request.json().catch(() => null);
    const rawSongIds = body?.songIds;
    if (!Array.isArray(rawSongIds) || rawSongIds.length === 0) {
      return badRequest('songIds 必须为非空数组');
    }

    const normalizedSongIds: string[] = [];
    const seen = new Set<string>();
    for (const rawId of rawSongIds) {
      if (typeof rawId !== 'string' || rawId.trim().length === 0) {
        return badRequest('songIds 必须全部为非空字符串');
      }
      const trimmed = rawId.trim();
      if (seen.has(trimmed)) {
        return badRequest('songIds 不能包含重复项');
      }
      seen.add(trimmed);
      normalizedSongIds.push(trimmed);
    }

    const existingItems = await db.listMusicV2PlaylistItems(playlistId);
    const existingIdSet = new Set(existingItems.map((item) => item.songId));
    const matchedSongIds = normalizedSongIds.filter((id) => existingIdSet.has(id));
    if (existingItems.length > 0 && matchedSongIds.length === 0) {
      return badRequest('未找到可排序的有效歌曲');
    }

    const orderedSongIds = [...matchedSongIds];
    const includedSet = new Set(orderedSongIds);

    for (const item of existingItems) {
      if (!includedSet.has(item.songId)) {
        orderedSongIds.push(item.songId);
      }
    }

    if (orderedSongIds.length > 0) {
      await db.reorderMusicV2PlaylistItems(playlistId, orderedSongIds);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return internalError('调整歌单歌曲顺序失败', error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ playlistId: string }> }) {
  const username = await getMusicV2Username(request);
  if (!username) return unauthorized();

  try {
    const { playlistId } = await params;
    const playlist = await db.getMusicV2Playlist(playlistId);
    if (!playlist) return NextResponse.json({ success: false, error: { code: 'NOT_FOUND', message: '歌单不存在' } }, { status: 404 });
    if (playlist.username !== username) return NextResponse.json({ success: false, error: { code: 'FORBIDDEN', message: '无权限操作此歌单' } }, { status: 403 });

    const { searchParams } = new URL(request.url);
    const songId = searchParams.get('songId');
    if (!songId) return badRequest('缺少 songId');

    await db.removeMusicV2PlaylistItem(playlistId, songId);
    return NextResponse.json({ success: true });
  } catch (error) {
    return internalError('删除歌曲失败', error);
  }
}
