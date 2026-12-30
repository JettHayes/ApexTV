/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  PointerSensor,
  TouchSensor,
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
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, ImageOff, ListMusic, SkipBack, SkipForward, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { AnimatePresence, type PanInfo, useDragControls } from 'motion/react';
import * as m from 'motion/react-m';
import { useRouter } from 'next/navigation';
import { type CSSProperties, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import { formatAppError,readJsonResponse, reportAppError } from '@/lib/app-error';
import { cn } from '@/lib/cn';
import { F1_SPRING, F1_TRANSITIONS, smoothScrollBehavior } from '@/lib/motion';
import { getSourceDisplayLabel, normalizeSource, SourcePill } from '@/lib/music/shared';
import type { MusicQuality, MusicSource, Song } from '@/lib/music/types';

import AddToPlaylistModal from '@/components/AddToPlaylistModal';
import LyricsPiPWindow from '@/components/LyricsPiPWindow';
import {
  AnimatedHeartIcon,
  AnimatedNumber,
  AnimatedPlayModeIcon,
  AnimatedPlayPauseIcon,
  AnimatedVolumeIcon,
} from '@/components/motion';
import MusicEmpty from '@/components/music/MusicEmpty';
import {
  MUSIC_ART_BROKEN,
  MUSIC_COUNT,
  MUSIC_DANGER_BUTTON,
  MUSIC_ICON_BUTTON,
  MUSIC_ICON_BUTTON_DANGER,
  MUSIC_QUEUE_BODY,
  MUSIC_QUEUE_GRIP,
  MUSIC_QUEUE_HEAD,
  MUSIC_QUEUE_ROW,
  MUSIC_QUEUE_SHELL,
  MUSIC_QUEUE_TITLE,
  MUSIC_ROW_ART,
  MUSIC_ROW_ARTIST,
  MUSIC_ROW_INDEX,
  MUSIC_ROW_NAME,
  MUSIC_ROW_NAME_THEME,
  MUSIC_ROW_PLAYING,
  MUSIC_ROW_SOURCE,
  MUSIC_ROW_TEXT,
  MUSIC_TYPE_SCALE,
} from '@/components/music/tokens';
import PageLayout from '@/components/PageLayout';
import Toast, { ToastProps } from '@/components/Toast';
import { ApexButton } from '@/components/ui/ApexButton';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

import type { MusicQueueItem, MusicSyncState } from '@/types/watch-room';

const SPECTRUM_BIN_COUNT = 96;
const SPECTRUM_IDLE_LEVEL = 0.02;
const SPECTRUM_EDGE_TRIM = 8;
const SPECTRUM_REFERENCE_VOLUME = 10;
const SPECTRUM_MIN_VOLUME = 5;
const SPECTRUM_MAX_REFERENCE_VOLUME = 15;
const EQ_BANDS = [
  { label: '31', frequency: 31 }, { label: '62', frequency: 62 },
  { label: '125', frequency: 125 }, { label: '250', frequency: 250 },
  { label: '500', frequency: 500 }, { label: '1K', frequency: 1000 },
  { label: '2K', frequency: 2000 }, { label: '4K', frequency: 4000 },
  { label: '8K', frequency: 8000 }, { label: '16K', frequency: 16000 },
] as const;
const DEFAULT_EQ_GAINS = EQ_BANDS.map(() => 0);
const EQ_PRESETS = {
  Flat: DEFAULT_EQ_GAINS,
  流行: [4, 3, -1, -2, 1, 2, 3, 2, 4, 3], 摇滚: [5, 4, 2, 1, -1, -2, 2, 3, 4, 5],
  古典: [4, 3, 1, 1, 0, 1, -1, -2, -3, -4], 人声: [-3, -2, -1, 1, 3, 4, 3, 2, -1, -2],
  电子: [5, 4, 1, -2, -2, 0, 3, 4, 4, 3], 重低音: [7, 6, 4, 3, 1, 0, 0, 0, 0, 0],
} as const;
const REVERB_PRESETS = {
  none: { label: '关闭', source: null, main: 1, send: 0 },
  telephone: { label: '电话', source: 'filter-telephone.wav', main: 0, send: 3 },
  church: { label: '教堂', source: 's2_r4_bd.wav', main: 1.8, send: 0.9 },
  hall: { label: '大厅', source: 'bright-hall.wav', main: 0.8, send: 2.4 },
  cinema: { label: '电影院', source: 'cinema-diningroom.wav', main: 0.6, send: 2.3 },
  dining: { label: '餐厅', source: 'dining-living-true-stereo.wav', main: 0.6, send: 1.8 },
  living: { label: '卫生间', source: 'living-bedroom-leveled.wav', main: 1.6, send: 2.1 },
  spreader: { label: '室内', source: 'spreader50-65ms.wav', main: 1, send: 2.5 },
  stereo: { label: '立体声', source: 'cardiod-35-10-spread.wav', main: 1.8, send: 0.6 },
  matrix1: { label: '矩阵混响 (1)', source: 'matrix-reverb1.wav', main: 1.5, send: 0.9 },
  matrix2: { label: '矩阵混响 (2)', source: 'matrix-reverb2.wav', main: 1.3, send: 1 },
  cardiod: { label: '心形扩散', source: 'cardiod-35-10-spread.wav', main: 1.8, send: 0.6 },
  magnetic: { label: '磁性立体声', source: 'tim-omni-35-10-magnetic.wav', main: 1, send: 0.2 },
  spring: { label: '反馈弹簧', source: 'feedback-spring.wav', main: 1.8, send: 0.8 },
} as const;

interface PlayRecord {
  platform: MusicSource;
  id: string;
  playTime: number; // 播放时间（秒）
  duration: number; // 总时长（秒）
  timestamp: number; // 添加时间戳
}

interface LyricLine {
  time: number;
  text: string;
  translation?: string;
}

interface DbRecord {
  source: MusicSource;
  songId: string;
  id: string;
  playProgressSec: number;
  durationSec: number;
  createdAt: number;
  lastPlayedAt: number;
  name: string;
  artist: string;
  album?: string;
  cover?: string;
  durationText?: string;
  songmid?: string;
}

function getMusicQueueItemKey(song: { id: string; platform?: string }, fallbackPlatform = '') {
  return `${song.platform || fallbackPlatform}:${song.id}`;
}

// 播放列表里的一行。只有左侧握把能触发拖拽，整行点击仍然是“播放这首”。
function SortablePlaylistRow({
  song,
  index,
  isActive,
  onPlay,
  onDelete,
}: {
  song: Song;
  /** 队列里的位次，渲染成 01/02 那种等宽序号。 */
  index: number;
  isActive: boolean;
  onPlay: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: song.id });
  const [coverFailed, setCoverFailed] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 10 : undefined,
  };

  const cover = song.pic && !coverFailed ? song.pic : '';
  const sourceLabel = getSourceDisplayLabel(song.platform);

  return (
    <div
      ref={setNodeRef}
      style={style}
      aria-current={isActive ? 'true' : undefined}
      className={cn(
        MUSIC_QUEUE_ROW,
        'f1-queue-row',
        isActive && MUSIC_ROW_PLAYING,
        isDragging && 'opacity-90 shadow-lg shadow-black/40'
      )}
    >
      {/* 握把独立于播放按钮，拖完松手不会误触发播放。 */}
      <button
        type="button"
        aria-label={`拖动调整《${song.name}》的顺序`}
        onClick={(event) => event.stopPropagation()}
        className={cn(MUSIC_QUEUE_GRIP, 'f1-queue-grip')}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-3.5 w-3.5" strokeWidth={2} />
      </button>

      <button
        type="button"
        onClick={onPlay}
        aria-label={`播放《${song.name}》 - ${song.artist}`}
        className="f1-queue-play-trigger"
      >
        <span className={MUSIC_ROW_INDEX}>{String(index + 1).padStart(2, '0')}</span>

        <span className={MUSIC_ROW_ART}>
          {cover ? (
            <img
              src={cover}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setCoverFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className={MUSIC_ART_BROKEN}>
              <ImageOff className="h-3.5 w-3.5" strokeWidth={1.6} />
            </span>
          )}
        </span>

        <span className={MUSIC_ROW_TEXT}>
          <span className={cn(MUSIC_ROW_NAME, isActive && MUSIC_ROW_NAME_THEME)}>
            {song.name}
          </span>
          <span className={MUSIC_ROW_ARTIST}>{song.artist}</span>
        </span>

        <span className={MUSIC_ROW_SOURCE}>{sourceLabel}</span>
      </button>

      <button
        type="button"
        title="从列表移除"
        aria-label={`从列表移除《${song.name}》`}
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
        }}
        className={MUSIC_ICON_BUTTON_DANGER}
      >
        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.9} />
      </button>
    </div>
  );
}

function AudioSpectrumCanvas({
  barsRef,
  compact = false,
}: {
  barsRef: React.MutableRefObject<number[]>;
  compact?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const themeColor = getComputedStyle(canvas).getPropertyValue('--ptv-action').trim();

    let cssWidth = 0;
    let lastBars: number[] | null = null;
    let frameId = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      cssWidth = rect.width;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      lastBars = null;
    };

    const draw = () => {
      frameId = window.requestAnimationFrame(draw);
      const bars = barsRef.current;
      const { width, height } = canvas;
      if (bars === lastBars || !cssWidth || !width || !height) return;
      lastBars = bars;

      const dpr = window.devicePixelRatio || 1;
      ctx.clearRect(0, 0, width, height);

      const targetPitch = compact ? 4.2 : 4.6;
      const gap = Math.max(1, Math.round(dpr));
      const count = Math.max(1, Math.floor(cssWidth / targetPitch));
      const barWidth = Math.max(2 * dpr, (width - gap * (count - 1)) / count);
      const cubeHeight = compact ? Math.max(2, Math.round(2 * dpr)) : Math.max(2, Math.round(2.5 * dpr));
      const cubeGap = 1;
      const scaleBase = compact ? height * 1.55 : height * 1.42;


      const sampleBar = (index: number) => {
        const usableLength = Math.max(1, bars.length - SPECTRUM_EDGE_TRIM * 2);
        const mappedStart = SPECTRUM_EDGE_TRIM + Math.floor((index / count) * usableLength);
        const start = Math.min(bars.length - 1, mappedStart);
        const mappedEnd = SPECTRUM_EDGE_TRIM + Math.max(mappedStart + 1, Math.floor(((index + 1) / count) * usableLength));
        const end = Math.min(bars.length, Math.max(start + 1, mappedEnd));
        let total = 0;
        for (let i = start; i < end; i++) total += bars[i] ?? 0;
        return total / Math.max(1, end - start);
      };

      ctx.fillStyle = themeColor;
      ctx.strokeStyle = themeColor;
      ctx.beginPath();

      for (let i = 0; i < count; i++) {
        const q = Math.max(SPECTRUM_IDLE_LEVEL, sampleBar(i)) * scaleBase;
        const cubeCount = Math.max(1, Math.ceil(q / Math.max(1, barWidth * 0.9)));
        const x = i === count - 1 ? width - barWidth : i * (barWidth + gap);

        for (let segment = 0; segment < cubeCount; segment++) {
          const y = height - segment * (cubeHeight + cubeGap);
          ctx.roundRect(x, y - cubeHeight, barWidth, cubeHeight, Math.min(2 * dpr, cubeHeight / 2));
        }
      }
      ctx.fill();
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    frameId = window.requestAnimationFrame(draw);
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frameId);
    };
  }, [barsRef, compact]);

  return (
    <div
      className={`relative w-full overflow-hidden ${compact ? 'h-6' : 'h-8'}`}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-50" />
    </div>
  );
}


const VINYL_NEEDLE_SVG = "url('/vinyl-needle.svg')";

function VinylTurntable({
  cover,
  title,
  isPlaying,
  className = '',
}: {
  cover?: string;
  title: string;
  isPlaying: boolean;
  className?: string;
}) {
  return (
    <div
      className={`relative mx-auto mt-12 mb-5 flex h-[280px] w-[280px] items-center justify-center md:mt-16 md:mb-8 md:h-[340px] md:w-[340px] ${className}`}
      aria-label="黑胶唱片机封面"
    >
      <div
        className="pointer-events-none absolute left-1/2 top-[-54px] z-20 h-[140px] w-[108px] drop-shadow-xl transition-transform duration-500"
        style={{
          marginLeft: '-20px',
          backgroundImage: VINYL_NEEDLE_SVG,
          backgroundRepeat: 'no-repeat',
          backgroundSize: 'contain',
          transformOrigin: '20px 20px',
          transform: isPlaying ? 'rotate(0deg)' : 'rotate(-30deg)',
        }}
      />
      <div
        className="relative flex h-[246px] w-[246px] items-center justify-center overflow-hidden rounded-full md:h-[300px] md:w-[300px]"
        style={{
          background: "var(--ptv-vinyl-texture)",
          boxShadow: "var(--ptv-record-shadow)",
          animation: 'vinyl-spin 20s linear infinite',
          animationPlayState: isPlaying ? 'running' : 'paused',
        }}
      >
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            background: "var(--ptv-vinyl-grooves)",
          }}
        />
        <div className="pointer-events-none absolute left-[18%] top-[10%] h-[42%] w-[22%] rotate-[-28deg] rounded-full bg-white/10 blur-md" />
        <div className="relative z-10 flex h-[158px] w-[158px] items-center justify-center overflow-hidden rounded-full border-[5px] border-black bg-zinc-800 md:h-[192px] md:w-[192px]">
          {cover ? (
            <img
              src={cover}
              alt={title}
              className="h-full w-full rounded-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : (
            <svg className="h-14 w-14 text-zinc-500 md:h-16 md:w-16" fill="currentColor" viewBox="0 0 20 20">
              <path d="M18 3a1 1 0 00-1.196-.98l-10 2A1 1 0 006 5v9.114A4.369 4.369 0 005 14c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V7.82l8-1.6v5.894A4.37 4.37 0 0015 12c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V3z" />
            </svg>
          )}
        </div>
        <div className="pointer-events-none absolute z-20 h-3 w-3 rounded-full border border-white/30 bg-zinc-950" />
      </div>
    </div>
  );
}

// 扩展 Window 接口以支持 Document PiP API
declare global {
  interface Window {
    documentPictureInPicture?: {
      requestWindow: (options: { width: number; height: number }) => Promise<Window>;
      window: Window | null;
    };
  }
}

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

const subscribeMobileViewport = (callback: () => void) => {
  if (typeof window === 'undefined') return () => {};
  const mql = window.matchMedia('(max-width: 767px)');
  mql.addEventListener('change', callback);
  return () => mql.removeEventListener('change', callback);
};

const getMobileViewportSnapshot = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(max-width: 767px)').matches;

const isSheetDismissed = (info: PanInfo, offsetThreshold = 90) =>
  info.offset.y > offsetThreshold || info.velocity.y > 480;

export default function MusicClient({ children: _children }: { children?: React.ReactNode }) {
  const router = useRouter();
  const watchRoom = useWatchRoomContextSafe();
  const mounted = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );
  const isMobileViewport = useSyncExternalStore(
    subscribeMobileViewport,
    getMobileViewportSnapshot,
    getServerSnapshot
  );
  const listeningDragControls = useDragControls();
  const sleepTimerDragControls = useDragControls();
  const qualityMenuDragControls = useDragControls();
  const [currentSource, setCurrentSource] = useState<MusicSource>('wy');
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(100);
  const [quality, setQuality] = useState<MusicQuality>('flac24bit');
  const [playMode, setPlayMode] = useState<'loop' | 'single' | 'random'>('loop');
  const [currentSongIndex, setCurrentSongIndex] = useState(-1);
  const [showPlayer, setShowPlayer] = useState(false);
  const [showLyrics, setShowLyrics] = useState(false);
  const [mobileLyricsView, setMobileLyricsView] = useState<'lyrics' | 'vinyl'>('lyrics');
  const [musicProxyEnabled, setMusicProxyEnabled] = useState(() => {
    if (typeof window === 'undefined') return true;
    return (window as any).RUNTIME_CONFIG?.MUSIC_PROXY_ENABLED !== false;
  });
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [currentLyricIndex, setCurrentLyricIndex] = useState(-1);
  const [currentSongUrl, setCurrentSongUrl] = useState('');
  const [playRecords, setPlayRecords] = useState<PlayRecord[]>([]); // 播放记录（只存平台和ID）
  const [playlist, setPlaylist] = useState<Song[]>([]); // 完整歌曲信息（用于显示）
  const [showPlaylist, setShowPlaylist] = useState(false);
  const [playlistIndex, setPlaylistIndex] = useState(-1); // 当前在播放列表中的索引
  // 播放列表拖拽排序：仅握把可触发，触屏加短延迟避免与列表滚动打架
  const playlistSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } })
  );
  const [showQualityMenu, setShowQualityMenu] = useState(false); // 音质选择菜单
  const [showAudioEffectsMenu, setShowAudioEffectsMenu] = useState(false);
  const [equalizerEnabled, setEqualizerEnabled] = useState(false);
  const [eqGains, setEqGains] = useState<number[]>(DEFAULT_EQ_GAINS);
  const [loudnessEnabled, setLoudnessEnabled] = useState(false);
  const [reverbEnabled, setReverbEnabled] = useState(false);
  const [reverbMix, setReverbMix] = useState(12);
  const [reverbPreset, setReverbPreset] = useState<keyof typeof REVERB_PRESETS>('none');
  const [reverbMainGain, setReverbMainGain] = useState(100);
  const [eqPreset, setEqPreset] = useState('Flat');
  const [pitchRate, setPitchRate] = useState(1);
  const [surroundEnabled, setSurroundEnabled] = useState(false);
  const [surroundSpeed, setSurroundSpeed] = useState(25);
  const [surroundDistance, setSurroundDistance] = useState(5);
  const [showSleepTimerMenu, setShowSleepTimerMenu] = useState(false); // 睡眠定时菜单
  const [sleepTimerEndAt, setSleepTimerEndAt] = useState<number | null>(null); // 睡眠定时结束时间
  const [sleepTimerRemaining, setSleepTimerRemaining] = useState(0); // 睡眠定时剩余秒数
  const [customSleepHours, setCustomSleepHours] = useState(0); // 自定义睡眠定时小时
  const [customSleepMinutes, setCustomSleepMinutes] = useState(30); // 自定义睡眠定时分钟
  const [showVolumeSlider, setShowVolumeSlider] = useState(false); // 音量滑块显示状态
  const [volumePopoverPos, setVolumePopoverPos] = useState<{ left: number; bottom: number } | null>(null);
  const volumeButtonRef = useRef<HTMLButtonElement>(null);
  const volumeHoverCloseTimerRef = useRef<number | null>(null);
  const [pendingSongToPlay, setPendingSongToPlay] = useState<{ platform: string; id: string } | null>(null); // 待播放的歌曲信息
  const [resolvingCount, setResolvingCount] = useState(0); // 当前解析中的歌曲数量
  const [showAddToPlaylistModal, setShowAddToPlaylistModal] = useState(false); // 添加到歌单弹窗
  const [songToAddToPlaylist, setSongToAddToPlaylist] = useState<Song | null>(null); // 要添加到歌单的歌曲

  useEffect(() => {
    if (typeof window !== 'undefined' && !(window as any).RUNTIME_CONFIG?.MUSIC_ENABLED) {
      router.replace('/');
    }
  }, [router]);

  // Toast 和 Confirm Modal 状态
  const [toast, setToast] = useState<ToastProps | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmText?: string;
    onConfirm: () => void;
    onCancel: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmText: undefined,
    onConfirm: () => { /* No active confirmation. */ },
    onCancel: () => { /* No active confirmation. */ },
  });

  const lastLyricSongRef = useRef<Song | null>(null);
  if (currentSong) lastLyricSongRef.current = currentSong;
  const activeLyricSong = currentSong ?? lastLyricSongRef.current;

  const lastConfirmModalRef = useRef(confirmModal);
  if (confirmModal.isOpen) lastConfirmModalRef.current = confirmModal;
  const activeConfirmModal = confirmModal.isOpen ? confirmModal : lastConfirmModalRef.current;

  // PiP 相关状态
  const [showPiPLyrics, setShowPiPLyrics] = useState(false);
  const [pipOpacity, setPipOpacity] = useState(0.9);
  const [pipMinimized, setPipMinimized] = useState(false);
  const [showSpectrum, setShowSpectrum] = useState(() => {
    if (typeof window === 'undefined') return true;
    return localStorage.getItem('musicShowSpectrum') !== '0';
  });
  const spectrumBarsRef = useRef<number[]>(
    Array.from({ length: SPECTRUM_BIN_COUNT }, () => SPECTRUM_IDLE_LEVEL)
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = JSON.parse(localStorage.getItem('musicEqGains') || 'null');
      if (Array.isArray(saved) && saved.length === EQ_BANDS.length) setEqGains(saved.map(value => Math.max(-12, Math.min(12, Number(value) || 0))));
      setEqualizerEnabled(localStorage.getItem('musicEqEnabled') === '1');
      setLoudnessEnabled(localStorage.getItem('musicLoudnessEnabled') === '1');
      setReverbEnabled(localStorage.getItem('musicReverbEnabled') === '1');
      setReverbPreset((localStorage.getItem('musicReverbPreset') as keyof typeof REVERB_PRESETS) || 'none');
      setReverbMainGain(Math.max(0, Math.min(150, Number(localStorage.getItem('musicReverbMainGain')) || 100)));
      setReverbMix(Math.max(0, Math.min(40, Number(localStorage.getItem('musicReverbMix')) || 12)));
      setEqPreset(localStorage.getItem('musicEqPreset') || 'Flat');
      setPitchRate(Math.max(0.5, Math.min(1.5, Number(localStorage.getItem('musicPitchRate')) || 1)));
      setSurroundEnabled(localStorage.getItem('musicSurroundEnabled') === '1');
      setSurroundSpeed(Math.max(5, Math.min(60, Number(localStorage.getItem('musicSurroundSpeed')) || 25)));
      setSurroundDistance(Math.max(1, Math.min(10, Number(localStorage.getItem('musicSurroundDistance')) || 5)));
    } catch { /* Keep default audio settings if local data is invalid. */ }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem('musicEqGains', JSON.stringify(eqGains));
    localStorage.setItem('musicEqEnabled', equalizerEnabled ? '1' : '0');
    localStorage.setItem('musicLoudnessEnabled', loudnessEnabled ? '1' : '0');
    localStorage.setItem('musicReverbEnabled', reverbEnabled ? '1' : '0');
    localStorage.setItem('musicReverbMix', String(reverbMix));
    localStorage.setItem('musicReverbPreset', reverbPreset);
    localStorage.setItem('musicReverbMainGain', String(reverbMainGain));
    localStorage.setItem('musicEqPreset', eqPreset);
    localStorage.setItem('musicPitchRate', String(pitchRate));
    localStorage.setItem('musicSurroundEnabled', surroundEnabled ? '1' : '0');
    localStorage.setItem('musicSurroundSpeed', String(surroundSpeed));
    localStorage.setItem('musicSurroundDistance', String(surroundDistance));
  }, [eqGains, equalizerEnabled, loudnessEnabled, reverbEnabled, reverbMix, reverbPreset, reverbMainGain, eqPreset, pitchRate, surroundEnabled, surroundSpeed, surroundDistance]);

  const audioRef = useRef<HTMLAudioElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(0);
  const lyricsContainerRef = useRef<HTMLDivElement>(null);
  const sleepHoursPickerRef = useRef<HTMLDivElement>(null);
  const sleepMinutesPickerRef = useRef<HTMLDivElement>(null);
  const lastSaveTimeRef = useRef<number>(0);
  const restoredTimeRef = useRef<number>(0);
  const songStartTimeRef = useRef<number>(0); // 歌曲开始播放的时间戳
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const spectrumDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const eqFiltersRef = useRef<BiquadFilterNode[]>([]);
  const loudnessGainRef = useRef<GainNode | null>(null);
  const compressorRef = useRef<DynamicsCompressorNode | null>(null);
  const convolverRef = useRef<ConvolverNode | null>(null);
  const dryGainRef = useRef<GainNode | null>(null);
  const wetGainRef = useRef<GainNode | null>(null);
  const pannerRef = useRef<PannerNode | null>(null);
  const pannerTimerRef = useRef<number | null>(null);
  const spectrumFrameRef = useRef<number | null>(null);
  const currentTimeRef = useRef(0);
  const volumeRef = useRef(volume);
  const spectrumSeedRef = useRef(Math.random() * Math.PI * 2);
  const qualitySwitchRequestRef = useRef(0);
  const currentSongRef = useRef<Song | null>(null);
  const currentSourceRef = useRef(currentSource);
  const plannedNextSongRef = useRef<Song | null>(null);
  const plannedNextSongKeyRef = useRef('');

  const isMusicRoomOwner = Boolean(
    watchRoom?.isOwner &&
    watchRoom.currentRoom?.roomType === 'music'
  );

  const toMusicQueueItem = (song: Song): MusicQueueItem => ({
    id: song.id,
    name: song.name,
    artist: song.artist,
    album: song.album,
    pic: song.pic,
    platform: song.platform || currentSourceRef.current,
    songmid: song.songmid,
    duration: song.duration,
    durationText: song.durationText,
  });

  const buildMusicRoomState = (
    song: Song,
    options: {
      currentTime?: number;
      isPlaying?: boolean;
      nextSong?: Song | null;
    } = {}
  ): MusicSyncState => {
    const songPlatform = song.platform || currentSourceRef.current;
    const currentSong = { ...song, platform: songPlatform };
    const playlistSnapshot = playlist
      .map((item) => ({ ...item, platform: item.platform || songPlatform }))
      .filter((item) => item.id);
    const currentKey = getMusicQueueItemKey(currentSong, songPlatform);
    const playlistKey = playlistSnapshot.map((item) => getMusicQueueItemKey(item)).join('|');
    const cacheKey = `${currentKey}|${playMode}|${playlistKey}`;

    const resolveNextSong = (): Song | null => {
      if (typeof options.nextSong !== 'undefined') return options.nextSong || null;
      if (plannedNextSongKeyRef.current === cacheKey) {
        return plannedNextSongRef.current;
      }

      let currentIndex = playlistSnapshot.findIndex((item) => getMusicQueueItemKey(item) === currentKey);
      if (currentIndex < 0) {
        playlistSnapshot.push(currentSong);
        currentIndex = playlistSnapshot.length - 1;
      }

      let nextSong: Song | null = null;
      if (playMode === 'single') {
        nextSong = playlistSnapshot[currentIndex] || null;
      } else if (playMode === 'random') {
        if (playlistSnapshot.length === 1) {
          nextSong = playlistSnapshot[0] || null;
        } else {
          const candidates = playlistSnapshot.filter((_, index) => index !== currentIndex);
          nextSong = candidates[Math.floor(Math.random() * candidates.length)] || null;
        }
      } else {
        const nextIndex = currentIndex < playlistSnapshot.length - 1 ? currentIndex + 1 : 0;
        nextSong = playlistSnapshot[nextIndex] || null;
      }

      plannedNextSongKeyRef.current = cacheKey;
      plannedNextSongRef.current = nextSong;
      return nextSong;
    };

    const nextSong = resolveNextSong();
    return {
      type: 'music',
      song: toMusicQueueItem(currentSong),
      nextSong: nextSong ? toMusicQueueItem(nextSong) : null,
      currentTime: options.currentTime ?? audioRef.current?.currentTime ?? currentTimeRef.current ?? 0,
      isPlaying: options.isPlaying ?? isPlaying,
      quality,
      playMode,
      updatedAt: Date.now(),
    };
  };

  const emitMusicChange = (state: MusicSyncState | null) => {
    if (!isMusicRoomOwner || !watchRoom || !state) return;
    watchRoom.changeMusic(state);
  };

  const buildStreamUrl = (song: Song, source: MusicSource, songQuality: MusicQuality) => {
    const params = new URLSearchParams({
      songId: song.id,
      source,
      quality: songQuality,
      songmid: song.songmid || song.id.split('_').slice(1).join('_'),
      name: song.name,
      artist: song.artist,
    });

    if (song.durationText) params.set('durationText', song.durationText);

    return `/api/music/v2/stream?${params.toString()}`;
  };

  const getMusicProxyEnabled = () => {
    if (typeof window === 'undefined') return true;
    return (window as any).RUNTIME_CONFIG?.MUSIC_PROXY_ENABLED !== false;
  };

  const fetchPlayData = async (
    song: Song,
    source: MusicSource,
    songQuality: MusicQuality,
    includeUrl = false
  ) => {
    const response = await fetch('/api/music/v2/play', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        includeUrl,
        song: {
          songId: song.id,
          source,
          songmid: song.songmid,
          name: song.name,
          artist: song.artist,
          album: song.album,
          cover: song.pic,
          durationSec: song.duration,
          durationText: song.durationText,
        },
        quality: songQuality,
      }),
    });

    return readJsonResponse<any>(response, '获取播放信息');
  };

  const beginResolving = () => {
    setResolvingCount((prev) => prev + 1);
  };

  const endResolving = () => {
    setResolvingCount((prev) => Math.max(0, prev - 1));
  };

  const saveHistoryRecord = async (
    record: PlayRecord,
    song: Song,
    playTime: number,
    totalDuration: number,
    lastPlayedAt = Date.now(),
    recordQuality: MusicQuality = quality
  ) => {
    await fetch('/api/music/v2/history', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        song: {
          songId: record.id,
          source: record.platform,
          songmid: song.songmid,
          name: song.name,
          artist: song.artist,
          album: song.album,
          cover: song.pic,
          durationSec: totalDuration || song.duration || 0,
          durationText: song.durationText,
        },
        playProgressSec: playTime,
        lastPlayedAt,
        lastQuality: recordQuality,
        createdAt: record.timestamp,
      }),
    });
  };

  const saveHistoryRecordSafely = (
    record: PlayRecord,
    song: Song,
    playTime = 0,
    totalDuration = 0,
    lastPlayedAt?: number,
    recordQuality?: MusicQuality
  ) => {
    saveHistoryRecord(record, song, playTime, totalDuration, lastPlayedAt, recordQuality).catch(err => {
      reportAppError(err, '保存播放记录到数据库');
    });
  };

  // 保存播放状态到 localStorage
  const savePlayState = () => {
    if (!currentSong) return;

    const playState = {
      currentSong,
      currentSongIndex,
      currentSource,
      quality,
      playMode,
      volume,
      currentTime: audioRef.current?.currentTime || 0,
      currentSongUrl,
      lyrics,
      playRecords, // 只保存播放记录（平台+ID+播放信息）
      playlist, // 保存完整歌曲信息（用于显示）
      playlistIndex,
    };

    localStorage.setItem('musicPlayState', JSON.stringify(playState));
  };

  // 清空当前播放状态，并在需要时停止正在播放的音频
  const clearCurrentPlaybackState = () => {
    const audio = audioRef.current;

    if (audio) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }

    setIsPlaying(false);
    setCurrentSong(null);
    setCurrentSongIndex(-1);
    setCurrentSongUrl('');
    setCurrentTime(0);
    setDuration(0);
    setLyrics([]);
    setCurrentLyricIndex(-1);
    setShowPlayer(false);
    setShowLyrics(false);
    setShowPiPLyrics(false);
    setPendingSongToPlay(null);
    restoredTimeRef.current = 0;
    lastSaveTimeRef.current = 0;
    currentTimeRef.current = 0;

    localStorage.removeItem('musicPlayState');
  };

  // 从 localStorage 恢复播放状态（已废弃，现在统一使用数据库）
  const restorePlayState = async () => {
    // 此函数已不再使用，所有状态恢复都在 initializePlayState 中完成
  };

  useEffect(() => {
    setMusicProxyEnabled(getMusicProxyEnabled());
  }, []);

  // 页面加载时恢复播放状态和数据库记录
  useEffect(() => {
    const initializePlayState = async () => {
      try {
        const response = await fetch('/api/music/v2/history');
        const history = await response.json();
        const dbRecords = (history.data?.records || []) as DbRecord[];

        const queueRecords = dbRecords;

        const sortedRecords: PlayRecord[] = queueRecords.map((record) => ({
          platform: record.source,
          id: record.songId,
          playTime: record.playProgressSec,
          duration: record.durationSec || 0,
          timestamp: record.createdAt || record.lastPlayedAt || 0,
        }));

        const sortedSongs: Song[] = queueRecords.map((record) => ({
          id: record.songId,
          name: record.name,
          artist: record.artist,
          album: record.album,
          pic: record.cover,
          platform: record.source,
          duration: record.durationSec,
          durationText: record.durationText,
          songmid: record.songmid,
        }));

        // 2. 更新播放列表
        if (sortedRecords.length > 0) {
          setPlayRecords(sortedRecords);
          setPlaylist(sortedSongs);
        }

        // 3. 获取 localStorage 配置（只获取配置，不获取歌曲信息）
        const savedPlayState = localStorage.getItem('musicPlayState');
        const playState = savedPlayState ? JSON.parse(savedPlayState) : {};

        // 恢复配置状态（不包括歌曲）
        setCurrentSource(normalizeSource(playState.currentSource));
        setQuality(playState.quality || 'flac24bit');
        setPlayMode(playState.playMode || 'loop');
        setVolume(playState.volume || 100);

        // 4. 使用数据库的最新记录（歌曲和进度都从数据库获取）
        if (sortedRecords.length > 0) {
          const proxyEnabled = getMusicProxyEnabled();
          setMusicProxyEnabled(proxyEnabled);
          const latestIndex = queueRecords.reduce((bestIndex, record, index) => {
            if (bestIndex < 0) return index;
            return (record.lastPlayedAt || 0) > (queueRecords[bestIndex].lastPlayedAt || 0) ? index : bestIndex;
          }, -1);
          const activeIndex = latestIndex >= 0 ? latestIndex : 0;
          const latestDbRecord = sortedRecords[activeIndex];
          const latestDbSong = sortedSongs[activeIndex];

          // 使用数据库的歌曲信息
          setCurrentSong(latestDbSong);
          setPlaylistIndex(activeIndex);
          setShowPlayer(true);

          // 从数据库恢复播放进度
          const dbPlayTime = latestDbRecord.playTime || 0;
          songStartTimeRef.current = Date.now();

          const platform = latestDbSong.platform || 'kw';
          const selectedQuality = playState.quality || 'flac24bit';

          const restoreTime = () => {
            if (audioRef.current && dbPlayTime > 0) {
              audioRef.current.currentTime = dbPlayTime;
            }
          };

          if (proxyEnabled) {
            const streamUrl = buildStreamUrl(latestDbSong, platform, selectedQuality);
            setCurrentSongUrl(streamUrl);

            if (audioRef.current) {
              setIsBuffering(true);
              audioRef.current.src = streamUrl;
              audioRef.current.addEventListener('loadedmetadata', restoreTime, { once: true });
              audioRef.current.load();
            }

            fetchPlayData(latestDbSong, platform, selectedQuality, false)
              .then((data) => {
                if (data.success && data.data?.lyric?.lyric) {
                  const parsedLyrics = parseLyric(data.data.lyric.lyric, data.data.lyric.tlyric);
                  setLyrics(parsedLyrics);
                }
              })
              .catch((error) => {
                reportAppError(error, '加载歌词');
              });
          } else {
            const data = await fetchPlayData(latestDbSong, platform, selectedQuality, true);
            if (data.success && data.data?.play?.directUrl && audioRef.current) {
              setCurrentSongUrl(data.data.play.directUrl);
              setIsBuffering(true);
              audioRef.current.src = data.data.play.directUrl;
              audioRef.current.addEventListener('loadedmetadata', restoreTime, { once: true });
              audioRef.current.load();

              if (data.data.lyric?.lyric) {
                const parsedLyrics = parseLyric(data.data.lyric.lyric, data.data.lyric.tlyric);
                setLyrics(parsedLyrics);
              }
            }
          }
        }
      } catch (error) {
        reportAppError(error, '加载播放记录');
      }
    };

    initializePlayState();
  }, []);

  // 恢复 PiP 偏好设置
  useEffect(() => {
    const savedOpacity = localStorage.getItem('lyricsPiPOpacity');
    const savedMinimized = localStorage.getItem('lyricsPiPMinimized');
    if (savedOpacity) setPipOpacity(parseFloat(savedOpacity));
    if (savedMinimized) setPipMinimized(savedMinimized === 'true');
  }, []);

  // 监听来自 PiP 窗口的消息
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window) return;
      const data = event.data;
      if (!data || typeof data !== 'object') return;
      switch (data.type) {
        case 'PIP_OPACITY_CHANGE':
          if (typeof data.opacity !== 'number' || !Number.isFinite(data.opacity) || data.opacity < 0 || data.opacity > 1) return;
          setPipOpacity(data.opacity);
          localStorage.setItem('lyricsPiPOpacity', String(data.opacity));
          break;
        case 'PIP_MINIMIZED_CHANGE':
          if (typeof data.minimized !== 'boolean') return;
          setPipMinimized(data.minimized);
          localStorage.setItem('lyricsPiPMinimized', String(data.minimized));
          break;
        case 'PIP_CLOSE':
          setShowPiPLyrics(false);
          break;
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // 监听播放状态变化，自动保存
  useEffect(() => {
    if (currentSong) {
      savePlayState();
    }
  }, [currentSong, currentSongIndex, currentSource, quality, playMode, volume, currentSongUrl, lyrics, playRecords, playlistIndex]);

  useEffect(() => {
    currentSongRef.current = currentSong;
  }, [currentSong]);

  useEffect(() => {
    currentSourceRef.current = currentSource;
  }, [currentSource]);

  useEffect(() => {
    if (!isMusicRoomOwner || !watchRoom || !currentSong) return;

    watchRoom.updateMusicState(buildMusicRoomState(currentSong));
  }, [isMusicRoomOwner, watchRoom, currentSong, playlist, playlistIndex, playMode, quality]);

  useEffect(() => {
    if (!isMusicRoomOwner || !watchRoom || !currentSong || !isPlaying) return;

    const interval = window.setInterval(() => {
      watchRoom.updateMusicState(buildMusicRoomState(currentSong, {
        currentTime: audioRef.current?.currentTime || currentTimeRef.current || 0,
        isPlaying: true,
      }));
    }, 5000);

    return () => window.clearInterval(interval);
  }, [isMusicRoomOwner, watchRoom, currentSong, isPlaying, playlist, playlistIndex, playMode, quality]);

  // 监听 playRecords 变化，更新 playlistIndex
  useEffect(() => {
    if (pendingSongToPlay) {
      const index = playRecords.findIndex(
        r => r.platform === pendingSongToPlay.platform && r.id === pendingSongToPlay.id
      );
      setPlaylistIndex(index);
      setPendingSongToPlay(null);
    }
  }, [playRecords, pendingSongToPlay]);

  // 同步音量状态到 audio 元素
  useEffect(() => {
    volumeRef.current = volume;
    if (audioRef.current) {
      audioRef.current.volume = volume / 100;
    }
  }, [volume]);

  const handlePlayAllCurrentSongsWith = async (targetSongs: Song[], title: string) => {
    try {
      if (targetSongs.length === 0) {
        setToast({ message: '当前列表为空', type: 'error', onClose: () => setToast(null) });
        return;
      }

      await fetch('/api/music/v2/history', { method: 'DELETE' });
      const baseTime = Date.now();
      const recordsToAdd = targetSongs.map((song, i) => ({
        song: {
          songId: song.id,
          source: song.platform,
          songmid: song.songmid,
          name: song.name,
          artist: song.artist,
          album: song.album,
          cover: song.pic,
          durationSec: song.duration || 0,
          durationText: song.durationText,
        },
        playProgressSec: 0,
        lastPlayedAt: baseTime + i,
        playCount: 1,
        lastQuality: quality,
        createdAt: baseTime + i,
      }));
      await fetch('/api/music/v2/history', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ records: recordsToAdd }),
      });
      const newRecords: PlayRecord[] = targetSongs.map((song, i) => ({
        platform: song.platform,
        id: song.id,
        playTime: 0,
        duration: song.duration || 0,
        timestamp: baseTime + i,
      }));
      setPlayRecords(newRecords);
      setPlaylist(targetSongs);
      setPlaylistIndex(0);
      await playSong(targetSongs[0], 0);
      setToast({ message: `已开始播放 ${title}`, type: 'success', onClose: () => setToast(null) });
    } catch (error) {
      reportAppError(error, '播放全部');
      setToast({ message: '播放全部失败', type: 'error', onClose: () => setToast(null) });
    }
  };

  const addSongToQueue = async (song: Song) => {
    if (!currentSong && playlist.length === 0 && playRecords.length === 0) {
      await playSong(song, -1);
      return;
    }
    const platform = song.platform || currentSource;
    const exists = playlist.some((item) => item.id === song.id && item.platform === platform);
    if (exists) {
      setToast({ message: '歌曲已在播放列表中', type: 'info', onClose: () => setToast(null) });
      return;
    }
    const record: PlayRecord = { platform, id: song.id, playTime: 0, duration: song.duration || 0, timestamp: Date.now() };
    setPlayRecords((prev) => [...prev, record]);
    setPlaylist((prev) => [...prev, { ...song, platform }]);
    saveHistoryRecordSafely(record, { ...song, platform }, 0, song.duration || 0);
    setToast({ message: '已添加到稍后播放', type: 'success', onClose: () => setToast(null) });
  };

  // 播放歌曲
  const playSong = async (song: Song, index: number) => {
    beginResolving();
    try {
      // 使用歌曲自己的平台信息，如果没有则使用当前选择的平台
          const platform = song.platform || currentSource;
          const proxyEnabled = getMusicProxyEnabled();
          setMusicProxyEnabled(proxyEnabled);
          const syncSong = { ...song, platform };

      // 记录歌曲开始播放的时间
      songStartTimeRef.current = Date.now();

      // 先设置当前歌曲和显示播放器
      setCurrentSong(song);
      setCurrentSongIndex(index);
      setShowPlayer(true);
      setLyrics([]); // 清空旧歌词

      // 添加到播放记录和播放列表。timestamp 表示入队时间，不能在再次播放时刷新，
      // 否则会破坏按 createdAt/timestamp 维护的播放队列顺序。
      const existingRecord = playRecords.find(r => r.platform === platform && r.id === song.id);
      const record: PlayRecord = existingRecord || {
        platform: platform,
        id: song.id,
        playTime: 0, // 初始播放时间
        duration: song.duration || 0, // 将在音频加载后更新
        timestamp: Date.now(),
      };

      // 设置待播放歌曲信息，用于在 playRecords 更新后找到索引
      setPendingSongToPlay({ platform, id: song.id });

      setPlayRecords(prev => {
        const existingIndex = prev.findIndex(r => r.platform === record.platform && r.id === record.id);
        if (existingIndex >= 0) {
          // 记录已存在：保持原位置和原 timestamp，只补齐可能变化的时长信息。
          const updated = [...prev];
          updated[existingIndex] = {
            ...updated[existingIndex],
            duration: updated[existingIndex].duration || song.duration || 0,
          };
          return updated;
        } else {
          // 新记录，添加到列表末尾
          return [...prev, record];
        }
      });

      setPlaylist(prev => {
        const existingIndex = prev.findIndex(s => s.id === song.id && s.platform === platform);
        if (existingIndex >= 0) {
          return prev;
        } else {
          return [...prev, { ...song, platform }];
        }
      });

      saveHistoryRecordSafely(record, { ...song, platform }, 0, song.duration || 0);
      emitMusicChange(buildMusicRoomState(syncSong, {
        currentTime: 0,
        isPlaying: true,
      }));

      if (proxyEnabled) {
        const streamUrl = buildStreamUrl(song, platform, quality);
        setCurrentSongUrl(streamUrl);

        if (audioRef.current) {
          setIsBuffering(true);
          audioRef.current.src = streamUrl;
          audioRef.current.load();
          audioRef.current.play().catch(err => {
            reportAppError(err, '播放音乐');
          setIsPlaying(false);
          setToast({ message: formatAppError(err, '播放音乐'), type: 'error', onClose: () => setToast(null) });
            setIsBuffering(false);
          });
          setIsPlaying(true);
        }

        fetchPlayData(song, platform, quality, false)
          .then((data) => {
            if (data.success) {
              if (data.data.song?.cover) {
                setCurrentSong({
                  ...song,
                  pic: data.data.song.cover,
                  platform,
                });
              }

              if (data.data.lyric?.lyric) {
                const parsedLyrics = parseLyric(data.data.lyric.lyric, data.data.lyric.tlyric);
                setLyrics(parsedLyrics);
              }
            } else {
              reportAppError(data, '播放信息获取');
            }
          })
          .catch((error) => {
            reportAppError(error, '加载歌词');
          });
      } else {
        const data = await fetchPlayData(song, platform, quality, true);
        if (data.success && data.data?.play?.directUrl) {
          if (data.data.song?.cover) {
            setCurrentSong({
              ...song,
              pic: data.data.song.cover,
              platform,
            });
          }

          if (data.data.lyric?.lyric) {
            const parsedLyrics = parseLyric(data.data.lyric.lyric, data.data.lyric.tlyric);
            setLyrics(parsedLyrics);
          }

          setCurrentSongUrl(data.data.play.directUrl);

          if (audioRef.current) {
            setIsBuffering(true);
            audioRef.current.src = data.data.play.directUrl;
            audioRef.current.load();
            audioRef.current.play().catch(err => {
              reportAppError(err, '播放音乐');
          setIsPlaying(false);
          setToast({ message: formatAppError(err, '播放音乐'), type: 'error', onClose: () => setToast(null) });
              setIsBuffering(false);
            });
            setIsPlaying(true);
          }
        } else {
          reportAppError(data, '播放信息获取');
        }
      }
    } catch (error) {
      reportAppError(error, '播放音乐');
      setToast({ message: formatAppError(error, '播放音乐'), type: 'error', onClose: () => setToast(null) });
      setIsBuffering(false);
    } finally {
      endResolving();
    }
  };

  // 解析歌词文本
  const parseLyric = (lyricText: string, tlyricText?: string): LyricLine[] => {
    if (!lyricText && !tlyricText) return [];

    // 匹配 [mm:ss.xx] 或 [mm:ss] 格式
    const timeRegex = /\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\]/g;
    const parseLyricText = (text: string) => {
      const parsed = new Map<number, string>();
      const lines = text.split('\n');

      lines.forEach(line => {
        const matches = Array.from(line.matchAll(timeRegex));
        if (matches.length > 0) {
          const content = line.replace(timeRegex, '').trim();
          if (content) {
            matches.forEach(match => {
              const minutes = parseInt(match[1]);
              const seconds = parseInt(match[2]);
              const milliseconds = match[3] ? parseInt(match[3].padEnd(3, '0')) : 0;
              const time = minutes * 60 + seconds + milliseconds / 1000;
              parsed.set(time, content);
            });
          }
        }
      });

      return parsed;
    };

    const mainMap = parseLyricText(lyricText || '');
    const transMap = parseLyricText(tlyricText || '');
    const times = Array.from(new Set([
      ...Array.from(mainMap.keys()),
      ...Array.from(transMap.keys()),
    ])).sort((a, b) => a - b);

    return times
      .map(time => ({
        time,
        text: mainMap.get(time) || '',
        translation: transMap.get(time) || undefined,
      }))
      .filter(line => line.text || line.translation);
  };

  // 切换播放/暂停
  const togglePlay = () => {
    if (audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
        if (isMusicRoomOwner) {
          if (currentSong) {
            watchRoom?.pauseMusic(buildMusicRoomState(currentSong, {
              currentTime: audioRef.current.currentTime || currentTimeRef.current || 0,
              isPlaying: false,
            }));
          }
        }
        // 暂停时保存状态到 localStorage 和数据库
        savePlayState();

        // 前5秒不保存（避免加载时的跳转触发保存）
        if (Date.now() - songStartTimeRef.current < 5000) {
          return;
        }

        // 保存到数据库
        if (currentSong && playlistIndex >= 0 && playRecords[playlistIndex]) {
          const record = playRecords[playlistIndex];
          saveHistoryRecord(record, currentSong, audioRef.current.currentTime, audioRef.current.duration || 0).catch(err => {
            reportAppError(err, '暂停时保存播放记录');
          });
        }
      } else {
        setIsBuffering(true);
        audioRef.current.play().catch(err => {
          reportAppError(err, '播放音乐');
          setIsPlaying(false);
          setToast({ message: formatAppError(err, '播放音乐'), type: 'error', onClose: () => setToast(null) });
          setIsBuffering(false);
        });
        setIsPlaying(true);
        if (isMusicRoomOwner) {
          if (currentSong) {
            watchRoom?.playMusic(buildMusicRoomState(currentSong, {
              currentTime: audioRef.current.currentTime || currentTimeRef.current || 0,
              isPlaying: true,
            }));
          }
        }
      }
    }
  };

  // 上一曲
  const playPrev = () => {
    if (playlist.length > 0) {
      const prevIndex = playlistIndex > 0 ? playlistIndex - 1 : playlist.length - 1;
      setPlaylistIndex(prevIndex);
      playSong(playlist[prevIndex], -1);
    }
  };

  // 下一曲
  const playNext = () => {
    if (playlist.length > 0) {
      const nextIndex = playlistIndex < playlist.length - 1 ? playlistIndex + 1 : 0;
      setPlaylistIndex(nextIndex);
      playSong(playlist[nextIndex], -1);
    }
  };

  // 切换音质
  const handleQualityChange = async (nextQuality: MusicQuality) => {
    setShowQualityMenu(false);

    if (nextQuality === quality) return;

    const targetSong = currentSong;
    const audio = audioRef.current;
    const targetPlatform = targetSong?.platform || currentSource;

    currentSongRef.current = targetSong;
    currentSourceRef.current = currentSource;

    setQuality(nextQuality);

    // 没有正在播放的歌曲时，仅保存偏好；下次播放会使用新音质。
    if (!targetSong || !audio) return;

    const requestId = ++qualitySwitchRequestRef.current;
    const targetSongKey = `${targetPlatform}:${targetSong.id}`;
    const resumeTime = Number.isFinite(audio.currentTime) ? audio.currentTime : currentTimeRef.current;
    const shouldResume = isPlaying || (!audio.paused && !audio.ended);

    const isStillTargetSong = () => {
      const activeSong = currentSongRef.current;
      if (!activeSong) return false;

      const activePlatform = activeSong.platform || currentSourceRef.current;
      return (
        requestId === qualitySwitchRequestRef.current &&
        `${activePlatform}:${activeSong.id}` === targetSongKey
      );
    };

    beginResolving();
    try {
      const proxyEnabled = getMusicProxyEnabled();
      setMusicProxyEnabled(proxyEnabled);

      let nextSongUrl = '';

      if (proxyEnabled) {
        nextSongUrl = buildStreamUrl(targetSong, targetPlatform, nextQuality);
      } else {
        const data = await fetchPlayData(targetSong, targetPlatform, nextQuality, true);
        if (!isStillTargetSong()) return;

        if (!data.success || !data.data?.play?.directUrl) {
          throw new Error(data.error?.message || '获取播放地址失败');
        }

        nextSongUrl = data.data.play.directUrl;

        if (data.data.song?.cover) {
          setCurrentSong({
            ...targetSong,
            pic: data.data.song.cover,
            platform: targetPlatform,
          });
        }

        if (data.data.lyric?.lyric) {
          const parsedLyrics = parseLyric(data.data.lyric.lyric, data.data.lyric.tlyric);
          setLyrics(parsedLyrics);
        }
      }

      if (!isStillTargetSong()) return;

      const activeRecord =
        playRecords[playlistIndex]?.platform === targetPlatform && playRecords[playlistIndex]?.id === targetSong.id
          ? playRecords[playlistIndex]
          : playRecords.find((record) => record.platform === targetPlatform && record.id === targetSong.id);
      const totalDuration =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : duration || targetSong.duration || 0;

      if (activeRecord) {
        saveHistoryRecordSafely(
          activeRecord,
          { ...targetSong, platform: targetPlatform },
          resumeTime,
          totalDuration,
          Date.now(),
          nextQuality
        );
      }

      setCurrentSongUrl(nextSongUrl);
      setCurrentTime(resumeTime);
      songStartTimeRef.current = Date.now();
      restoredTimeRef.current = resumeTime;

      const resumeAfterMetadata = () => {
        if (!isStillTargetSong()) return;

        if (resumeTime > 0) {
          try {
            const maxSeekTime =
              Number.isFinite(audio.duration) && audio.duration > 0
                ? Math.max(0, audio.duration - 0.25)
                : resumeTime;
            const seekTime = Math.min(resumeTime, maxSeekTime);

            if (Math.abs(audio.currentTime - seekTime) > 1) {
              audio.currentTime = seekTime;
            }
          } catch (error) {
            reportAppError(error, '切换音质后恢复播放进度');
          }
        }

        setCurrentTime(audio.currentTime || resumeTime);

        if (shouldResume) {
          audio.play()
            .then(() => setIsPlaying(true))
            .catch((error) => {
              reportAppError(error, '切换音质后播放');
              setIsPlaying(false);
              setIsBuffering(false);
            });
        } else {
          setIsPlaying(false);
        }
      };

      audio.pause();
      setIsBuffering(true);
      audio.src = nextSongUrl;
      audio.addEventListener('loadedmetadata', resumeAfterMetadata, { once: true });
      audio.load();
      setIsPlaying(shouldResume);
    } catch (error) {
      reportAppError(error, '切换音质');
      setIsBuffering(false);
      setToast({
        message: formatAppError(error, '切换音质'),
        type: 'error',
        onClose: () => setToast(null),
      });
    } finally {
      endResolving();
    }
  };

  const cycleQuality = () => {
    const qualities: MusicQuality[] = ['flac24bit', 'flac', '320k', '128k'];
    const currentIndex = qualities.indexOf(quality);
    const nextIndex = (currentIndex + 1) % qualities.length;
    void handleQualityChange(qualities[nextIndex]);
  };

  // 拖拽调整播放顺序。playlist / playRecords 是下标严格对齐的并行数组，必须同步移动；
  // playlistIndex 是裸下标，重排后要按当前播放歌曲的标识重新定位。
  const handlePlaylistDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;

    const oldIndex = playlist.findIndex((song) => song.id === active.id);
    const newIndex = playlist.findIndex((song) => song.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const prevPlaylist = playlist;
    const prevRecords = playRecords;
    const prevIndex = playlistIndex;

    const nextPlaylist = arrayMove(playlist, oldIndex, newIndex);
    const nextRecords = arrayMove(playRecords, oldIndex, newIndex);
    const activeSongId = playlist[playlistIndex]?.id;

    setPlaylist(nextPlaylist);
    setPlayRecords(nextRecords);
    if (activeSongId) {
      setPlaylistIndex(nextPlaylist.findIndex((song) => song.id === activeSongId));
    }

    try {
      // 只上报被移动歌曲的新邻居，服务端取中值即可，无需重写整个队列
      const response = await fetch('/api/music/v2/history', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          songId: String(active.id),
          prevSongId: nextPlaylist[newIndex - 1]?.id,
          nextSongId: nextPlaylist[newIndex + 1]?.id,
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      reportAppError(error, '保存播放顺序');
      setPlaylist(prevPlaylist);
      setPlayRecords(prevRecords);
      setPlaylistIndex(prevIndex);
      setToast({ message: '保存播放顺序失败', type: 'error', onClose: () => setToast(null) });
    }
  };

  const handleRemovePlaylistItem = async (index: number) => {
    const song = playlist[index];
    if (!song) return;

    try {
      await fetch(`/api/music/v2/history?songId=${encodeURIComponent(song.id)}`, { method: 'DELETE' });

      setPlaylist(playlist.filter((_, i) => i !== index));
      setPlayRecords(playRecords.filter((_, i) => i !== index));

      // 如果删除的是当前播放的歌曲，调整索引
      if (index === playlistIndex) {
        setPlaylistIndex(-1);
      } else if (index < playlistIndex) {
        setPlaylistIndex(playlistIndex - 1);
      }
    } catch (error) {
      reportAppError(error, '删除播放记录');
    }
  };

  // 清空播放记录
  const handleClearPlayRecords = () => {
    setConfirmModal({
      isOpen: true,
      title: '确认清空',
      message: '确定要清空全部播放记录吗？',
      confirmText: '清空播放记录',
      onConfirm: async () => {
        try {
          await fetch('/api/music/v2/history', { method: 'DELETE' });
          clearCurrentPlaybackState();
          setPlaylist([]);
          setPlayRecords([]);
          setPlaylistIndex(-1);
          setToast({
            message: '播放记录已清空',
            type: 'success',
            onClose: () => setToast(null),
          });
        } catch (error) {
          reportAppError(error, '清空播放记录');
          setToast({
            message: '清空播放记录失败',
            type: 'error',
            onClose: () => setToast(null),
          });
        } finally {
          setConfirmModal({
            isOpen: false,
            title: '',
            message: '',
            onConfirm: () => { /* No active confirmation. */ },
            onCancel: () => { /* No active confirmation. */ },
          });
        }
      },
      onCancel: () => {
        setConfirmModal({
          isOpen: false,
          title: '',
          message: '',
          onConfirm: () => { /* No active confirmation. */ },
          onCancel: () => { /* No active confirmation. */ },
        });
      },
    });
  };

  // 切换播放模式
  const toggleMode = () => {
    const modes: Array<'loop' | 'single' | 'random'> = ['loop', 'single', 'random'];
    const currentIndex = modes.indexOf(playMode);
    const nextIndex = (currentIndex + 1) % modes.length;
    setPlayMode(modes[nextIndex]);
  };

  // 下载歌曲
  const downloadSong = () => {
    if (!currentSongUrl || !currentSong) return;

    // 创建一个临时的 a 标签来触发下载
    const link = document.createElement('a');
    link.href = currentSongUrl;
    link.download = `${currentSong.name} - ${currentSong.artist}.mp3`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // 音频事件监听
  useEffect(() => {
    eqFiltersRef.current.forEach((filter, index) => { filter.gain.value = equalizerEnabled ? (eqGains[index] || 0) : 0; });
    if (compressorRef.current) {
      compressorRef.current.threshold.value = loudnessEnabled ? -24 : 0;
      compressorRef.current.knee.value = loudnessEnabled ? 12 : 0;
      compressorRef.current.ratio.value = loudnessEnabled ? 2 : 1;
    }
    if (loudnessGainRef.current) loudnessGainRef.current.gain.value = loudnessEnabled ? 1.04 : 1;
    if (dryGainRef.current) dryGainRef.current.gain.value = reverbEnabled ? reverbMainGain / 100 : 1;
    if (wetGainRef.current) wetGainRef.current.gain.value = reverbEnabled ? reverbMix / 100 : 0;
    const audio = audioRef.current as (HTMLAudioElement & { preservesPitch?: boolean }) | null;
    if (audio) {
      audio.playbackRate = pitchRate;
      audio.preservesPitch = false;
    }
    if (pannerRef.current && !surroundEnabled) {
      pannerRef.current.positionX.value = 0;
      pannerRef.current.positionY.value = 0;
      pannerRef.current.positionZ.value = 0;
    }
  }, [eqGains, equalizerEnabled, loudnessEnabled, reverbEnabled, reverbMix, reverbMainGain, pitchRate, surroundEnabled]);

  useEffect(() => {
    const convolver = convolverRef.current;
    const context = audioContextRef.current;
    const preset = REVERB_PRESETS[reverbPreset];
    if (!convolver || !context || !preset || !preset.source || !reverbEnabled) {
      if (convolver) convolver.buffer = null;
      return;
    }
    let cancelled = false;
    fetch(`/music/effects/${preset.source}`)
      .then(response => response.arrayBuffer())
      .then(data => context.decodeAudioData(data))
      .then(buffer => {
        if (!cancelled && convolver) convolver.buffer = buffer;
      })
      .catch(error => reportAppError(error, '加载环境混响音效', { level: 'warn' }));
    return () => { cancelled = true; };
  }, [reverbPreset, reverbEnabled]);

  useEffect(() => {
    if (pannerTimerRef.current !== null) window.clearInterval(pannerTimerRef.current);
    if (!surroundEnabled || !pannerRef.current) return;
    let angle = 0;
    const update = () => {
      const panner = pannerRef.current;
      if (!panner) return;
      angle = (angle + 360 / (surroundSpeed * 10)) % 360;
      const radians = angle * Math.PI / 180;
      panner.positionX.value = Math.sin(radians) * surroundDistance;
      panner.positionY.value = 0;
      panner.positionZ.value = Math.cos(radians) * surroundDistance;
    };
    update();
    pannerTimerRef.current = window.setInterval(update, 100);
    return () => {
      if (pannerTimerRef.current !== null) window.clearInterval(pannerTimerRef.current);
      pannerTimerRef.current = null;
    };
  }, [surroundEnabled, surroundSpeed, surroundDistance]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleTimeUpdate = () => {
      setCurrentTime(audio.currentTime);

      // 更新当前歌词索引
      if (lyrics.length > 0) {
        let index = -1;
        for (let i = 0; i < lyrics.length; i++) {
          if (lyrics[i].time <= audio.currentTime) {
            index = i;
          } else {
            break;
          }
        }
        setCurrentLyricIndex(index);
      }

      // 每20秒保存一次播放进度和播放时间
      const now = Date.now();
      if (now - lastSaveTimeRef.current > 20000) {
        lastSaveTimeRef.current = now;

        // 前5秒不保存（避免加载时的跳转触发保存）
        if (Date.now() - songStartTimeRef.current < 5000) {
          return;
        }

        // 更新当前播放记录的播放时间
        if (currentSong && playlistIndex >= 0) {
          setPlayRecords(prev => {
            const updated = [...prev];
            if (updated[playlistIndex]) {
              updated[playlistIndex] = {
                ...updated[playlistIndex],
                playTime: audio.currentTime,
              };

              // 保存到数据库
              const record = updated[playlistIndex];
              saveHistoryRecord(record, currentSong, audio.currentTime, audio.duration || 0).catch(err => {
                reportAppError(err, '保存播放记录到数据库');
              });
            }
            return updated;
          });
        }

        savePlayState();
      }
    };

    const handleLoadedMetadata = () => {
      // 恢复播放进度
      if (restoredTimeRef.current > 0) {
        audio.currentTime = restoredTimeRef.current;
        restoredTimeRef.current = 0; // 清除标记
      }
    };

    const handleBufferingStart = () => {
      if (audio.src && !audio.ended) {
        setIsBuffering(true);
      }
    };

    const handleBufferingEnd = () => {
      setIsBuffering(false);
    };

    const handleDurationChange = () => {
      setDuration(audio.duration);

      // 前5秒不保存（避免加载时的跳转触发保存）
      if (Date.now() - songStartTimeRef.current < 5000) {
        return;
      }

      // 更新当前播放记录的总时长
      if (currentSong && playlistIndex >= 0) {
        setPlayRecords(prev => {
          const updated = [...prev];
          if (updated[playlistIndex]) {
            updated[playlistIndex] = {
              ...updated[playlistIndex],
              duration: audio.duration,
            };

            // 保存到数据库（包含时长信息）
            const record = updated[playlistIndex];
            saveHistoryRecord(record, currentSong, record.playTime, audio.duration).catch(err => {
              reportAppError(err, '保存播放记录到数据库');
            });
          }
          return updated;
        });
      }
    };
    const handleEnded = () => {
      setIsBuffering(false);
      if (playMode === 'single') {
        audio.currentTime = 0;
        audio.play();
      } else if (playMode === 'random') {
        if (playlist.length > 0) {
          const randomIndex = Math.floor(Math.random() * playlist.length);
          setPlaylistIndex(randomIndex);
          playSong(playlist[randomIndex], -1);
        }
      } else {
        playNext();
      }
    };

    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('loadstart', handleBufferingStart);
    audio.addEventListener('waiting', handleBufferingStart);
    audio.addEventListener('stalled', handleBufferingStart);
    audio.addEventListener('canplay', handleBufferingEnd);
    audio.addEventListener('canplaythrough', handleBufferingEnd);
    audio.addEventListener('playing', handleBufferingEnd);
    audio.addEventListener('pause', handleBufferingEnd);
    const handleMediaError = () => {
      handleBufferingEnd();
      const code = audio.error?.code;
      if (!code || code === 1) return;
      const mediaError = code === 2
        ? { code: 'MEDIA_NETWORK_ERROR', message: '音频加载时网络连接中断', hint: '请检查网络，或切换音源后重试。' }
        : code === 3
          ? { code: 'MEDIA_DECODE_FAILED', message: '浏览器无法解码音频', hint: '请切换音源或浏览器后重试。' }
          : { code: 'MEDIA_NOT_SUPPORTED', message: '浏览器不支持当前音频或音源不可用', hint: '请切换音源或浏览器后重试。' };
      reportAppError(mediaError, '播放音乐');
      setIsPlaying(false);
      setToast({ message: formatAppError(mediaError, '播放音乐'), type: 'error', onClose: () => setToast(null) });
    };
    audio.addEventListener('error', handleMediaError);
    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('durationchange', handleDurationChange);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('loadstart', handleBufferingStart);
      audio.removeEventListener('waiting', handleBufferingStart);
      audio.removeEventListener('stalled', handleBufferingStart);
      audio.removeEventListener('canplay', handleBufferingEnd);
      audio.removeEventListener('canplaythrough', handleBufferingEnd);
      audio.removeEventListener('playing', handleBufferingEnd);
      audio.removeEventListener('pause', handleBufferingEnd);
      audio.removeEventListener('error', handleMediaError);
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('durationchange', handleDurationChange);
      audio.removeEventListener('ended', handleEnded);
    };
  }, [playMode, currentSongIndex, lyrics, currentSong, playlistIndex, playRecords, quality]);

  // 歌词自动滚动
  useEffect(() => {
    if (lyricsContainerRef.current && currentLyricIndex >= 0) {
      const container = lyricsContainerRef.current;
      const activeLine = container.querySelector(`[data-index="${currentLyricIndex}"]`);
      if (activeLine) {
        activeLine.scrollIntoView({
          behavior: smoothScrollBehavior(),
          block: 'center',
        });
      }
    }
  }, [currentLyricIndex]);

  // 进度条拖动
  const handleProgressChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = (parseFloat(e.target.value) / 100) * duration;
    setCurrentTime(newTime);
    if (audioRef.current) {
      audioRef.current.currentTime = newTime;
    }
    if (isMusicRoomOwner) {
      const syncSong = currentSongRef.current || currentSong;
      if (syncSong) {
        watchRoom?.seekMusic(buildMusicRoomState(syncSong, {
          currentTime: newTime,
          isPlaying,
        }));
      }
    }
  };

  const seekToLyric = (line: LyricLine, index: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(line.time)) return;

    const maxSeekTime =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? Math.max(0, audio.duration - 0.25)
        : line.time;
    const nextTime = Math.max(0, Math.min(line.time, maxSeekTime));

    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
    setCurrentLyricIndex(index);
    if (isMusicRoomOwner) {
      const syncSong = currentSongRef.current || currentSong;
      if (syncSong) {
        watchRoom?.seekMusic(buildMusicRoomState(syncSong, {
          currentTime: nextTime,
          isPlaying,
        }));
      }
    }
  };

  // 音量调节
  const updateVolumePopoverPos = () => {
    const el = volumeButtonRef.current;
    if (!el || typeof window === 'undefined') return;
    const rect = el.getBoundingClientRect();
    setVolumePopoverPos({
      left: Math.min(window.innerWidth - 44, Math.max(44, rect.left + rect.width / 2)),
      bottom: Math.max(8, window.innerHeight - rect.top),
    });
  };

  const openVolumeSlider = () => {
    if (volumeHoverCloseTimerRef.current !== null) {
      window.clearTimeout(volumeHoverCloseTimerRef.current);
      volumeHoverCloseTimerRef.current = null;
    }
    updateVolumePopoverPos();
    setShowVolumeSlider(true);
  };

  const scheduleCloseVolumeSlider = () => {
    if (volumeHoverCloseTimerRef.current !== null) {
      window.clearTimeout(volumeHoverCloseTimerRef.current);
    }
    volumeHoverCloseTimerRef.current = window.setTimeout(() => {
      volumeHoverCloseTimerRef.current = null;
      setShowVolumeSlider(false);
    }, 150);
  };

  useEffect(() => {
    if (!showVolumeSlider) return;
    updateVolumePopoverPos();
    const handleReposition = () => updateVolumePopoverPos();
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [showVolumeSlider]);

  useEffect(() => {
    return () => {
      if (volumeHoverCloseTimerRef.current !== null) {
        window.clearTimeout(volumeHoverCloseTimerRef.current);
      }
    };
  }, []);

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVolume = parseInt(e.target.value);
    setVolume(newVolume);
    if (audioRef.current) {
      audioRef.current.volume = newVolume / 100;
    }
  };

  // 触摸/鼠标滑动音量调节（移动端兼容）
  const handleVolumeSliderInteraction = (e: React.MouseEvent<HTMLDivElement> | React.TouchEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const slider = e.currentTarget;
    const rect = slider.getBoundingClientRect();

    const updateVolume = (clientY: number) => {
      // 计算相对于滑块顶部的位置
      const y = clientY - rect.top;
      // 限制在滑块范围内
      const clampedY = Math.max(0, Math.min(rect.height, y));
      // 从上到下：0% -> 100%，从下到上：100% -> 0%
      const percentage = 100 - (clampedY / rect.height) * 100;
      const newVolume = Math.round(percentage);

      setVolume(newVolume);
      if (audioRef.current) {
        audioRef.current.volume = newVolume / 100;
      }
    };

    // 获取初始触摸/点击位置
    const clientY = 'touches' in e ? e.touches[0]?.clientY || 0 : e.clientY;
    updateVolume(clientY);

    const handleMove = (moveEvent: MouseEvent | TouchEvent) => {
      moveEvent.preventDefault();
      const moveClientY = 'touches' in moveEvent ? moveEvent.touches[0]?.clientY || 0 : moveEvent.clientY;
      updateVolume(moveClientY);
    };

    const handleEnd = () => {
      document.removeEventListener('mousemove', handleMove);
      document.removeEventListener('mouseup', handleEnd);
      document.removeEventListener('touchmove', handleMove);
      document.removeEventListener('touchend', handleEnd);
    };

    document.addEventListener('mousemove', handleMove);
    document.addEventListener('mouseup', handleEnd);
    document.addEventListener('touchmove', handleMove, { passive: false });
    document.addEventListener('touchend', handleEnd);
  };

  // PiP 窗口管理
  const togglePiPLyrics = () => {
    if (!('documentPictureInPicture' in window)) {
      setToast({
        message: '您的浏览器不支持画中画功能，请使用 Chrome 116+ 版本',
        type: 'error',
      });
      // 降级方案：打开全屏歌词
      setShowLyrics(true);
      return;
    }

    if (!currentSong) {
      setToast({
        message: '请先播放歌曲',
        type: 'info',
      });
      return;
    }

    setShowPiPLyrics(!showPiPLyrics);
  };

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;
  const showStreamBuffering = Boolean(currentSong && isBuffering);

  const toggleSpectrum = () => {
    setShowSpectrum(prev => !prev);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem('musicShowSpectrum', showSpectrum ? '1' : '0');
  }, [showSpectrum]);

  const getQualityLabel = () => {
    switch (quality) {
      case '128k': return '标准';
      case '320k': return 'HQ';
      case 'flac': return 'SQ';
      case 'flac24bit': return 'HR';
    }
  };

  const getSourceLabel = () => {
    return getSourceDisplayLabel(currentSource, false);
  };

  const resetAudioEffects = () => {
    setEqGains([...DEFAULT_EQ_GAINS]); setEqPreset('Flat'); setEqualizerEnabled(false);
    setLoudnessEnabled(false); setReverbEnabled(false); setReverbMix(12); setReverbPreset('none'); setReverbMainGain(100);
    setPitchRate(1); setSurroundEnabled(false); setSurroundSpeed(25); setSurroundDistance(5);
  };

  const applyEqPreset = (name: string) => {
    const preset = EQ_PRESETS[name as keyof typeof EQ_PRESETS];
    if (!preset) return;
    setEqPreset(name); setEqGains([...preset]); setEqualizerEnabled(name !== 'Flat');
  };

  const formatTime = (seconds: number) => {
    if (isNaN(seconds) || seconds === 0) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const sleepPickerItemHeight = 44;
  const sleepPickerVisibleCount = 5;
  const sleepPickerHeight = sleepPickerItemHeight * sleepPickerVisibleCount;
  const sleepPickerPadding = (sleepPickerHeight - sleepPickerItemHeight) / 2;
  const clampSleepPickerValue = (value: number, max: number) => Math.max(0, Math.min(max, value));

  const formatSleepTimer = (seconds: number) => {
    if (!Number.isFinite(seconds) || seconds <= 0) return '已关闭';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    if (mins >= 60) {
      const hours = Math.floor(mins / 60);
      const restMins = mins % 60;
      return `${hours}:${restMins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const setSleepTimer = (minutes: number) => {
    const endAt = Date.now() + minutes * 60 * 1000;
    setSleepTimerEndAt(endAt);
    setSleepTimerRemaining(minutes * 60);
    setShowSleepTimerMenu(false);
    setToast({
      message: `已设置 ${minutes} 分钟后暂停播放`,
      type: 'success',
      onClose: () => setToast(null),
    });
  };

  const setCustomSleepTimer = () => {
    const totalMinutes = customSleepHours * 60 + customSleepMinutes;
    if (totalMinutes <= 0) {
      setToast({
        message: '请选择大于 0 的定时时长',
        type: 'info',
        onClose: () => setToast(null),
      });
      return;
    }
    setSleepTimer(totalMinutes);
  };

  const cancelSleepTimer = () => {
    setSleepTimerEndAt(null);
    setSleepTimerRemaining(0);
    setShowSleepTimerMenu(false);
    setToast({
      message: '已关闭睡眠定时',
      type: 'info',
      onClose: () => setToast(null),
    });
  };

  const handleSleepHourScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const nextValue = clampSleepPickerValue(Math.round(e.currentTarget.scrollTop / sleepPickerItemHeight), 12);
    if (nextValue !== customSleepHours) setCustomSleepHours(nextValue);
  };

  const handleSleepMinuteScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const nextValue = clampSleepPickerValue(Math.round(e.currentTarget.scrollTop / sleepPickerItemHeight), 59);
    if (nextValue !== customSleepMinutes) setCustomSleepMinutes(nextValue);
  };

  useEffect(() => {
    if (!sleepTimerEndAt) return;

    const updateSleepTimer = () => {
      const remaining = Math.max(0, Math.ceil((sleepTimerEndAt - Date.now()) / 1000));
      setSleepTimerRemaining(remaining);

      if (remaining > 0) return;

      setSleepTimerEndAt(null);
      setShowSleepTimerMenu(false);

      if (audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
        savePlayState();
      }

      setToast({
        message: '睡眠定时结束，已暂停播放',
        type: 'info',
        onClose: () => setToast(null),
      });
    };

    updateSleepTimer();
    const timerId = window.setInterval(updateSleepTimer, 1000);
    return () => window.clearInterval(timerId);
  }, [sleepTimerEndAt]);

  useEffect(() => {
    if (!showSleepTimerMenu) return;

    const scrollToSelected = (el: HTMLDivElement | null, value: number) => {
      if (!el) return;
      window.requestAnimationFrame(() => {
        el.scrollTop = value * sleepPickerItemHeight;
      });
    };

    // 只在弹窗打开时定位一次。不要把 customSleepHours/customSleepMinutes
    // 放进依赖，否则滚动触发 setState 后又反向改 scrollTop，会造成频闪。
    scrollToSelected(sleepHoursPickerRef.current, customSleepHours);
    scrollToSelected(sleepMinutesPickerRef.current, customSleepMinutes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSleepTimerMenu]);

  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || typeof window === 'undefined') return;

    let cancelled = false;

    const ensureAnalyser = async () => {
      try {
        const AudioContextClass = window.AudioContext || (window as typeof window & {
          webkitAudioContext?: typeof AudioContext;
        }).webkitAudioContext;

        if (!AudioContextClass) return;

        if (!audioContextRef.current) {
          audioContextRef.current = new AudioContextClass();
        }

        if (!mediaSourceRef.current) {
          mediaSourceRef.current = audioContextRef.current.createMediaElementSource(audio);
        }

        if (!analyserRef.current) {
          const context = audioContextRef.current;
          const eqFilters = EQ_BANDS.map((band) => {
            const filter = context.createBiquadFilter();
            filter.type = 'peaking'; filter.frequency.value = band.frequency; filter.Q.value = 1.4; filter.gain.value = 0;
            return filter;
          });
          eqFilters.forEach((filter, index) => index === 0 ? mediaSourceRef.current?.connect(filter) : eqFilters[index - 1].connect(filter));
          const lastEq = eqFilters[eqFilters.length - 1];
          const dryGain = context.createGain(); const wetGain = context.createGain();
          const convolver = context.createConvolver();
          const impulse = context.createBuffer(2, Math.floor(context.sampleRate * 1.6), context.sampleRate);
          for (let channel = 0; channel < impulse.numberOfChannels; channel += 1) {
            const data = impulse.getChannelData(channel);
            for (let i = 0; i < data.length; i += 1) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.2);
          }
          convolver.buffer = impulse; lastEq.connect(dryGain); lastEq.connect(convolver); convolver.connect(wetGain);
          const mixer = context.createGain(); dryGain.connect(mixer); wetGain.connect(mixer);
          const compressor = context.createDynamicsCompressor(); compressor.threshold.value = 0; compressor.knee.value = 0; compressor.ratio.value = 1; compressor.attack.value = 0.003; compressor.release.value = 0.25; mixer.connect(compressor);
          const loudnessGain = context.createGain(); compressor.connect(loudnessGain);
          const panner = context.createPanner();
          panner.panningModel = 'HRTF'; panner.distanceModel = 'inverse'; panner.refDistance = 1; panner.maxDistance = 20; panner.rolloffFactor = 0.5;
          panner.positionX.value = 0; panner.positionY.value = 0; panner.positionZ.value = 0;
          const analyser = context.createAnalyser(); analyser.fftSize = 512; analyser.smoothingTimeConstant = 0.8; loudnessGain.connect(panner); panner.connect(analyser); analyser.connect(context.destination);
          eqFiltersRef.current = eqFilters; convolverRef.current = convolver; dryGainRef.current = dryGain; wetGainRef.current = wetGain; compressorRef.current = compressor; loudnessGainRef.current = loudnessGain; pannerRef.current = panner; analyserRef.current = analyser; spectrumDataRef.current = new Uint8Array(analyser.frequencyBinCount);
        }

        if (audioContextRef.current.state === 'suspended') {
          await audioContextRef.current.resume();
        }
      } catch (error) {
        reportAppError(error, '初始化频谱分析器');
      }
    };

    const tick = () => {
      if (cancelled) return;

      const analyser = analyserRef.current;
      const data = spectrumDataRef.current;
      const isActive = !audio.paused && !audio.ended;
      let nextBars = Array.from({ length: SPECTRUM_BIN_COUNT }, () => SPECTRUM_IDLE_LEVEL);

      if (isActive && analyser && data) {
        analyser.getByteFrequencyData(data);
        const usableBins = Math.max(1, Math.floor(data.length * 0.88));
        const visualVolume = Math.max(SPECTRUM_MIN_VOLUME, volumeRef.current || SPECTRUM_REFERENCE_VOLUME);
        const visualVolumeScale =
          visualVolume > SPECTRUM_MAX_REFERENCE_VOLUME
            ? Math.sqrt(SPECTRUM_MAX_REFERENCE_VOLUME / visualVolume)
            : SPECTRUM_REFERENCE_VOLUME / visualVolume;

        nextBars = Array.from({ length: SPECTRUM_BIN_COUNT }, (_, index) => {
          const start = Math.floor((index / SPECTRUM_BIN_COUNT) * usableBins);
          const end = Math.max(start + 1, Math.floor(((index + 1) / SPECTRUM_BIN_COUNT) * usableBins));
          let total = 0;

          for (let i = start; i < end; i++) {
            total += data[i] ?? 0;
          }

          const average = (total / Math.max(1, end - start)) * visualVolumeScale;
          const rightBias = index / Math.max(1, SPECTRUM_BIN_COUNT - 1);
          const highFreqCompensation = 1 + rightBias * 0.85;
          const floorLift = rightBias * 0.035;
          return Math.max(
            SPECTRUM_IDLE_LEVEL,
            Math.min(1, (average / 255) * highFreqCompensation + floorLift)
          );
        });
      } else if (isActive) {
        nextBars = Array.from({ length: SPECTRUM_BIN_COUNT }, (_, index) => {
          const wave =
            Math.sin(currentTimeRef.current * 5.2 + index * 0.28 + spectrumSeedRef.current) * 0.12 +
            Math.sin(currentTimeRef.current * 2.6 + index * 0.16) * 0.08 +
            0.22;
          return Math.max(SPECTRUM_IDLE_LEVEL, Math.min(0.65, wave));
        });
      }

      const prevBars = spectrumBarsRef.current;
      let barsChanged = false;
      const smoothedBars = nextBars.map((value, index) => {
        const previous = prevBars[index] ?? SPECTRUM_IDLE_LEVEL;
        const smoothed = previous + (value - previous) * (isActive ? 0.34 : 0.12);
        if (Math.abs(smoothed - previous) > 0.0005) barsChanged = true;
        return smoothed;
      });
      if (barsChanged) spectrumBarsRef.current = smoothedBars;

      spectrumFrameRef.current = window.requestAnimationFrame(tick);
    };

    void ensureAnalyser();
    spectrumFrameRef.current = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (spectrumFrameRef.current) {
        window.cancelAnimationFrame(spectrumFrameRef.current);
        spectrumFrameRef.current = null;
      }
    };
  }, [currentSong]);

  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && spectrumFrameRef.current) {
        window.cancelAnimationFrame(spectrumFrameRef.current);
      }
      analyserRef.current?.disconnect();
      eqFiltersRef.current.forEach(filter => filter.disconnect());
      convolverRef.current?.disconnect(); dryGainRef.current?.disconnect(); wetGainRef.current?.disconnect(); compressorRef.current?.disconnect(); loudnessGainRef.current?.disconnect(); pannerRef.current?.disconnect();
      mediaSourceRef.current?.disconnect();
      audioContextRef.current?.close().catch(() => undefined);
    };
  }, []);


  useEffect(() => {
    const handlePlaySongEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ song: Song; index?: number }>).detail;
      if (detail?.song) void playSong(detail.song, detail.index ?? -1);
    };

    const handlePlayAllEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ songs: Song[]; title?: string }>).detail;
      if (!detail?.songs?.length) return;
      void handlePlayAllCurrentSongsWith(detail.songs, detail.title || '当前列表');
    };

    const handleAddToPlaylistEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ song: Song }>).detail;
      if (detail?.song) {
        setSongToAddToPlaylist(detail.song);
        setShowAddToPlaylistModal(true);
      }
    };

    const handlePlayLaterEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ song: Song }>).detail;
      if (!detail?.song) return;
      void addSongToQueue(detail.song);
    };

    window.addEventListener('music:play-song', handlePlaySongEvent);
    window.addEventListener('music:play-all', handlePlayAllEvent);
    window.addEventListener('music:add-to-playlist', handleAddToPlaylistEvent);
    window.addEventListener('music:play-later', handlePlayLaterEvent);
    return () => {
      window.removeEventListener('music:play-song', handlePlaySongEvent);
      window.removeEventListener('music:play-all', handlePlayAllEvent);
      window.removeEventListener('music:add-to-playlist', handleAddToPlaylistEvent);
      window.removeEventListener('music:play-later', handlePlayLaterEvent);
    };
  }, [playlist, playRecords, currentSong, quality, currentSource]);

  useEffect(() => {
    const hasOpenModal =
      confirmModal.isOpen ||
      showQualityMenu ||
      showAudioEffectsMenu ||
      showSleepTimerMenu ||
      showPlaylist ||
      showLyrics;
    if (!hasOpenModal) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (confirmModal.isOpen) {
        confirmModal.onCancel();
      } else if (showAddToPlaylistModal) {
        return;
      } else if (showQualityMenu) {
        setShowQualityMenu(false);
      } else if (showAudioEffectsMenu) {
        setShowAudioEffectsMenu(false);
      } else if (showSleepTimerMenu) {
        setShowSleepTimerMenu(false);
      } else if (showPlaylist) {
        setShowPlaylist(false);
      } else if (showLyrics) {
        setShowLyrics(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [
    confirmModal,
    showAddToPlaylistModal,
    showQualityMenu,
    showAudioEffectsMenu,
    showSleepTimerMenu,
    showPlaylist,
    showLyrics,
  ]);

  const dockActive = Boolean(showPlayer && currentSong);

  useEffect(() => {
    if (!dockActive) return;
    const el = dockRef.current;
    if (!el) return;

    const measure = () => {
      const next = Math.ceil(el.getBoundingClientRect().height);
      if (next > 0) {
        setDockHeight((prev) => (prev === next ? prev : next));
      }
    };

    const rafId = window.requestAnimationFrame(measure);
    if (typeof ResizeObserver === 'undefined') {
      return () => window.cancelAnimationFrame(rafId);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [dockActive, showSpectrum, showLyrics]);

  return (
    // 底色和字色都不在这里兜底：`.music-theme` 的渐变底写在 app/music/music.css 里，
    // 那份进 SSR 样式表、首帧就在。别往这加 bg-* ——原来那个 bg-zinc-950 就是
    // "先黑一下再变回来"的来源（styled-jsx 要等 hydration 才插进 head）。
    <PageLayout activePath="/music/rankings">
    <div className="music-theme f1-music-root min-h-screen">
      <>
      <style jsx global>{`
        @keyframes vinyl-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .vinyl-player {
          position: relative;
          width: min(72vw, 300px);
          height: min(72vw, 300px);
          margin: 42px auto 20px;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        @media (min-width: 768px) {
          .vinyl-player {
            width: clamp(260px, 30vw, 360px);
            height: clamp(260px, 30vw, 360px);
            margin: 54px auto 28px;
          }
        }
        .vinyl-needle {
          position: absolute;
          top: -50px;
          left: 50%;
          margin-left: -20px;
          width: 108px;
          height: 140px;
          background-image: url('data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 130"><path d="M21,21 C21,65 86,70 86,100" fill="none" stroke="var(--ptv-media-bg-alpha-28)" stroke-width="6" stroke-linecap="round"/><path d="M20,20 C20,65 85,70 85,100" fill="none" stroke="%23e0e0e0" stroke-width="4.5" stroke-linecap="round"/><path d="M19,20 C19,65 84,70 84,100" fill="none" stroke="%23fff" stroke-width="1.5" stroke-linecap="round"/><g transform="translate(85, 100) rotate(25)"><rect x="-6" y="0" width="12" height="18" rx="2" fill="%23ccc"/><rect x="-4" y="5" width="8" height="14" rx="1" fill="%23333"/><rect x="-2" y="16" width="4" height="5" rx="1" fill="%23d43c33"/></g><circle cx="20" cy="20" r="10" fill="%23f0f0f0" stroke="%23ccc" stroke-width="1"/><circle cx="20" cy="20" r="4" fill="%23fff"/><circle cx="20" cy="20" r="1.5" fill="%23999"/></svg>');
          background-repeat: no-repeat;
          background-size: contain;
          transform-origin: 20px 20px;
          transform: rotate(-30deg);
          transition: transform 0.5s cubic-bezier(0.3, 0, 0.1, 1);
          z-index: 5;
          pointer-events: none;
          filter: drop-shadow(0 8px 8px var(--ptv-media-bg-alpha-35));
        }
        .vinyl-player.playing .vinyl-needle {
          transform: rotate(0deg);
        }
        .vinyl-disc {
          position: relative;
          width: 88%;
          height: 88%;
          border-radius: 9999px;
          display: flex;
          align-items: center;
          justify-content: center;
          background: conic-gradient(from 45deg, var(--ptv-media-bg) 0%, var(--ptv-media-high) 10%, var(--ptv-media-bg) 20%, var(--ptv-media-bg) 40%, var(--ptv-media-high) 50%, var(--ptv-media-bg) 60%, var(--ptv-media-bg) 80%, var(--ptv-media-high) 90%, var(--ptv-media-bg) 100%);
          box-shadow: 0 0 0 8px var(--ptv-media-text-alpha-4_5), 0 18px 36px var(--ptv-media-bg-alpha-55), inset 0 0 24px var(--ptv-media-text-alpha-4);
          animation: vinyl-spin 20s linear infinite;
          animation-play-state: paused;
        }
        .vinyl-player.playing .vinyl-disc {
          animation-play-state: running;
        }
        .vinyl-disc::before {
          content: '';
          position: absolute;
          inset: 0;
          border-radius: inherit;
          background: repeating-radial-gradient(transparent 0, transparent 3px, var(--ptv-media-text-alpha-4_5) 3px, var(--ptv-media-text-alpha-4_5) 4px), radial-gradient(circle at 35% 25%, var(--ptv-media-text-alpha-14), transparent 28%);
          pointer-events: none;
        }
        .vinyl-disc::after {
          content: '';
          position: absolute;
          width: 12px;
          height: 12px;
          border-radius: 9999px;
          background: var(--ptv-media-bg);
          border: 2px solid var(--ptv-media-text-alpha-25);
          z-index: 3;
          pointer-events: none;
        }
        .vinyl-cover {
          position: relative;
          z-index: 2;
          width: 64%;
          height: 64%;
          border-radius: 9999px;
          object-fit: cover;
          border: 5px solid var(--ptv-media-bg);
          user-select: none;
          box-shadow: inset 0 0 0 1px var(--ptv-media-text-alpha-6);
        }
        .vinyl-cover-fallback {
          display: flex;
          align-items: center;
          justify-content: center;
          background: var(--ptv-media-high);
        }
        @keyframes music-note-bounce {
          0%,
          100% {
            transform: translateY(0);
            opacity: 0.55;
          }
          50% {
            transform: translateY(-8px);
            opacity: 1;
          }
        }
        @keyframes music-buffer-scan {
          0% {
            transform: translateX(-100%);
          }
          100% {
            transform: translateX(200%);
          }
        }
        @keyframes music-buffer-stripes {
          0% {
            background-position: 0 0;
          }
          100% {
            background-position: 24px 0;
          }
        }
        .music-buffer-track {
          background-image: repeating-linear-gradient(
            115deg,
            var(--ptv-media-bg-alpha-8) 0,
            var(--ptv-media-bg-alpha-8) 6px,
            var(--ptv-media-bg-alpha-28) 6px,
            var(--ptv-media-bg-alpha-28) 12px
          );
          background-size: 24px 100%;
          animation: music-buffer-stripes 0.65s linear infinite;
        }
        .music-buffer-track::before {
          content: '';
          position: absolute;
          inset: 0;
          width: 42%;
          background: linear-gradient(
            90deg,
            transparent,
            var(--ptv-media-bg-alpha-95),
            transparent
          );
          filter: drop-shadow(0 0 8px var(--ptv-media-bg-alpha-70));
          animation: music-buffer-scan 0.95s ease-in-out infinite;
        }
      `}</style>
      <style jsx global>{`
        @keyframes music-buffer-scan-global {
          from { transform: translateX(-100%); }
          to { transform: translateX(300%); }
        }
        .music-buffer-track-global {
          overflow: hidden;
          pointer-events: none;
          border-radius: inherit;
          background: color-mix(in srgb, var(--ptv-accent, var(--ptv-action)) 14%, transparent);
        }
        .music-buffer-track-global::before {
          content: '';
          position: absolute;
          inset: 0 auto 0 0;
          width: 36%;
          border-radius: inherit;
          background: linear-gradient(90deg, transparent, var(--ptv-accent, var(--ptv-action)), transparent);
          animation: music-buffer-scan-global 1.6s cubic-bezier(.4, 0, .2, 1) infinite;
        }
        .music-dock-progress {
          background: var(--ptv-line, var(--ptv-line));
          border-radius: 9999px;
        }
        .music-dock-progress-fill {
          background: var(--ptv-accent, var(--ptv-action));
          border-radius: inherit;
        }
        .music-dock-buffering {
          display: inline-flex;
          flex-shrink: 0;
          align-items: center;
          gap: 4px;
          color: var(--ptv-accent, var(--ptv-accent));
          font-size: 11px;
          line-height: 1.45;
        }
        .music-dock-buffering::before {
          content: '';
          width: 4px;
          height: 4px;
          border-radius: 50%;
          background: currentColor;
        }
        @media (prefers-reduced-motion: reduce) {
          .music-buffer-track-global::before {
            animation: none;
            transform: translateX(90%);
          }
        }
      `}</style>
      {resolvingCount > 0 && (
        <div className="fixed top-[calc(1rem+env(safe-area-inset-top))] right-[calc(1rem+env(safe-area-inset-right))] z-[80] pointer-events-none">
          <div className="relative w-16 h-16 md:w-20 md:h-20">
            <div className="absolute inset-0 rounded-full border-4 border-white/10" />
            <div className="absolute inset-0 rounded-full border-4 border-transparent border-t-music-theme dark:border-t-music-night-theme border-r-music-theme dark:border-r-music-night-theme animate-spin shadow-[0_0_20px_var(--ptv-media-bg-alpha-35)]" />
            <div className="absolute inset-1 rounded-full bg-zinc-950/90 backdrop-blur-md border border-white/10 flex flex-col items-center justify-center">
              <div className="text-[11px] md:text-xs text-zinc-400 leading-none mb-1">解析中</div>
              <div className="text-lg md:text-xl font-bold text-white leading-none">
                <AnimatedNumber value={Number.isFinite(resolvingCount) ? resolvingCount : 0} />
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Main Content */}
      <div
        className="apex-music-main"
        data-dock-active={dockActive ? 'true' : 'false'}
        style={
          dockActive && dockHeight > 0
            ? ({ '--music-dock-height': `${dockHeight}px` } as CSSProperties)
            : undefined
        }
      >
        <div className="max-w-7xl mx-auto">
          {_children}
        </div>
      </div>

      {/* Player */}
      {dockActive && currentSong && (
        <div
          ref={dockRef}
          className="apex-music-player f1-music-dock"
          aria-label="正在播放的音乐"
        >
          <div className="f1-music-dock-enter">
            {showSpectrum && !showLyrics && (
              <div className="pointer-events-none px-4">
                <AudioSpectrumCanvas barsRef={spectrumBarsRef} compact />
              </div>
            )}

            <div className="f1-music-dock-surface relative bg-zinc-900/95 backdrop-blur-md rounded-xl p-3 pt-4 sm:p-4 sm:pt-5 border border-white/10 shadow-2xl">
              {/* Progress Bar */}
              <div className="music-dock-progress absolute left-4 right-4 top-0 h-[3px] rounded-full">
                <div className="relative h-full w-full overflow-hidden rounded-full">
                  <div
                    className="music-dock-progress-fill relative z-10 h-full w-full origin-left pointer-events-none"
                    style={{ transform: `scaleX(${progress / 100})` }}
                  />
                  {showStreamBuffering && (
                    <div className="music-buffer-track-global absolute inset-0 z-0" />
                  )}
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={progress}
                  onChange={handleProgressChange}
                  aria-label="播放进度"
                  className="absolute left-0 top-[-12px] w-full h-7 opacity-0 cursor-pointer"
                />
              </div>

              <div className="f1-music-dock-row flex items-center justify-between gap-2 md:gap-4 mt-1">
                {/* Song Info */}
                <button
                  type="button"
                  aria-label={`展开播放器：${currentSong.name} - ${currentSong.artist}`}
                  onClick={() => setShowLyrics(true)}
                  className="f1-music-dock-info flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1 text-left cursor-pointer hover:opacity-90 transition-opacity rounded-lg"
                >
                  <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-lg bg-zinc-800 overflow-hidden shrink-0 flex items-center justify-center">
                    {currentSong.pic ? (
                      <img
                        src={currentSong.pic}
                        alt={currentSong.name}
                        className="w-full h-full object-cover"
                        onError={(e) => {
                          // 图片加载失败时显示默认图标
                          e.currentTarget.style.display = 'none';
                        }}
                      />
                    ) : (
                      <svg className="w-6 h-6 text-zinc-600" fill="currentColor" viewBox="0 0 20 20">
                        <path d="M18 3a1 1 0 00-1.196-.98l-10 2A1 1 0 006 5v9.114A4.369 4.369 0 005 14c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V7.82l8-1.6v5.894A4.37 4.37 0 0015 12c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V3z" />
                      </svg>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 block">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="min-w-0 truncate text-sm font-bold text-white">{currentSong.name}</span>
                      <SourcePill source={currentSong.platform} variant="accent" className="hidden md:inline-flex" />
                    </span>
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-xs text-zinc-500">{currentSong.artist}</span>
                      {showStreamBuffering && (
                        <span className="music-dock-buffering" role="status">缓冲中</span>
                      )}
                    </span>
                  </span>
                </button>

                {/* Controls */}
                <div className="f1-music-dock-controls relative flex shrink-0 items-center gap-1.5 sm:gap-2" role="group" aria-label="播放控制">
                  <ApexButton
                    tone="surface"
                    size="md"
                    iconOnly
                    pull={false}
                    touchExpand
                    onClick={playPrev}
                    aria-label="上一首"
                    className="hidden md:inline-flex"
                    icon={<SkipBack className="fill-current" aria-hidden="true" />}
                    iconPosition="start"
                  />
                  <ApexButton
                    tone="primary"
                    size="md"
                    iconOnly
                    pull={false}
                    touchExpand
                    tempo="quick"
                    onClick={togglePlay}
                    aria-label={isPlaying ? '暂停' : '播放'}
                    icon={<AnimatedPlayPauseIcon playing={isPlaying} />}
                    iconPosition="start"
                  />
                  <ApexButton
                    tone="surface"
                    size="md"
                    iconOnly
                    pull={false}
                    touchExpand
                    onClick={playNext}
                    aria-label="下一首"
                    icon={<SkipForward className="fill-current" aria-hidden="true" />}
                    iconPosition="start"
                  />
                  <ApexButton
                    tone="surface"
                    size="md"
                    iconOnly
                    pull={false}
                    touchExpand
                    onClick={() => setShowPlaylist(true)}
                    aria-label={`播放列表（${playlist.length} 首）`}
                    className="md:hidden"
                    icon={<ListMusic aria-hidden="true" />}
                    iconPosition="start"
                  />
                </div>

                {/* Right Controls */}
                <div className="f1-music-dock-extra hidden md:flex shrink-0 items-center gap-1">
                  <div className="f1-music-dock-volume hidden md:flex items-center gap-2">
                    <input
                      type="range"
                      aria-label="音量"
                      value={volume}
                      onChange={handleVolumeChange}
                      className="w-16 h-1 bg-white/10 rounded-full appearance-none cursor-pointer"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (currentSong) {
                        setSongToAddToPlaylist(currentSong);
                        setShowAddToPlaylistModal(true);
                      }
                    }}
                    className="flex h-11 w-11 shrink-0 items-center justify-center text-music-muted dark:text-music-night-muted hover:text-red-500 transition-colors"
                    title="添加到歌单"
                    aria-label="添加到歌单"
                  >
                    <AnimatedHeartIcon
                      active={Boolean(
                        showAddToPlaylistModal &&
                          songToAddToPlaylist?.id === currentSong?.id
                      )}
                      size={16}
                      className="w-4 h-4"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={downloadSong}
                    className="flex h-11 w-11 shrink-0 items-center justify-center text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink transition-colors"
                    title="下载歌曲"
                    aria-label="下载歌曲"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    onClick={toggleMode}
                    className="flex h-11 w-11 shrink-0 items-center justify-center text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink transition-colors"
                    title={playMode === 'loop' ? '列表循环' : playMode === 'single' ? '单曲循环' : '随机播放'}
                    aria-label={`切换播放模式，当前${playMode === 'loop' ? '列表循环' : playMode === 'single' ? '单曲循环' : '随机播放'}`}
                  >
                    <AnimatedPlayModeIcon
                      mode={playMode === 'random' ? 'shuffle' : playMode}
                      size={16}
                      className="w-4 h-4"
                    />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Audio Element */}
      <audio ref={audioRef} className="hidden" />

      {/* Lyrics Modal */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {showLyrics && Boolean(currentSong) && activeLyricSong && (
              <m.div
                key="music-listening-scrim"
                className="music-theme-portal f1-music-module ptv-modal-scrim f1-listening-scrim fixed inset-0 z-[200] flex items-center justify-center p-4"
                style={MUSIC_TYPE_SCALE}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                onClick={(e) => {
                  // 点击背景关闭音量条
                  if (e.target === e.currentTarget) {
                    setShowVolumeSlider(false);
                  }
                }}
              >
                <m.div
                  key="music-listening-room"
                  role="dialog"
                  aria-modal="true"
                  aria-label="正在播放"
                  className="ptv-modal-surface f1-listening-room relative w-full h-[90vh] supports-[height:100dvh]:h-[90dvh] overflow-hidden flex flex-col"
                  initial={{ y: '100%', opacity: 0.92 }}
                  animate={{ y: 0, opacity: 1, transition: F1_SPRING.sheet }}
                  exit={{ y: '100%', opacity: 0.92, transition: F1_TRANSITIONS.modalExit }}
                  drag={isMobileViewport ? 'y' : false}
                  dragControls={listeningDragControls}
                  dragListener={false}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0.04, bottom: 0.45 }}
                  onDragEnd={(_, info) => {
                    if (isSheetDismissed(info, 100)) {
                      setShowLyrics(false);
                    }
                  }}
                  onClick={() => setShowVolumeSlider(false)}
                >
                  <header
                    className="f1-listening-heading relative select-none cursor-grab active:cursor-grabbing md:cursor-default"
                    style={{ touchAction: isMobileViewport ? 'none' : undefined }}
                    onPointerDown={(e) => {
                      if (!isMobileViewport) return;
                      if ((e.target as HTMLElement).closest('button, a, input, [role="button"]')) {
                        return;
                      }
                      listeningDragControls.start(e);
                    }}
                  >
                    <span
                      aria-hidden="true"
                      className="f1-listening-grabber pointer-events-none absolute left-1/2 h-1 w-9 -translate-x-1/2 rounded-full bg-current opacity-25 md:hidden"
                      style={{ top: 'max(6px, env(safe-area-inset-top))' }}
                    />
                    <div><span className="f1-listening-eyebrow">音乐</span><h2>正在聆听</h2></div>
                    <button type="button" className="f1-listening-queue-entry" onClick={() => setShowPlaylist(true)}><ListMusic size={18} />播放队列<span><AnimatedNumber value={Number.isFinite(playlist.length) ? playlist.length : 0} /></span></button>
                    <button
                      type="button"
                      onClick={() => setShowLyrics(false)}
                      aria-label="关闭歌词"
                      className="f1-listening-close w-11 h-11 flex items-center justify-center transition-colors"
                    >
                      <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                      </svg>
                    </button>
                  </header>
            <div className="f1-listening-stage flex flex-1 min-h-0 flex-col md:flex-row">
              {/* Cover / Meta */}
              <div className="f1-listening-art relative shrink-0 overflow-hidden">
                {activeLyricSong.pic && (
                  <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
                    <img
                      src={activeLyricSong.pic}
                      alt=""
                      className="w-full h-full object-cover opacity-20 scale-105"
                    />
                    <div className="f1-listening-art-veil absolute inset-0" />
                  </div>
                )}
                <div className="relative h-full flex flex-col items-center justify-center p-4 md:p-6 lg:p-8">
                  <button
                    type="button"
                    aria-label={mobileLyricsView === 'lyrics' ? '切换为唱片' : '切换为歌词'}
                    onClick={(e) => {
                      e.stopPropagation();
                      setMobileLyricsView((view) => (view === 'lyrics' ? 'vinyl' : 'lyrics'));
                    }}
                    className="w-16 h-16 md:hidden rounded-xl overflow-hidden shadow-2xl mb-2"
                  >
                    {activeLyricSong.pic ? (
                      <img
                        src={activeLyricSong.pic}
                        alt={activeLyricSong.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-zinc-800 flex items-center justify-center">
                        <svg className="w-8 h-8 text-zinc-600" fill="currentColor" viewBox="0 0 20 20">
                          <path d="M18 3a1 1 0 00-1.196-.98l-10 2A1 1 0 006 5v9.114A4.369 4.369 0 005 14c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V7.82l8-1.6v5.894A4.37 4.37 0 0015 12c-1.657 0-3 .895-3 2s1.343 2 3 2 3-.895 3-2V3z" />
                        </svg>
                      </div>
                    )}
                  </button>
                  <div className="hidden md:block w-full">
                    <VinylTurntable cover={activeLyricSong.pic} title={activeLyricSong.name} isPlaying={isPlaying} />
                  </div>
                  <div className="mb-1 flex min-w-0 items-center justify-center gap-1.5">
                    <h2 className="min-w-0 truncate text-center text-base md:text-xl lg:text-2xl font-bold text-white">{activeLyricSong.name}</h2>
                    <SourcePill source={activeLyricSong.platform} variant="accent" />
                  </div>
                  <p className="pb-px text-center text-xs leading-5 text-zinc-400 line-clamp-1 md:text-sm md:leading-6 lg:text-base lg:leading-7">{activeLyricSong.artist}</p>
                </div>
              </div>

              {mobileLyricsView === 'vinyl' && (
                <div className="relative md:hidden flex-1 min-h-0 overflow-hidden bg-gradient-to-b from-zinc-800 to-zinc-900">
                  {activeLyricSong.pic && (
                    <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
                      <img
                        src={activeLyricSong.pic}
                        alt=""
                        className="w-full h-full object-cover opacity-20 scale-105"
                      />
                      <div className="f1-listening-art-veil absolute inset-0" />
                    </div>
                  )}
                  <div className="relative h-full flex items-center justify-center p-4">
                    <VinylTurntable cover={activeLyricSong.pic} title={activeLyricSong.name} isPlaying={isPlaying} />
                  </div>
                </div>
              )}

              {/* Lyrics Content */}
              <div ref={lyricsContainerRef} className={`f1-listening-lyrics ${mobileLyricsView === 'vinyl' ? 'hidden md:block' : 'block'} flex-1 overflow-y-auto p-4 md:p-6 lg:p-8`}>
                {lyrics.length > 0 ? (
                  <div className="space-y-4 md:space-y-5">
                    {lyrics.map((line, index) => (
                      <button
                        key={index}
                        type="button"
                        data-index={index}
                        data-current={index === currentLyricIndex}
                        onClick={() => seekToLyric(line, index)}
                        className={`block min-h-11 w-full appearance-none border-0 bg-transparent p-0 text-center text-base md:text-lg font-semibold transition-[color,opacity,transform] duration-300 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-music-theme ${
                          index === currentLyricIndex
                            ? 'text-music-accent dark:text-music-night-accent opacity-100 scale-[1.06]'
                            : index === currentLyricIndex - 1 || index === currentLyricIndex + 1
                            ? 'text-zinc-400 opacity-75 scale-100'
                            : 'text-zinc-500 opacity-45 scale-100'
                        }`}
                      >
                        <div>{line.text}</div>
                        {line.translation && (
                          <div
                            className={`mt-1 text-xs md:text-sm lg:text-base font-normal transition-colors duration-300 ${
                              index === currentLyricIndex
                                ? 'text-zinc-300'
                                : 'text-zinc-500'
                            }`}
                          >
                            {line.translation}
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-center space-y-4 pt-10 md:pt-16 lg:pt-20">
                    <p className="text-zinc-500 text-sm md:text-base">暂无歌词</p>
                    <p className="text-zinc-600 text-xs md:text-sm">纯音乐或歌词获取失败</p>
                  </div>
                )}
              </div>
              <aside className="f1-listening-up-next" aria-label="播放队列预览">
                <div className="f1-listening-queue-heading"><h3>播放队列</h3><span><AnimatedNumber value={Number.isFinite(playlist.length) ? playlist.length : 0} suffix=" 首" /></span></div>
                <div className="f1-listening-queue-list">
                  {playlist.slice(Math.max(0, playlistIndex - 2), Math.max(0, playlistIndex - 2) + 12).map((song, offset) => {
                    const index = Math.max(0, playlistIndex - 2) + offset;
                    return <button key={`${song.platform}-${song.id}-${index}`} type="button" aria-pressed={index === playlistIndex} onClick={() => { setPlaylistIndex(index); playSong(song, -1); }}>
                      <span className="f1-listening-queue-index">{String(index + 1).padStart(2, '0')}</span>
                      <span className="f1-listening-queue-song"><strong>{song.name}</strong><small>{song.artist}</small></span>
                    </button>;
                  })}
                </div>
                <button type="button" className="f1-listening-manage" onClick={() => setShowPlaylist(true)}>管理完整队列</button>
              </aside>
            </div>

            {/* Mini Player Controls */}
            <div className="music-player-controls f1-listening-controls max-h-[45vh] overflow-y-auto border-t border-white/5 p-3 md:p-4 shrink-0">
              {/* 上排：播放控制按钮 */}
              <div className="relative flex items-center justify-center gap-3 md:gap-5 mb-2 md:mb-3" role="group" aria-label="播放控制">
                <ApexButton
                  tone="surface"
                  size="md"
                  iconOnly
                  pull={false}
                  touchExpand
                  onClick={playPrev}
                  aria-label="上一首"
                  icon={<SkipBack className="fill-current" aria-hidden="true" />}
                  iconPosition="start"
                />
                <ApexButton
                  tone="primary"
                  size="lg"
                  iconOnly
                  pull={false}
                  tempo="quick"
                  onClick={togglePlay}
                  aria-label={isPlaying ? '暂停' : '播放'}
                  icon={<AnimatedPlayPauseIcon playing={isPlaying} />}
                  iconPosition="start"
                />
                <ApexButton
                  tone="surface"
                  size="md"
                  iconOnly
                  pull={false}
                  touchExpand
                  onClick={playNext}
                  aria-label="下一首"
                  icon={<SkipForward className="fill-current" aria-hidden="true" />}
                  iconPosition="start"
                />
                {showStreamBuffering && (
                  <span className="absolute left-[calc(50%+5.75rem)] top-1/2 inline-flex -translate-y-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-music-theme/15 dark:bg-music-night-theme/15 px-2 py-0.5 text-[11px] font-medium text-music-accent dark:text-music-night-accent md:left-[calc(50%+6.5rem)]">
                    <span aria-hidden="true" className="h-2 w-2 rounded-full bg-music-theme dark:bg-music-night-theme animate-pulse" />
                    缓冲中
                  </span>
                )}
              </div>

              {/* 下排：其他按钮（小一号） */}
              <div className="flex flex-wrap items-center justify-center gap-1 mb-2 md:mb-3">
                <button
                  type="button"
                  onClick={() => setShowPlaylist(true)}
                  className="relative inline-flex min-w-[36px] min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink transition-colors"
                  title="播放列表"
                  aria-label="播放列表"
                >
                  <svg className="w-4 h-4 md:w-5 md:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                  </svg>
                  {playlist.length > 0 && (
                    <span className="absolute top-1 right-0.5 sm:right-1 min-w-[16px] h-4 px-1 bg-music-theme dark:bg-music-night-theme rounded-full text-[11px] leading-none text-music-action-ink flex items-center justify-center font-bold">
                      {playlist.length > 9 ? '9+' : playlist.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={downloadSong}
                  className="inline-flex min-w-[36px] min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink transition-colors"
                  title="下载歌曲"
                  aria-label="下载歌曲"
                >
                  <svg className="w-4 h-4 md:w-5 md:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={() => setShowQualityMenu(true)}
                  className="inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-lg transition-colors"
                  title="音质选择"
                  aria-label={`音质选择，当前${getQualityLabel()}`}
                >
                  <span className="inline-flex min-w-[32px] items-center justify-center rounded-full border border-music-theme/50 bg-music-card-2 px-2 py-0.5 text-center font-mono text-[11px] leading-tight text-music-accent transition-colors hover:bg-music-card-2 dark:border-music-night-theme/50 dark:bg-music-night-card-2 dark:text-music-night-accent dark:hover:bg-music-night-card-2">
                    {getQualityLabel()}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowSleepTimerMenu(true);
                  }}
                  className={`relative inline-flex min-w-[36px] min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg transition-colors ${
                    sleepTimerEndAt ? 'text-music-accent dark:text-music-night-accent hover:text-music-accent dark:hover:text-music-night-accent' : 'text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink'
                  }`}
                  title={sleepTimerEndAt ? `睡眠定时：${formatSleepTimer(sleepTimerRemaining)}` : '睡眠定时'}
                  aria-label={sleepTimerEndAt ? `睡眠定时：${formatSleepTimer(sleepTimerRemaining)}` : '睡眠定时'}
                >
                  <svg className="w-4 h-4 md:w-5 md:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z" />
                  </svg>
                  {sleepTimerEndAt && (
                    <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 text-[11px] font-semibold leading-none text-music-accent dark:text-music-night-accent">
                      {Math.max(1, Math.ceil(sleepTimerRemaining / 60))}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={toggleMode}
                  className="inline-flex min-w-[36px] min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink transition-colors"
                  title={playMode === 'loop' ? '列表循环' : playMode === 'single' ? '单曲循环' : '随机播放'}
                  aria-label={playMode === 'loop' ? '列表循环' : playMode === 'single' ? '单曲循环' : '随机播放'}
                >
                  <AnimatedPlayModeIcon
                    mode={playMode === 'random' ? 'shuffle' : playMode}
                    size={16}
                    className="w-4 h-4 md:w-5 md:h-5"
                  />
                </button>
                {/* 音量控制 */}
                <button
                  ref={volumeButtonRef}
                  type="button"
                  onMouseEnter={openVolumeSlider}
                  onMouseLeave={scheduleCloseVolumeSlider}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (showVolumeSlider) {
                      setShowVolumeSlider(false);
                    } else {
                      openVolumeSlider();
                    }
                  }}
                  aria-expanded={showVolumeSlider}
                  className="inline-flex min-w-[36px] min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink transition-colors"
                  title="音量"
                  aria-label="音量"
                >
                  <AnimatedVolumeIcon
                    muted={volume <= 0}
                    volume={volume / 100}
                    size={16}
                    className="w-4 h-4 md:w-5 md:h-5"
                  />
                </button>
                <button type="button" onClick={(e) => { e.stopPropagation(); setShowAudioEffectsMenu(true); }} className={`inline-flex min-w-[36px] min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg transition-colors ${equalizerEnabled || loudnessEnabled || reverbEnabled || pitchRate !== 1 || surroundEnabled ? 'text-music-accent dark:text-music-night-accent' : 'text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink'}`} title="均衡器和音效" aria-label="均衡器和音效"><SlidersHorizontal className="h-4 w-4 md:h-5 md:w-5" /></button>
                {/* PiP 歌词按钮 */}
                <button
                  type="button"
                  onClick={toggleSpectrum}
                  className={`inline-flex min-w-[36px] min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg transition-colors ${
                    showSpectrum ? 'text-music-accent dark:text-music-night-accent hover:text-music-accent dark:hover:text-music-night-accent' : 'text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink'
                  }`}
                  title={showSpectrum ? '隐藏音谱图' : '显示音谱图'}
                  aria-label={showSpectrum ? '隐藏音谱图' : '显示音谱图'}
                >
                  <svg className="w-4 h-4 md:w-5 md:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    {showSpectrum ? (
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 18V9m4 9V6m4 12v-4m4 4V8m4 10V4" />
                    ) : (
                      <>
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 18V9m4 9V6m4 12v-4m4 4V8m4 10V4" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 3l18 18" />
                      </>
                    )}
                  </svg>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    togglePiPLyrics();
                  }}
                  className={`inline-flex min-w-[36px] min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg transition-colors ${
                    showPiPLyrics
                      ? 'text-music-accent dark:text-music-night-accent hover:text-music-accent dark:hover:text-music-night-accent'
                      : 'text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink'
                  }`}
                  title={showPiPLyrics ? '关闭画中画歌词' : '画中画歌词'}
                  aria-label={showPiPLyrics ? '关闭画中画歌词' : '画中画歌词'}
                  disabled={!currentSong}
                >
                  <svg className="w-4 h-4 md:w-5 md:h-5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98V5c0-1.1-.9-2-2-2zm0 16.01H3V4.98h18v14.03z"/>
                  </svg>
                </button>
                {/* 添加到歌单按钮 */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (currentSong) {
                      setSongToAddToPlaylist(currentSong);
                      setShowAddToPlaylistModal(true);
                    }
                  }}
                  className="inline-flex min-w-[36px] min-h-[44px] sm:min-w-[44px] items-center justify-center rounded-lg text-music-muted dark:text-music-night-muted hover:text-red-500 transition-colors"
                  title="添加到歌单"
                  aria-label="添加到歌单"
                >
                  <AnimatedHeartIcon
                    active={Boolean(
                      showAddToPlaylistModal &&
                        songToAddToPlaylist?.id === currentSong?.id
                    )}
                    size={16}
                    className="w-4 h-4 md:w-5 md:h-5"
                  />
                </button>
              </div>

              {/* 进度条 */}
              <div className="relative">
                {showSpectrum && (
                  <div className="relative mb-3 flex items-center gap-2 text-xs">
                    <span className="invisible">{formatTime(currentTime)}</span>
                    <div className="flex-1">
                      <AudioSpectrumCanvas barsRef={spectrumBarsRef} />
                    </div>
                    <span className="invisible">{formatTime(duration)}</span>
                  </div>
                )}
                <div className="flex items-center gap-2 text-xs text-zinc-500">
                  <span>{formatTime(currentTime)}</span>
                  <div className="flex-1 h-1 bg-white/10 rounded-full relative">
                    <div
                      className="relative z-10 h-full w-full origin-left bg-music-theme dark:bg-music-night-theme pointer-events-none"
                      style={{ transform: `scaleX(${progress / 100})` }}
                    />
                    {showStreamBuffering && (
                      <div className="music-buffer-track-global absolute inset-0 z-0" />
                    )}
                    <input
                      type="range"
                      min="0"
                      max="100"
                      value={progress}
                      onChange={handleProgressChange}
                      aria-label="播放进度"
                      className="absolute inset-x-0 -top-4 h-9 w-full opacity-0 cursor-pointer"
                    />
                  </div>
                  <span>{formatTime(duration)}</span>
                </div>
              </div>
            </div>
          </m.div>

          {/* 垂直音量弹层独立于 .f1-listening-controls 滚动容器之外，避免向上弹出被裁剪 */}
          {showVolumeSlider && volumePopoverPos && (
            <div
              className="fixed z-[220] -translate-x-1/2 pb-2"
              style={{ left: `${volumePopoverPos.left}px`, bottom: `${volumePopoverPos.bottom}px` }}
              onMouseEnter={openVolumeSlider}
              onMouseLeave={scheduleCloseVolumeSlider}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="rounded-lg border border-white/10 bg-zinc-800/95 p-3 shadow-xl">
                <div className="flex flex-col items-center gap-2">
                  <span className="font-mono text-xs text-zinc-400"><AnimatedNumber value={Number.isFinite(volume) ? volume : 0} suffix="%" /></span>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={volume}
                    onChange={handleVolumeChange}
                    aria-label="音量"
                    className="h-28 w-11 accent-music-accent dark:accent-music-night-accent [writing-mode:vertical-lr] [direction:rtl]"
                  />
                </div>
              </div>
            </div>
          )}
        </m.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Playlist Modal */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {showPlaylist && (
              <m.div
                key="music-playlist-scrim"
                className="music-theme-portal f1-music-module ptv-modal-scrim fixed inset-0 z-[260] flex items-center justify-center p-4"
                style={MUSIC_TYPE_SCALE}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                onClick={() => setShowPlaylist(false)}
              >
                <m.div
                  key="music-playlist-surface"
                  role="dialog"
                  aria-modal="true"
                  aria-label="播放列表"
                  className={cn(
                    'ptv-modal-surface f1-music-queue',
                    MUSIC_QUEUE_SHELL
                  )}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
                  exit={{ opacity: 0, y: 12, transition: F1_TRANSITIONS.modalExit }}
                  onClick={(e) => e.stopPropagation()}
                >
            <div className={MUSIC_QUEUE_HEAD}>
              <div className="flex items-center gap-2.5">
                <h2 className={MUSIC_QUEUE_TITLE}>播放列表</h2>
                <span className={MUSIC_COUNT}><AnimatedNumber value={Number.isFinite(playlist.length) ? playlist.length : 0} suffix=" 首" /></span>
              </div>
              <div className="flex items-center gap-2">
                {playlist.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearPlayRecords}
                    className={MUSIC_DANGER_BUTTON}
                    title="清空全部"
                  >
                    清空
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPlaylist(false)}
                  className={MUSIC_ICON_BUTTON}
                  title="关闭"
                  aria-label="关闭播放列表"
                >
                  <X className="h-4 w-4" strokeWidth={2} />
                </button>
              </div>
            </div>

            {/* Playlist */}
            <div className={cn(MUSIC_QUEUE_BODY, 'pb-[calc(1rem+env(safe-area-inset-bottom))] md:pb-5')}>
              {playlist.length > 0 ? (
                <DndContext
                  sensors={playlistSensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handlePlaylistDragEnd}
                  modifiers={[restrictToVerticalAxis, restrictToParentElement]}
                >
                  <SortableContext
                    items={playlist.map((song) => song.id)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="flex flex-col">
                      {playlist.map((song, index) => (
                        <SortablePlaylistRow
                          key={song.id}
                          song={song}
                          index={index}
                          isActive={index === playlistIndex}
                          onPlay={() => {
                            setPlaylistIndex(index);
                            playSong(song, -1);
                            setShowPlaylist(false);
                          }}
                          onDelete={() => {
                            void handleRemovePlaylistItem(index);
                          }}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              ) : (
                <MusicEmpty
                  icon={ListMusic}
                  title="播放列表是空的"
                  hint="播放歌曲后会自动进列表。"
                />
              )}
            </div>
          </m.div>
        </m.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Sleep Timer Menu */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {showSleepTimerMenu && (
              <m.div
                key="music-sleep-scrim"
                className="music-theme-portal f1-music-module ptv-modal-scrim fixed inset-0 z-[300] flex items-end justify-center"
                style={MUSIC_TYPE_SCALE}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                onClick={() => setShowSleepTimerMenu(false)}
              >
                <m.div
                  key="music-sleep-surface"
                  role="dialog"
                  aria-modal="true"
                  aria-label="睡眠定时"
                  className="ptv-modal-surface music-sleep-panel flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border-t"
                  initial={{ y: '100%' }}
                  animate={{ y: 0, transition: F1_SPRING.sheet }}
                  exit={{ y: '100%', transition: F1_TRANSITIONS.modalExit }}
                  drag="y"
                  dragControls={sleepTimerDragControls}
                  dragListener={false}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0.04, bottom: 0.45 }}
                  onDragEnd={(_, info) => {
                    if (isSheetDismissed(info)) {
                      setShowSleepTimerMenu(false);
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    className="relative shrink-0 p-4 pt-2.5 border-b border-white/10 select-none cursor-grab active:cursor-grabbing"
                    style={{ touchAction: 'none' }}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest('button, a, input, [role="button"]')) {
                        return;
                      }
                      sleepTimerDragControls.start(e);
                    }}
                  >
                    <div className="mb-2 flex justify-center" aria-hidden="true">
                      <span className="h-1 w-9 rounded-full bg-current opacity-25" />
                    </div>
                    <div className="relative flex items-center justify-center">
                      <h3 className="px-10 text-lg font-bold text-white text-center">睡眠定时</h3>
                      <button
                        type="button"
                        onClick={() => setShowSleepTimerMenu(false)}
                        className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] items-center justify-center rounded-full bg-white/10 text-music-ink-soft dark:text-music-night-ink-soft transition-colors hover:bg-music-card-2 dark:hover:bg-music-night-card-2 hover:text-music-ink dark:hover:text-music-night-ink"
                        title="关闭"
                        aria-label="关闭"
                      >
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                <p className="mt-1 text-center text-xs text-zinc-500">
                  {sleepTimerEndAt ? `剩余 ${formatSleepTimer(sleepTimerRemaining)} 后暂停播放` : '选择倒计时时长，到点后自动暂停'}
                </p>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <div className="p-4 grid grid-cols-2 gap-2">
              {[15, 30, 45, 60, 90, 120].map((minutes) => (
                <button
                  key={minutes}
                  onClick={() => setSleepTimer(minutes)}
                  className="rounded-lg bg-white/5 p-4 text-center text-sm font-medium text-music-ink dark:text-music-night-ink transition-colors hover:bg-music-theme/20 hover:text-music-accent dark:hover:text-music-night-accent"
                >
                  {minutes} 分钟
                </button>
              ))}
            </div>

            <div className="mx-4 mb-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="mb-3 text-center text-sm font-medium text-white">自定义时间</div>
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    label: '小时',
                    value: customSleepHours,
                    ref: sleepHoursPickerRef,
                    onScroll: handleSleepHourScroll,
                    items: Array.from({ length: 13 }, (_, hour) => hour),
                  },
                  {
                    label: '分钟',
                    value: customSleepMinutes,
                    ref: sleepMinutesPickerRef,
                    onScroll: handleSleepMinuteScroll,
                    items: Array.from({ length: 60 }, (_, minute) => minute),
                  },
                ].map((picker) => (
                  <div key={picker.label} className="block">
                    <span className="mb-2 block text-center text-xs text-zinc-500">{picker.label}</span>
                    <div className="relative overflow-hidden rounded-xl border border-white/10 bg-zinc-800/80">
                      <div
                        ref={picker.ref}
                        onScroll={picker.onScroll}
                        className="scrollbar-hide overflow-y-auto overscroll-contain text-white"
                        style={{
                          height: `${sleepPickerHeight}px`,
                          paddingBlock: `${sleepPickerPadding}px`,
                          scrollbarWidth: 'none',
                          msOverflowStyle: 'none',
                          scrollSnapType: 'y mandatory',
                        }}
                      >
                        {picker.items.map((item) => {
                          const isActive = item === picker.value;
                          return (
                            <button
                              key={item}
                              type="button"
                              onClick={() => {
                                if (picker.label === '小时') {
                                  setCustomSleepHours(item);
                                  if (sleepHoursPickerRef.current) {
                                    sleepHoursPickerRef.current.scrollTo({
                                      top: item * sleepPickerItemHeight,
                                      behavior: smoothScrollBehavior(),
                                    });
                                  }
                                } else {
                                  setCustomSleepMinutes(item);
                                  if (sleepMinutesPickerRef.current) {
                                    sleepMinutesPickerRef.current.scrollTo({
                                      top: item * sleepPickerItemHeight,
                                      behavior: smoothScrollBehavior(),
                                    });
                                  }
                                }
                              }}
                              className={`flex w-full items-center justify-center text-sm transition-colors ${
                                isActive ? 'text-music-accent dark:text-music-night-accent' : 'text-zinc-400'
                              }`}
                              style={{ height: `${sleepPickerItemHeight}px`, scrollSnapAlign: 'center' }}
                            >
                              {item.toString().padStart(2, '0')}
                            </button>
                          );
                        })}
                      </div>
                      <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 border-y border-music-theme/40 dark:border-music-night-theme/40 bg-music-theme/10 dark:bg-music-night-theme/10" style={{ height: `${sleepPickerItemHeight}px` }} />
                      <div className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-zinc-900/95 to-transparent" />
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-zinc-900/95 to-transparent" />
                    </div>
                  </div>
                ))}
              </div>
              <ApexButton
                tone="primary"
                size="md"
                pull={false}
                onClick={setCustomSleepTimer}
                className="mt-4 w-full"
                disabled={customSleepHours === 0 && customSleepMinutes === 0}
              >
                {customSleepHours === 0 && customSleepMinutes === 0
                  ? '请选择定时时长'
                  : `设置 ${customSleepHours > 0 ? `${customSleepHours} 小时` : ''}${
                      customSleepMinutes > 0 ? `${customSleepMinutes} 分钟` : ''
                    }后暂停`}
              </ApexButton>
            </div>
              </div>

              <div className="shrink-0 grid grid-cols-2 gap-2 border-t border-white/10 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                <ApexButton
                  tone="surface"
                  size="md"
                  pull={false}
                  onClick={() => setShowSleepTimerMenu(false)}
                  className="w-full"
                >
                  返回
                </ApexButton>
                <ApexButton
                  tone="surface"
                  size="md"
                  pull={false}
                  onClick={cancelSleepTimer}
                  className="w-full"
                  disabled={!sleepTimerEndAt}
                >
                  关闭定时
                </ApexButton>
              </div>
            </m.div>
          </m.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {mounted &&
        createPortal(
          <AnimatePresence>
            {showAudioEffectsMenu && (
              <m.div
                key="music-effects-scrim"
                className="music-theme-portal f1-music-module ptv-modal-scrim fixed inset-0 z-[260] flex items-center justify-center p-4"
                style={MUSIC_TYPE_SCALE}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                onClick={() => setShowAudioEffectsMenu(false)}
              >
                <m.div
                  key="music-effects-surface"
                  role="dialog"
                  aria-modal="true"
                  aria-label="音效与均衡器"
                  className="ptv-modal-surface f1-music-effects relative flex max-h-[85dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
                  exit={{ opacity: 0, y: 12, transition: F1_TRANSITIONS.modalExit }}
                  onClick={(e) => e.stopPropagation()}
                >
              <div className="shrink-0 p-5 border-b border-white/10 flex items-center justify-between"><div><h3 className="text-lg font-bold text-white">均衡器与音效调节</h3></div><button type="button" aria-label="关闭" onClick={() => setShowAudioEffectsMenu(false)} className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-lg text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink hover:bg-music-card-2 dark:hover:bg-music-night-card-2"><span aria-hidden="true">✕</span></button></div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"><div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-8">
              <section><div className="flex items-center justify-between mb-4"><div><h4 className="text-sm font-bold text-white">10 段均衡器</h4></div><label className="flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={equalizerEnabled} onChange={(e) => setEqualizerEnabled(e.target.checked)} className="h-4 w-4 accent-music-accent dark:accent-music-night-accent" />启用 EQ</label></div>
                <div className="rounded-xl border border-white/5 p-4 overflow-x-auto overscroll-x-contain [scrollbar-width:thin]"><div className="min-w-[760px] grid grid-cols-10 gap-3 items-end h-56 sm:h-64">{EQ_BANDS.map((band, index) => (<div key={band.frequency} className="h-full min-w-0 flex flex-col items-center gap-2"><span className="text-[11px] font-mono text-zinc-500"><AnimatedNumber value={Number.isFinite(eqGains[index]) ? eqGains[index] : 0} format={{ minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' }} /></span><div className="flex-1 w-full min-h-0 flex items-center justify-center"><input type="range" min="-12" max="12" step="0.5" value={eqGains[index] || 0} onChange={(e) => { setEqPreset('自定义'); const value = Number(e.target.value); setEqGains(current => current.map((gain, i) => i === index ? value : gain)); }} disabled={!equalizerEnabled} aria-label={`${band.label} 均衡器增益`} className="w-40 sm:w-52 h-5 -rotate-90 accent-music-accent dark:accent-music-night-accent [direction:rtl] disabled:opacity-40" /></div><span className="text-[11px] font-mono text-zinc-400">{band.label}</span></div>))}</div></div>
                <div className="mt-5"><div className="flex items-center justify-between mb-3"><h4 className="text-sm font-bold text-white">预设</h4><button type="button" onClick={() => applyEqPreset('Flat')} className="text-xs text-music-accent dark:text-music-night-accent hover:text-music-accent dark:hover:text-music-night-accent">Flat 重置</button></div><div className="flex flex-wrap gap-2">{Object.keys(EQ_PRESETS).map(name => (<button key={name} type="button" onClick={() => applyEqPreset(name)} className={`px-3 py-1.5 rounded-lg text-xs transition-colors ${eqPreset === name ? 'bg-music-theme/20 dark:bg-music-night-theme/20 text-music-accent dark:text-music-night-accent border border-music-theme/50 dark:border-music-night-theme/50' : 'bg-music-card dark:bg-music-night-card text-music-ink-soft dark:text-music-night-ink-soft border border-white/10 hover:bg-music-card-2 dark:hover:bg-music-night-card-2'}`}>{name}</button>))}</div></div>
              </section>
              <aside className="space-y-5"><section className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><div className="flex items-center justify-between"><div><h4 className="text-sm font-bold text-white">响度增强</h4><p className="text-xs text-zinc-500 mt-1">轻微压缩，增强人声和细节</p></div><input type="checkbox" checked={loudnessEnabled} onChange={(e) => setLoudnessEnabled(e.target.checked)} aria-label="启用响度增强" className="h-4 w-4 accent-music-accent dark:accent-music-night-accent" /></div></section>
                <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><div className="flex items-center justify-between mb-3"><div><h4 className="text-sm font-bold text-white">环境混响音效</h4><p className="text-xs text-zinc-500 mt-1">模拟不同空间的回声效果</p></div><input type="checkbox" checked={reverbEnabled} onChange={(e) => setReverbEnabled(e.target.checked)} aria-label="启用环境混响音效" className="h-4 w-4 accent-music-accent dark:accent-music-night-accent" /></div><div className="flex flex-wrap gap-2">{Object.entries(REVERB_PRESETS).map(([id, preset]) => (<button key={id} type="button" onClick={() => { const selected = id as keyof typeof REVERB_PRESETS; const selectedPreset = REVERB_PRESETS[selected]; setReverbPreset(selected); setReverbEnabled(selected !== 'none'); setReverbMainGain(Math.round(selectedPreset.main * 100)); setReverbMix(Math.min(100, Math.round(selectedPreset.send * 30))); }} className={`rounded-lg border px-2.5 py-1 text-xs ${reverbPreset === id ? 'border-music-theme/50 dark:border-music-night-theme/50 bg-music-theme/20 dark:bg-music-night-theme/20 text-music-accent dark:text-music-night-accent' : 'border-white/10 bg-music-card dark:bg-music-night-card text-music-ink-soft dark:text-music-night-ink-soft hover:bg-music-card-2 dark:hover:bg-music-night-card-2'}`}>{preset.label}</button>))}</div><label className="mt-3 block text-xs text-zinc-400">原始音量 <AnimatedNumber value={Number.isFinite(reverbMainGain) ? reverbMainGain : 0} suffix="%" /><input type="range" min="0" max="150" value={reverbMainGain} onChange={(e) => setReverbMainGain(Number(e.target.value))} disabled={!reverbEnabled} className="mt-2 w-full accent-music-accent dark:accent-music-night-accent disabled:opacity-40" /></label><label className="mt-3 block text-xs text-zinc-400">环境音效 <AnimatedNumber value={Number.isFinite(reverbMix) ? reverbMix : 0} suffix="%" /><input type="range" min="0" max="100" value={reverbMix} onChange={(e) => setReverbMix(Number(e.target.value))} disabled={!reverbEnabled} className="mt-2 w-full accent-music-accent dark:accent-music-night-accent disabled:opacity-40" /></label></section>
                <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><div className="flex items-center justify-between mb-3"><div><h4 className="text-sm font-bold text-white">音调升降调节</h4><p className="text-xs text-zinc-500 mt-1">当前 <AnimatedNumber value={Number.isFinite(pitchRate) ? pitchRate : 1} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} suffix="x" /></p></div><button type="button" onClick={() => setPitchRate(1)} className="text-xs text-music-accent dark:text-music-night-accent">重置</button></div><input type="range" min="0.5" max="1.5" step="0.01" value={pitchRate} onChange={(e) => setPitchRate(Number(e.target.value))} aria-label="音调升降调节" className="w-full accent-music-accent dark:accent-music-night-accent" /><div className="mt-2 flex justify-between text-xs text-zinc-500"><span>低</span><span>原速</span><span>高</span></div></section>
                <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4"><div className="flex items-center justify-between mb-3"><div><h4 className="text-sm font-bold text-white">3D 立体环绕</h4><p className="text-xs text-zinc-500 mt-1">需使用耳机，模拟声源环绕移动</p></div><input type="checkbox" checked={surroundEnabled} onChange={(e) => setSurroundEnabled(e.target.checked)} aria-label="启用 3D 立体环绕" className="h-4 w-4 accent-music-accent dark:accent-music-night-accent" /></div><label className="block text-xs text-zinc-400">旋转速度 <AnimatedNumber value={Number.isFinite(surroundSpeed) ? surroundSpeed : 0} /><input type="range" min="5" max="60" value={surroundSpeed} onChange={(e) => setSurroundSpeed(Number(e.target.value))} disabled={!surroundEnabled} className="mt-2 w-full accent-music-accent dark:accent-music-night-accent disabled:opacity-40" /></label><label className="block mt-3 text-xs text-zinc-400">声场距离 <AnimatedNumber value={Number.isFinite(surroundDistance) ? surroundDistance : 0} /><input type="range" min="1" max="10" value={surroundDistance} onChange={(e) => setSurroundDistance(Number(e.target.value))} disabled={!surroundEnabled} className="mt-2 w-full accent-music-accent dark:accent-music-night-accent disabled:opacity-40" /></label></section>
                <ApexButton tone="primary" size="md" pull={false} onClick={() => setShowAudioEffectsMenu(false)} className="w-full">完成</ApexButton>
              </aside></div></div>
            </m.div>
          </m.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* Quality Selection Menu */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {showQualityMenu && (
              <m.div
                key="music-quality-scrim"
                className="music-theme-portal f1-music-module ptv-modal-scrim fixed inset-0 z-[260] flex items-end justify-center"
                style={MUSIC_TYPE_SCALE}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                onClick={() => setShowQualityMenu(false)}
              >
                <m.div
                  key="music-quality-surface"
                  role="dialog"
                  aria-modal="true"
                  aria-label="音质选择"
                  className="ptv-modal-surface f1-music-quality flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border-t"
                  initial={{ y: '100%' }}
                  animate={{ y: 0, transition: F1_SPRING.sheet }}
                  exit={{ y: '100%', transition: F1_TRANSITIONS.modalExit }}
                  drag="y"
                  dragControls={qualityMenuDragControls}
                  dragListener={false}
                  dragConstraints={{ top: 0, bottom: 0 }}
                  dragElastic={{ top: 0.04, bottom: 0.45 }}
                  onDragEnd={(_, info) => {
                    if (isSheetDismissed(info)) {
                      setShowQualityMenu(false);
                    }
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Header */}
                  <div
                    className="shrink-0 p-4 pt-2.5 border-b border-white/10 select-none cursor-grab active:cursor-grabbing"
                    style={{ touchAction: 'none' }}
                    onPointerDown={(e) => {
                      if ((e.target as HTMLElement).closest('button, a, input, [role="button"]')) {
                        return;
                      }
                      qualityMenuDragControls.start(e);
                    }}
                  >
                    <div className="mb-2 flex justify-center" aria-hidden="true">
                      <span className="h-1 w-9 rounded-full bg-current opacity-25" />
                    </div>
                    <h3 className="text-lg font-bold text-white text-center">选择音质</h3>
                  </div>

              {/* Quality Options */}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 space-y-2">
              <button
                type="button"
                aria-pressed={quality === 'flac24bit'}
                onClick={() => {
                  void handleQualityChange('flac24bit');
                }}
                className={`w-full p-4 rounded-lg flex items-center justify-between transition-colors ${
                  quality === 'flac24bit'
                    ? 'bg-music-theme/20 dark:bg-music-night-theme/20 border border-music-theme/50 dark:border-music-night-theme/50'
                    : 'bg-music-card dark:bg-music-night-card hover:bg-music-card-2 dark:hover:bg-music-night-card-2'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div aria-hidden="true" className={`w-2 h-2 rounded-full ${quality === 'flac24bit' ? 'bg-music-theme dark:bg-music-night-theme' : 'bg-zinc-600'}`} />
                  <div className="text-left">
                    <div className="text-white font-medium">Hi-Res音质 HR</div>
                    <div className="text-xs text-zinc-500">FLAC 24bit</div>
                  </div>
                </div>
                {quality === 'flac24bit' && (
                  <svg aria-hidden="true" className="w-5 h-5 text-music-accent dark:text-music-night-accent" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                aria-pressed={quality === 'flac'}
                onClick={() => {
                  void handleQualityChange('flac');
                }}
                className={`w-full p-4 rounded-lg flex items-center justify-between transition-colors ${
                  quality === 'flac'
                    ? 'bg-music-theme/20 dark:bg-music-night-theme/20 border border-music-theme/50 dark:border-music-night-theme/50'
                    : 'bg-music-card dark:bg-music-night-card hover:bg-music-card-2 dark:hover:bg-music-night-card-2'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div aria-hidden="true" className={`w-2 h-2 rounded-full ${quality === 'flac' ? 'bg-music-theme dark:bg-music-night-theme' : 'bg-zinc-600'}`} />
                  <div className="text-left">
                    <div className="text-white font-medium">无损音质 SQ</div>
                    <div className="text-xs text-zinc-500">FLAC</div>
                  </div>
                </div>
                {quality === 'flac' && (
                  <svg aria-hidden="true" className="w-5 h-5 text-music-accent dark:text-music-night-accent" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                aria-pressed={quality === '320k'}
                onClick={() => {
                  void handleQualityChange('320k');
                }}
                className={`w-full p-4 rounded-lg flex items-center justify-between transition-colors ${
                  quality === '320k'
                    ? 'bg-music-theme/20 dark:bg-music-night-theme/20 border border-music-theme/50 dark:border-music-night-theme/50'
                    : 'bg-music-card dark:bg-music-night-card hover:bg-music-card-2 dark:hover:bg-music-night-card-2'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div aria-hidden="true" className={`w-2 h-2 rounded-full ${quality === '320k' ? 'bg-music-theme dark:bg-music-night-theme' : 'bg-zinc-600'}`} />
                  <div className="text-left">
                    <div className="text-white font-medium">高品质 HQ</div>
                    <div className="text-xs text-zinc-500">320kbps</div>
                  </div>
                </div>
                {quality === '320k' && (
                  <svg aria-hidden="true" className="w-5 h-5 text-music-accent dark:text-music-night-accent" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                aria-pressed={quality === '128k'}
                onClick={() => {
                  void handleQualityChange('128k');
                }}
                className={`w-full p-4 rounded-lg flex items-center justify-between transition-colors ${
                  quality === '128k'
                    ? 'bg-music-theme/20 dark:bg-music-night-theme/20 border border-music-theme/50 dark:border-music-night-theme/50'
                    : 'bg-music-card dark:bg-music-night-card hover:bg-music-card-2 dark:hover:bg-music-night-card-2'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div aria-hidden="true" className={`w-2 h-2 rounded-full ${quality === '128k' ? 'bg-music-theme dark:bg-music-night-theme' : 'bg-zinc-600'}`} />
                  <div className="text-left">
                    <div className="text-white font-medium">标准音质</div>
                    <div className="text-xs text-zinc-500">128kbps</div>
                  </div>
                </div>
                {quality === '128k' && (
                  <svg aria-hidden="true" className="w-5 h-5 text-music-accent dark:text-music-night-accent" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                  </svg>
                )}
              </button>
            </div>

            {/* Cancel Button */}
            <div className="shrink-0 border-t border-white/10 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <button
                type="button"
                onClick={() => setShowQualityMenu(false)}
                className="w-full p-3 rounded-lg bg-music-card dark:bg-music-night-card hover:bg-music-card-2 dark:hover:bg-music-night-card-2 text-music-ink dark:text-music-night-ink transition-colors"
              >
                取消
              </button>
            </div>
          </m.div>
        </m.div>
            )}
          </AnimatePresence>,
          document.body
        )}



      {/* Add to Playlist Modal */}
      <AddToPlaylistModal
        song={songToAddToPlaylist}
        isOpen={showAddToPlaylistModal}
        onClose={() => {
          setShowAddToPlaylistModal(false);
          setSongToAddToPlaylist(null);
        }}
        onSuccess={() => {
          setToast({
            message: '已添加到歌单',
            type: 'success',
            onClose: () => setToast(null),
          });
        }}
        onError={(message) => {
          setToast({
            message,
            type: 'error',
            onClose: () => setToast(null),
          });
        }}
      />

      {/* Toast */}
      {toast && <Toast {...toast} />}

      {/* Confirm Modal */}
      {mounted &&
        createPortal(
          <AnimatePresence>
            {confirmModal.isOpen && (
              <m.div
                key="music-confirm-scrim"
                className="music-theme-portal f1-music-module ptv-modal-scrim fixed inset-0 z-[360] flex items-center justify-center pt-[calc(1rem+env(safe-area-inset-top))] pb-[calc(1rem+env(safe-area-inset-bottom))] pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))]"
                style={MUSIC_TYPE_SCALE}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                onClick={activeConfirmModal.onCancel}
              >
                <m.div
                  key="music-confirm-surface"
                  role="alertdialog"
                  aria-modal="true"
                  aria-label={activeConfirmModal.title || '确认操作'}
                  className="ptv-modal-surface rounded-xl max-w-md w-full border"
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
                  exit={{ opacity: 0, y: 12, transition: F1_TRANSITIONS.modalExit }}
                  onClick={(e) => e.stopPropagation()}
                >
              <div className="p-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-lg font-semibold text-white">
                    {activeConfirmModal.title}
                  </h3>
                  <button
                    type="button"
                    aria-label="关闭"
                    onClick={activeConfirmModal.onCancel}
                    className="min-w-[36px] min-h-[36px] sm:min-w-[40px] sm:min-h-[40px] inline-flex items-center justify-center rounded-lg text-music-muted dark:text-music-night-muted hover:text-music-ink dark:hover:text-music-night-ink transition-colors"
                  >
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>

                <div className="mb-6">
                  <p className="text-sm text-zinc-400">
                    {activeConfirmModal.message}
                  </p>
                </div>

                <div className="flex justify-end gap-3">
                  <ApexButton
                    tone="surface"
                    size="md"
                    pull={false}
                    onClick={activeConfirmModal.onCancel}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    tone="primary"
                    size="md"
                    pull={false}
                    onClick={activeConfirmModal.onConfirm}
                    className="!bg-red-600 hover:!bg-red-700 !text-white"
                  >
                    {activeConfirmModal.confirmText || '确定'}
                  </ApexButton>
                </div>
              </div>
            </m.div>
          </m.div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {/* PiP Lyrics Window */}
      {showPiPLyrics && (
        <LyricsPiPWindow
          currentSong={currentSong}
          lyrics={lyrics}
          currentLyricIndex={currentLyricIndex}
          isPlaying={isPlaying}
          currentTime={currentTime}
          opacity={pipOpacity}
          minimized={pipMinimized}
          onOpacityChange={(opacity) => {
            setPipOpacity(opacity);
            localStorage.setItem('lyricsPiPOpacity', opacity.toString());
          }}
          onMinimizedChange={(minimized) => {
            setPipMinimized(minimized);
            localStorage.setItem('lyricsPiPMinimized', minimized.toString());
          }}
          onLyricSeek={seekToLyric}
          onClose={() => setShowPiPLyrics(false)}
        />
      )}
      </>
    </div>
    </PageLayout>
  );
}
