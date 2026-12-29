'use client';

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  restrictToParentElement,
  restrictToVerticalAxis,
} from '@dnd-kit/modifiers';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Clock3, GripVertical, ImageOff } from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/cn';
import { addMusicSongToPlaylist, playMusicLater, playMusicSong } from '@/lib/music/actions';
import { songKey, useNowPlaying } from '@/lib/music/now-playing';
import { musicSources } from '@/lib/music/shared';
import type { Song } from '@/lib/music/types';

import { AnimatedHeartIcon } from '@/components/motion';

import {
  MUSIC_ART_BROKEN,
  MUSIC_ICON_BUTTON,
  MUSIC_LIST,
  MUSIC_QUEUE_GRIP,
  MUSIC_ROW_ACTIONS,
  MUSIC_ROW_ART,
  MUSIC_ROW_ARTIST,
  MUSIC_ROW_DURATION,
  MUSIC_ROW_INDEX,
  MUSIC_ROW_NAME,
  MUSIC_ROW_NAME_THEME,
  MUSIC_ROW_PLAYING,
  MUSIC_ROW_SOURCE,
  MUSIC_ROW_TEXT,
} from './tokens';

/** 时长：接口给的格式不统一（有的 "04:29"、有的就是秒数），能认的都认。 */
function formatDuration(song: Song): string {
  const text = song.durationText ? String(song.durationText) : '';
  if (/^\d+:\d{2}$/.test(text)) return text;

  const seconds = Number(song.duration) || Number(text) || 0;
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const minutes = Math.floor(seconds / 60);
  return `${String(minutes).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
}

function sourceLabel(platform?: string): string {
  return musicSources.find((item) => item.key === platform)?.label || '';
}

/**
 * 歌曲行。封面是一张圆盘——外壳是盘，中间的封面是标签，盘上一道会转的高光；
 * 正在播放那一条盘转起来、左缘起一道主题色、歌名转主题色。
 *
 * 正在播放的判断是"够用"而不是"准确"的，见 src/lib/music/now-playing.ts。
 */
function SongRow({
  song,
  index,
  nowPlaying,
  extraActions,
  dragHandle,
  rowRef,
  rowStyle,
  isDragging,
}: {
  song: Song;
  index: number;
  /** 当前播放曲目的 key，由 SongList 统一读一次，别每行各订一份。 */
  nowPlaying: string | null;
  /** 行尾追加的动作（"我的歌单"里的移除）。渲染在同一格里，不改列数。 */
  extraActions?: React.ReactNode;
  /** 仅可排序模式传入的拖拽握把，独立于主播放触发器。 */
  dragHandle?: React.ReactNode;
  rowRef?: (node: HTMLDivElement | null) => void;
  rowStyle?: CSSProperties;
  isDragging?: boolean;
}) {
  const [failedCover, setFailedCover] = useState<string | null>(null);
  const [likedPulse, setLikedPulse] = useState(false);
  const likedPulseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (likedPulseTimerRef.current !== null) {
        window.clearTimeout(likedPulseTimerRef.current);
      }
    };
  }, []);

  const playing = nowPlaying !== null && nowPlaying === songKey(song);
  const cover = song.pic && song.pic !== failedCover ? song.pic : '';
  const duration = formatDuration(song);
  const label = sourceLabel(song.platform);

  return (
    <div
      ref={rowRef}
      style={rowStyle}
      aria-current={playing ? 'true' : undefined}
      className={cn(
        'f1-song-row group relative transition-colors duration-150 hover:bg-music-card-2/70 dark:hover:bg-music-night-card-2/70',
        dragHandle && 'f1-song-row--sortable',
        playing && MUSIC_ROW_PLAYING,
        isDragging &&
          'bg-music-card-2 opacity-[0.92] shadow-lg shadow-black/25 dark:bg-music-night-card-2 dark:shadow-black/50'
      )}
    >
      {dragHandle}

      <button
        type='button'
        onClick={() => playMusicSong(song, index)}
        aria-label={`播放《${song.name}》 - ${song.artist}`}
        className='f1-song-play-trigger'
      >
        <span className={MUSIC_ROW_INDEX}>{String(index + 1).padStart(2, '0')}</span>

        <span className={MUSIC_ROW_ART}>
          {cover ? (
            <img
              src={cover}
              alt=''
              loading='lazy'
              referrerPolicy='no-referrer'
              onError={() => setFailedCover(cover)}
              className='h-full w-full object-cover'
            />
          ) : (
            // 缺少封面或图片加载失败时保留歌曲信息和播放操作。
            <span className={MUSIC_ART_BROKEN}>
              <ImageOff className='h-3.5 w-3.5' strokeWidth={1.6} />
            </span>
          )}
        </span>

        <span className={MUSIC_ROW_TEXT}>
          <span className={cn(MUSIC_ROW_NAME, playing && MUSIC_ROW_NAME_THEME)}>
            {song.name}
          </span>
          <span className={MUSIC_ROW_ARTIST}>{song.artist}</span>
        </span>

        <span className={MUSIC_ROW_DURATION}>{duration}</span>
        <span className={MUSIC_ROW_SOURCE}>{label}</span>
      </button>

      <div className={cn(MUSIC_ROW_ACTIONS, 'f1-song-actions')}>
        <button
          type='button'
          title='添加到歌单'
          aria-label={`添加《${song.name}》到歌单`}
          onClick={() => {
            setLikedPulse(true);
            if (likedPulseTimerRef.current !== null) {
              window.clearTimeout(likedPulseTimerRef.current);
            }
            likedPulseTimerRef.current = window.setTimeout(() => {
              likedPulseTimerRef.current = null;
              setLikedPulse(false);
            }, 320);
            addMusicSongToPlaylist(song);
          }}
          className={MUSIC_ICON_BUTTON}
        >
          <AnimatedHeartIcon
            active={likedPulse}
            size={14}
            strokeWidth={1.9}
            className='h-3.5 w-3.5'
          />
        </button>
        <button
          type='button'
          title='稍后播放'
          aria-label={`稍后播放《${song.name}》`}
          onClick={() => playMusicLater(song)}
          className={MUSIC_ICON_BUTTON}
        >
          <Clock3 className='h-3.5 w-3.5' strokeWidth={1.9} />
        </button>
        {extraActions}
      </div>
    </div>
  );
}

function SortableSongRow({
  song,
  index,
  nowPlaying,
  extraActions,
  reorderDisabled,
}: {
  song: Song;
  index: number;
  nowPlaying: string | null;
  extraActions?: React.ReactNode;
  reorderDisabled?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: song.id, disabled: reorderDisabled });

  const rowStyle: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
  };

  return (
    <SongRow
      song={song}
      index={index}
      nowPlaying={nowPlaying}
      extraActions={extraActions}
      rowRef={setNodeRef}
      rowStyle={rowStyle}
      isDragging={isDragging}
      dragHandle={
        <button
          type='button'
          aria-label={`拖动排序《${song.name}》`}
          title='拖动排序'
          disabled={reorderDisabled}
          onClick={(event) => event.stopPropagation()}
          style={{ touchAction: 'none' }}
          className={cn(
            MUSIC_QUEUE_GRIP,
            'f1-song-grip',
            reorderDisabled && 'cursor-not-allowed opacity-40'
          )}
          {...attributes}
          {...(reorderDisabled ? {} : listeners)}
        >
          <GripVertical className='h-3.5 w-3.5' strokeWidth={2} />
        </button>
      }
    />
  );
}

function SortableSongList({
  songs,
  nowPlaying,
  extraActions,
  onReorder,
  reorderDisabled,
}: {
  songs: Song[];
  nowPlaying: string | null;
  extraActions?: (song: Song, index: number) => React.ReactNode;
  onReorder?: (reorderedSongs: Song[]) => void;
  reorderDisabled?: boolean;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    if (reorderDisabled) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = songs.findIndex((item) => item.id === active.id);
    const newIndex = songs.findIndex((item) => item.id === over.id);
    if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return;

    onReorder?.(arrayMove(songs, oldIndex, newIndex));
  };

  return (
    <div className={cn(MUSIC_LIST, 'f1-song-list')}>
      <div className='f1-song-columns f1-song-columns--sortable' aria-hidden='true'>
        <span />
        <span>#</span>
        <span>歌曲 / 歌手</span>
        <span>时长</span>
        <span>音源</span>
        <span>操作</span>
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
        modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      >
        <SortableContext
          items={songs.map((song) => song.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className='f1-song-rows'>
            {songs.map((song, index) => (
              <SortableSongRow
                key={song.id}
                song={song}
                index={index}
                nowPlaying={nowPlaying}
                extraActions={extraActions?.(song, index)}
                reorderDisabled={reorderDisabled}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}

export default function SongList({
  songs,
  extraActions,
  sortable,
  onReorder,
  reorderDisabled,
}: {
  songs: Song[];
  /** 每行都要追加的一个动作，见 SongRow。 */
  extraActions?: (song: Song, index: number) => React.ReactNode;
  sortable?: boolean;
  onReorder?: (reorderedSongs: Song[]) => void;
  reorderDisabled?: boolean;
}) {
  // 整张列表只订一次"正在播放"，不要每行各订一份。
  const nowPlaying = useNowPlaying();

  if (songs.length === 0) return null;

  if (sortable) {
    return (
      <SortableSongList
        songs={songs}
        nowPlaying={nowPlaying}
        extraActions={extraActions}
        onReorder={onReorder}
        reorderDisabled={reorderDisabled}
      />
    );
  }

  return (
    <div className={cn(MUSIC_LIST, 'f1-song-list')}>
      <div className='f1-song-columns' aria-hidden='true'><span>#</span><span>歌曲 / 歌手</span><span>时长</span><span>音源</span><span>操作</span></div>
      {songs.map((song, index) => (
        <SongRow
          key={`${song.platform}-${song.id}-${index}`}
          song={song}
          index={index}
          nowPlaying={nowPlaying}
          extraActions={extraActions?.(song, index)}
        />
      ))}
    </div>
  );
}
