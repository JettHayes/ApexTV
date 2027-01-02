'use client';

import { Music2, Play } from 'lucide-react';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import { isRequestCancelled, reportAppError, requestJson } from '@/lib/app-error';
import { playMusicList } from '@/lib/music/actions';
import { mapSong, musicSources, normalizeSource } from '@/lib/music/shared';
import type { Song } from '@/lib/music/types';

import ErrorNotice from '@/components/ErrorNotice';
import MusicEmpty, { MusicRowListSkeleton } from '@/components/music/MusicEmpty';
import MusicPage from '@/components/music/MusicPage';
import SongList from '@/components/music/SongList';
import { MUSIC_COUNT } from '@/components/music/tokens';
import { ApexButton } from '@/components/ui/ApexButton';

interface MusicCollectionDetailPageProps {
  defaultTitle: string;
  subtitlePrefix: string;
  endpointPath: string;
  idParamName: string;
  errorContext: string;
  emptyTitle: string;
  emptyHint: string;
  requireSuccessFlag?: boolean;
}

export default function MusicCollectionDetailPage({
  defaultTitle,
  subtitlePrefix,
  endpointPath,
  idParamName,
  errorContext,
  emptyTitle,
  emptyHint,
  requireSuccessFlag = false,
}: MusicCollectionDetailPageProps) {
  const params = useParams<{ source: string; playlistId: string }>();
  const searchParams = useSearchParams();
  const source = normalizeSource(params.source);
  const playlistId = decodeURIComponent(params.playlistId);
  const title = searchParams.get('name') || defaultTitle;
  const [songs, setSongs] = useState<Song[]>([]);
  // 初值 true：进页就拉曲目，给 false 会先闪一帧空态再跳成骨架。
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [retry, setRetry] = useState(0);
  const [failedCover, setFailedCover] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    requestJson<{ success?: boolean; data?: { list?: unknown[] } }>(
      `${endpointPath}?source=${source}&${idParamName}=${encodeURIComponent(playlistId)}`
    )
      .then((data) => {
        if (requireSuccessFlag && !data.success) {
          setSongs([]);
          return;
        }
        setSongs((data.data?.list || []).map(mapSong));
      })
      .catch((err) => {
        if (!isRequestCancelled(err)) {
          reportAppError(err, errorContext);
          setError(err);
        }
      })
      .finally(() => setLoading(false));
  }, [source, playlistId, retry, endpointPath, idParamName, requireSuccessFlag, errorContext]);

  const sourceLabel = musicSources.find((item) => item.key === source)?.label || source;
  const heroCover = songs[0]?.pic && songs[0].pic !== failedCover ? songs[0].pic : '';

  return (
    <MusicPage
      title={title}
      subtitle={`${subtitlePrefix} · ${sourceLabel}`}
    >
      <div className='f1-music-detail-hero'>
        <div className='f1-music-detail-cover'>
          {heroCover ? (
            <img
              src={heroCover}
              alt=''
              referrerPolicy='no-referrer'
              onError={() => setFailedCover(heroCover)}
            />
          ) : (
            <Music2 aria-hidden='true' />
          )}
        </div>
        <div className='f1-music-detail-copy min-w-0'>
          <span className='f1-music-detail-kicker'>{sourceLabel}</span>
          <h2>{title}</h2>
          <div className='f1-music-detail-actions'>
            <span className={MUSIC_COUNT}>{songs.length} 首</span>
            <ApexButton
              tone='primary'
              size='md'
              pull={false}
              onClick={() => playMusicList(songs, title)}
              disabled={songs.length === 0}
              icon={<Play className='fill-current' aria-hidden='true' />}
              iconPosition='start'
            >
              播放全部
            </ApexButton>
          </div>
        </div>
      </div>
      <div className='f1-music-detail-tracks'>
        <h2>曲目列表</h2>
      {loading ? (
        <MusicRowListSkeleton count={10} />
      ) : error ? (
        <ErrorNotice error={error} context={errorContext} onRetry={() => setRetry((value) => value + 1)} />
      ) : songs.length > 0 ? (
        <SongList songs={songs} />
      ) : (
        <MusicEmpty
          title={emptyTitle}
          hint={emptyHint}
        />
      )}
      </div>
    </MusicPage>
  );
}
