'use client';

import { ArrowLeft, ImageOff, Play, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';

import { formatAppError, readJsonResponse, reportAppError, requestJson } from '@/lib/app-error';
import { cn } from '@/lib/cn';
import { playMusicList } from '@/lib/music/actions';
import { mapSong } from '@/lib/music/shared';
import type { Song } from '@/lib/music/types';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import ErrorNotice from '@/components/ErrorNotice';
import { toast } from '@/components/liquid-glass/glass-toast';
import { AnimatedNumber } from '@/components/motion';
import MusicEmpty, {
  MusicRowListSkeleton,
} from '@/components/music/MusicEmpty';
import MusicPage from '@/components/music/MusicPage';
import SongList from '@/components/music/SongList';
import {
  MUSIC_ART_BROKEN,
  MUSIC_BAR_TITLE,
  MUSIC_COUNT,
  MUSIC_DRAWER_ITEM,
  MUSIC_DRAWER_ITEM_ACTIVE,
  MUSIC_DRAWER_ITEM_IDLE,
  MUSIC_DRAWER_LABEL,
  MUSIC_DRAWER_MARK,
  MUSIC_ICON_BUTTON_DANGER,
  MUSIC_LABEL,
  MUSIC_MUTED,
  MUSIC_PICK_DESC,
  MUSIC_PICK_FRAME,
} from '@/components/music/tokens';
import { ApexButton } from '@/components/ui/ApexButton';

/**
 * 左栏歌单名前面那张小缩略图。
 *
 * 单独拎出来只为一件事：图挂了要有兜底。原来直接把 <img> 丢进框里，既没有
 * onError，也没有空态——图 404 时框里就是浏览器自带的破图图标压在卡纸上。
 * 兜底和歌单卡的破图是同一种（MUSIC_ART_BROKEN），不是热榜套面那种版面。
 */
function PickThumb({ src }: { src?: string }) {
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const url = src && src !== failedCover ? src : '';

  return (
    <span className={MUSIC_PICK_FRAME}>
      {url ? (
        <img
          src={url}
          alt=''
          loading='lazy'
          referrerPolicy='no-referrer'
          onError={() => setFailedCover(url)}
          className='h-full w-full object-cover'
        />
      ) : (
        <span className={MUSIC_ART_BROKEN}>
          <ImageOff className='h-3.5 w-3.5' strokeWidth={1.6} />
        </span>
      )}
    </span>
  );
}

export default function MusicMyPlaylistsPage() {
  const [userPlaylists, setUserPlaylists] = useState<any[]>([]);
  const [selectedUserPlaylist, setSelectedUserPlaylist] = useState<any | null>(
    null
  );
  const [userPlaylistSongs, setUserPlaylistSongs] = useState<any[]>([]);
  // 歌单列表挂载即拉，初值给 true 才不会先闪一帧"还没有歌单"。
  // 下面的曲目列表是人点出来的，初值就留 false。
  const [loadingUserPlaylists, setLoadingUserPlaylists] = useState(true);
  const [playlistsError, setPlaylistsError] = useState<unknown>(null);
  const [songsError, setSongsError] = useState<unknown>(null);
  const [loadingUserPlaylistSongs, setLoadingUserPlaylistSongs] =
    useState(false);
  const [deletingPlaylistId, setDeletingPlaylistId] = useState<string | null>(
    null
  );
  const [removingSongId, setRemovingSongId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{
    open: boolean;
    payload:
      | { type: 'deletePlaylist'; playlistId: string; playlistName: string }
      | { type: 'removeSong'; song: Song }
      | null;
  }>({ open: false, payload: null });
  const selectedPlaylistIdRef = useRef<string | null>(null);

  useEffect(() => {
    selectedPlaylistIdRef.current = selectedUserPlaylist?.id ?? null;
  }, [selectedUserPlaylist?.id]);

  const loadUserPlaylists = useCallback(() => {
    setLoadingUserPlaylists(true);
    setPlaylistsError(null);
    requestJson<any>('/api/music/v2/playlists', undefined, '获取我的歌单')
      .then((data) => setUserPlaylists(data.data?.playlists || []))
      .catch((error) => { reportAppError(error, '获取我的歌单'); setPlaylistsError(error); })
      .finally(() => setLoadingUserPlaylists(false));
  }, []);

  useEffect(() => {
    loadUserPlaylists();
  }, [loadUserPlaylists]);

  const normalizePlaylistSong = (song: any) =>
    mapSong({
      ...song,
      id: song.songId || song.id,
      platform: song.source || song.platform,
      pic: song.cover || song.pic,
      duration: song.durationSec || song.duration,
    });

  const loadUserPlaylistSongs = useCallback((playlistId: string) => {
    setLoadingUserPlaylistSongs(true);
    setSongsError(null);
    requestJson<any>(`/api/music/v2/playlists/${playlistId}/songs`, undefined, '获取歌单歌曲')
      .then((data) => setUserPlaylistSongs(data.data?.songs || []))
      .catch((error) => { reportAppError(error, '获取歌单歌曲'); setSongsError(error); })
      .finally(() => setLoadingUserPlaylistSongs(false));
  }, []);

  // 手机上"进入 / 返回"都是换屏，要把页面带回顶部，否则会落在上一屏滚到的位置。
  // 桌面是两栏并排、没有换屏，别把页面拽走——所以只在小屏做。
  const scrollToTopOnPhone = () => {
    if (window.matchMedia('(max-width: 767px)').matches)
      window.scrollTo({ top: 0 });
  };

  const selectPlaylist = (playlist: any) => {
    setSelectedUserPlaylist(playlist);
    loadUserPlaylistSongs(playlist.id);
    scrollToTopOnPhone();
  };

  const backToList = () => {
    setSelectedUserPlaylist(null);
    setUserPlaylistSongs([]);
    scrollToTopOnPhone();
  };

  const requestDeleteUserPlaylist = (playlistId: string, playlistName: string) => {
    setConfirmDialog({
      open: true,
      payload: { type: 'deletePlaylist', playlistId, playlistName },
    });
  };

  const executeDeleteUserPlaylist = async (playlistId: string) => {
    setDeletingPlaylistId(playlistId);
    try {
      const response = await fetch(`/api/music/v2/playlists/${playlistId}`, {
        method: 'DELETE',
      });
      await readJsonResponse(response, '删除歌单');

      if (selectedUserPlaylist?.id === playlistId) {
        setSelectedUserPlaylist(null);
        setUserPlaylistSongs([]);
      }
      loadUserPlaylists();
      toast.success('已删除歌单');
    } catch (error) {
      reportAppError(error, '删除歌单');
      toast.error(formatAppError(error, '删除歌单'));
    } finally {
      setDeletingPlaylistId(null);
    }
  };

  const requestRemoveSongFromUserPlaylist = (song: Song) => {
    if (!selectedUserPlaylist || reordering || removingSongId !== null) return;
    setConfirmDialog({ open: true, payload: { type: 'removeSong', song } });
  };

  const executeRemoveSongFromUserPlaylist = async (song: Song) => {
    if (!selectedUserPlaylist || reordering || removingSongId !== null) return;

    setRemovingSongId(song.id);
    try {
      const response = await fetch(
        `/api/music/v2/playlists/${
          selectedUserPlaylist.id
        }/songs?songId=${encodeURIComponent(song.id)}`,
        { method: 'DELETE' }
      );
      await readJsonResponse(response, '移除歌曲');

      loadUserPlaylistSongs(selectedUserPlaylist.id);
      toast.success(`已从歌单移除「${song.name}」`);
    } catch (error) {
      reportAppError(error, '移除歌曲');
      toast.error(formatAppError(error, '移除歌曲'));
    } finally {
      setRemovingSongId(null);
    }
  };

  const handleReorderSongs = async (reorderedSongs: Song[]) => {
    if (!selectedUserPlaylist || reordering) return;

    const previousSongs = userPlaylistSongs;
    const rawSongById = new Map<string, (typeof previousSongs)[number]>();
    for (const rawSong of previousSongs) {
      const id = String(rawSong.songId || rawSong.id || '');
      if (id) rawSongById.set(id, rawSong);
    }

    const nextIds: string[] = [];
    const nextRawSongs: typeof previousSongs = [];
    const seen = new Set<string>();
    for (const song of reorderedSongs) {
      if (!song.id || seen.has(song.id)) continue;
      const rawSong = rawSongById.get(song.id);
      if (!rawSong) continue;
      seen.add(song.id);
      nextIds.push(song.id);
      nextRawSongs.push(rawSong);
    }
    for (const rawSong of previousSongs) {
      const id = String(rawSong.songId || rawSong.id || '');
      if (id && !seen.has(id)) {
        seen.add(id);
        nextIds.push(id);
        nextRawSongs.push(rawSong);
      }
    }

    if (nextIds.length === 0) return;

    const playlistId = selectedUserPlaylist.id;
    setUserPlaylistSongs(nextRawSongs);
    setReordering(true);

    try {
      const response = await fetch(`/api/music/v2/playlists/${playlistId}/songs`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ songIds: nextIds }),
      });
      await readJsonResponse(response, '调整歌单歌曲顺序');
      const nextCover = nextRawSongs[0]?.cover || nextRawSongs[0]?.pic;
      if (nextCover) {
        setSelectedUserPlaylist((prev: any) =>
          prev && prev.id === playlistId ? { ...prev, cover: nextCover } : prev
        );
        setUserPlaylists((prev) =>
          prev.map((playlist) =>
            playlist.id === playlistId
              ? { ...playlist, cover: nextCover }
              : playlist
          )
        );
      }
    } catch (error) {
      if (selectedPlaylistIdRef.current === playlistId) {
        setUserPlaylistSongs(previousSongs);
      }
      reportAppError(error, '调整歌单歌曲顺序');
      toast.error(formatAppError(error, '调整歌单歌曲顺序'));
    } finally {
      setReordering(false);
    }
  };

  // 这一页不看播放器状态：点行就是播它，所以行内不接 useNowPlaying，
  // 免得把"上次听的那首"错标成"这个歌单里的第一首"。
  const mappedSongs = userPlaylistSongs.map(normalizePlaylistSong);

  return (
    <MusicPage
      title='我的歌单'
      subtitle={
        userPlaylists.length > 0 ? (
          <AnimatedNumber
            value={Number.isFinite(userPlaylists.length) ? userPlaylists.length : 0}
            suffix=' 个歌单'
          />
        ) : undefined
      }
    >
      {/* 手机上不上下堆叠，两栏二选一：没选中就只有歌单列表，点进一个就整屏让给曲目，
          靠上面那颗返回键退回列表。md 起恢复两栏并排，两栏同时在，返回键收起。 */}
      {loadingUserPlaylists && userPlaylists.length === 0 ? (
        <MusicRowListSkeleton count={4} />
      ) : playlistsError ? (
        <ErrorNotice error={playlistsError} context='获取我的歌单' onRetry={loadUserPlaylists} />
      ) : userPlaylists.length === 0 ? (
        <MusicEmpty
          className='apex-music-empty'
          title='收好喜欢的歌，留给下一次播放'
          hint='搜索一首歌，点击歌曲旁的爱心即可创建歌单并加入。'
          action={
            <ApexButton asChild tone='primary' size='md' pull={false}>
              <Link href='/music/search'>去找音乐</Link>
            </ApexButton>
          }
        />
      ) : (
        <div className='apex-playlist-workspace f1-playlist-library grid grid-cols-1 gap-6 md:grid-cols-3'>
          <div
            className={cn(
              'f1-playlist-directory md:col-span-1',
              selectedUserPlaylist && 'hidden md:block'
            )}
          >
            <span className={cn(MUSIC_LABEL, 'mb-2 block')}>歌单</span>
            {loadingUserPlaylists ? (
              <MusicRowListSkeleton count={4} />
            ) : (
              <div className='flex flex-col gap-2'>
                {userPlaylists.map((playlist) => {
                  const active = selectedUserPlaylist?.id === playlist.id;
                  return (
                    <button
                      key={playlist.id}
                      type='button'
                      aria-pressed={active}
                      onClick={(event) => {
                        event.stopPropagation();
                        selectPlaylist(playlist);
                      }}
                      className={cn(
                        MUSIC_DRAWER_ITEM,
                        active
                          ? MUSIC_DRAWER_ITEM_ACTIVE
                          : MUSIC_DRAWER_ITEM_IDLE
                      )}
                    >
                      <PickThumb src={playlist.cover} />
                      <span className='min-w-0 flex-1'>
                        <span
                          className={cn(MUSIC_DRAWER_LABEL, 'block truncate')}
                        >
                          {playlist.name}
                        </span>
                        {playlist.description ? (
                          <span className={cn(MUSIC_PICK_DESC, 'block')}>
                            {playlist.description}
                          </span>
                        ) : typeof playlist.song_count === 'number' ? (
                          <span className={cn(MUSIC_PICK_DESC, 'block')}>
                            <AnimatedNumber
                              value={
                                Number.isFinite(playlist.song_count)
                                  ? playlist.song_count
                                  : 0
                              }
                              suffix=' 首'
                            />
                          </span>
                        ) : null}
                      </span>
                      {active ? (
                        <span aria-hidden className={MUSIC_DRAWER_MARK} />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div
            className={cn(
              'f1-playlist-tracks md:col-span-2',
              !selectedUserPlaylist && 'hidden md:block'
            )}
          >
            {selectedUserPlaylist ? (
              <>
                <ApexButton
                  tone='surface'
                  size='sm'
                  pull={false}
                  touchExpand
                  onClick={(event) => {
                    event.stopPropagation();
                    backToList();
                  }}
                  icon={<ArrowLeft strokeWidth={2} aria-hidden='true' />}
                  iconPosition='start'
                  className='mb-4 md:hidden'
                >
                  全部歌单
                </ApexButton>
                {/* 这里不画下边框：曲目列表自己的上沿有一道实线，两条线一叠会像画歪了。 */}
                <div className='flex flex-wrap items-start justify-between gap-3 pb-2'>
                  <div className='min-w-0 flex-1'>
                    <div
                      className={cn(
                        MUSIC_BAR_TITLE,
                        'break-words text-[calc(20*var(--music-px))]'
                      )}
                    >
                      {selectedUserPlaylist.name}
                    </div>
                    {selectedUserPlaylist.description ? (
                      <p
                        className={cn(
                          MUSIC_MUTED,
                          'mt-1 font-music-body text-[calc(12*var(--music-px))]'
                        )}
                      >
                        {selectedUserPlaylist.description}
                      </p>
                    ) : null}
                  </div>
                  <div className='flex shrink-0 flex-wrap items-center gap-2'>
                    <span className={MUSIC_COUNT}>
                      <AnimatedNumber
                        value={
                          Number.isFinite(mappedSongs.length)
                            ? mappedSongs.length
                            : 0
                        }
                        suffix=' 首'
                      />
                    </span>
                    <ApexButton
                      tone='primary'
                      size='md'
                      pull={false}
                      onClick={(event) => {
                        event.stopPropagation();
                        playMusicList(mappedSongs, selectedUserPlaylist.name);
                      }}
                      disabled={mappedSongs.length === 0}
                      icon={<Play className='fill-current' aria-hidden='true' />}
                      iconPosition='start'
                    >
                      播放全部
                    </ApexButton>
                    <ApexButton
                      tone='surface'
                      size='md'
                      pull={false}
                      touchExpand
                      onClick={(event) => {
                        event.stopPropagation();
                        requestDeleteUserPlaylist(
                          selectedUserPlaylist.id,
                          selectedUserPlaylist.name
                        );
                      }}
                      disabled={deletingPlaylistId !== null}
                      icon={<Trash2 strokeWidth={2} aria-hidden='true' />}
                      iconPosition='start'
                      className='text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300'
                    >
                      {deletingPlaylistId === selectedUserPlaylist.id
                        ? '删除中…'
                        : '删除歌单'}
                    </ApexButton>
                  </div>
                </div>

                {loadingUserPlaylistSongs ? (
                  <MusicRowListSkeleton count={6} />
                ) : songsError ? (
                  <ErrorNotice error={songsError} context='获取歌单歌曲' onRetry={() => loadUserPlaylistSongs(selectedUserPlaylist.id)} />
                ) : mappedSongs.length === 0 ? (
                  <MusicEmpty
                    className='mt-4'
                    title='这个歌单还是空的'
                    hint='在歌曲行上点那颗心，把歌加进来。'
                    action={
                      <ApexButton asChild tone='primary' size='md' pull={false}>
                        <Link href='/music/search'>去搜索歌曲</Link>
                      </ApexButton>
                    }
                  />
                ) : (
                  <SongList
                    songs={mappedSongs}
                    sortable
                    reorderDisabled={reordering || removingSongId !== null}
                    onReorder={handleReorderSongs}
                    extraActions={(song) => (
                      <button
                        type='button'
                        title='从歌单移除'
                        aria-label={`从歌单移除《${song.name}》`}
                        disabled={reordering || removingSongId !== null}
                        onClick={(event) => {
                          event.stopPropagation();
                          requestRemoveSongFromUserPlaylist(song);
                        }}
                        className={MUSIC_ICON_BUTTON_DANGER}
                      >
                        <Trash2 className='h-3.5 w-3.5' strokeWidth={1.9} />
                      </button>
                    )}
                  />
                )}
              </>
            ) : (
              <MusicEmpty
                className='min-h-[280px]'
                title='还没有选中歌单'
                hint='从左边挑一个，曲目会显示在这里。'
              />
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        isOpen={confirmDialog.open}
        variant='danger'
        title={confirmDialog.payload?.type === 'deletePlaylist' ? '删除歌单' : '移除歌曲'}
        message={
          confirmDialog.payload?.type === 'deletePlaylist'
            ? `确定要删除歌单「${confirmDialog.payload.playlistName}」吗？此操作无法撤销。`
            : confirmDialog.payload?.type === 'removeSong'
              ? `确定要从歌单中移除「${confirmDialog.payload.song.name}」吗？`
              : ''
        }
        confirmText={
          confirmDialog.payload?.type === 'deletePlaylist' ? '删除歌单' : '移除歌曲'
        }
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, open: false }))}
        onConfirm={() => {
          const pending = confirmDialog.open ? confirmDialog.payload : null;
          setConfirmDialog((prev) => ({ ...prev, open: false }));
          if (!pending) return;
          if (pending.type === 'deletePlaylist') {
            void executeDeleteUserPlaylist(pending.playlistId);
          } else {
            void executeRemoveSongFromUserPlaylist(pending.song);
          }
        }}
      />
    </MusicPage>
  );
}
