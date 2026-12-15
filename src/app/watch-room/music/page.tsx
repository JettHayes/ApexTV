'use client';

import { readJsonResponse } from '@/lib/app-error';


import { ArrowLeft, Disc3, FileText, LogOut, Volume2, VolumeX } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';

import { smoothScrollBehavior } from '@/lib/motion';

import { ApexButton } from '@/components/ui/ApexButton';
import { useWatchRoomContext } from '@/components/WatchRoomProvider';
import type { MusicQueueItem, MusicSyncState } from '@/types/watch-room';

interface LyricLine {
  time: number;
  text: string;
  translation?: string;
}

const SPECTRUM_BIN_COUNT = 72;
const SPECTRUM_EDGE_TRIM = 8;
const SPECTRUM_REFERENCE_VOLUME = 10;
const SPECTRUM_MIN_VOLUME = 5;
const SPECTRUM_MAX_REFERENCE_VOLUME = 15;
const SPECTRUM_IDLE_LEVEL = 0.04;

function buildStreamUrl(song: MusicQueueItem, quality: string) {
  const params = new URLSearchParams({
    songId: song.id,
    source: song.platform,
    quality,
    songmid: song.songmid || song.id.split('_').slice(1).join('_'),
    name: song.name,
    artist: song.artist,
  });

  if (song.durationText) params.set('durationText', song.durationText);
  return `/api/music/v2/stream?${params.toString()}`;
}

function parseLyricText(text: string) {
  const map = new Map<number, string>();
  const timestampPattern = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  text.split('\n').forEach((line) => {
    const matches: Array<RegExpExecArray> = [];
    timestampPattern.lastIndex = 0;

    let match: RegExpExecArray | null;
    while ((match = timestampPattern.exec(line)) !== null) {
      matches.push(match);
    }

    if (matches.length === 0) return;
    const content = line.replace(/\[[^\]]+\]/g, '').trim();
    matches.forEach((current) => {
      const min = Number(current[1] || 0);
      const sec = Number(current[2] || 0);
      const ms = Number((current[3] || '0').padEnd(3, '0'));
      map.set(min * 60 + sec + ms / 1000, content);
    });
  });
  return map;
}

function parseLyric(lyricText = '', tlyricText = ''): LyricLine[] {
  const main = parseLyricText(lyricText);
  const trans = parseLyricText(tlyricText);
  const times = Array.from(main.keys());
  trans.forEach((_value, key) => {
    if (!times.includes(key)) times.push(key);
  });
  times.sort((a, b) => a - b);
  return times.map((time) => ({
    time,
    text: main.get(time) || '',
    translation: trans.get(time),
  })).filter((line) => line.text || line.translation);
}

function adjustedTime(state: Pick<MusicSyncState, 'currentTime' | 'updatedAt'>, playing: boolean) {
  if (!playing) return state.currentTime;
  return Math.max(0, state.currentTime + (Date.now() - state.updatedAt) / 1000);
}

function formatTime(time: number) {
  if (!Number.isFinite(time) || time < 0) return '--:--';
  const total = Math.floor(time);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function AudioSpectrumCanvas({
  analyserRef,
  isPlaying,
  compact = false,
  volume = SPECTRUM_REFERENCE_VOLUME,
}: {
  analyserRef: RefObject<AnalyserNode | null>;
  isPlaying: boolean;
  compact?: boolean;
  volume?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const spectrumColor = getComputedStyle(canvas).getPropertyValue('--ptv-action').trim() || '#3291ff';
    const bars = new Float32Array(SPECTRUM_BIN_COUNT);
    bars.fill(SPECTRUM_IDLE_LEVEL);
    let freqData: Uint8Array<ArrayBuffer> | null = null;
    let rafId: number | null = null;
    let lastFrameTime = 0;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.round(rect.width * dpr);
      const height = Math.round(rect.height * dpr);

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, width, height);

      const targetPitch = compact ? 4.2 : 4.6;
      const gap = Math.max(1, Math.round(dpr));
      const count = Math.max(1, Math.floor(rect.width / targetPitch));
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

      ctx.fillStyle = spectrumColor;
      ctx.strokeStyle = spectrumColor;

      const visualVolume = Math.max(SPECTRUM_MIN_VOLUME, volume || SPECTRUM_REFERENCE_VOLUME);
      const visualVolumeScale =
        visualVolume > SPECTRUM_MAX_REFERENCE_VOLUME
          ? Math.sqrt(SPECTRUM_MAX_REFERENCE_VOLUME / visualVolume)
          : SPECTRUM_REFERENCE_VOLUME / visualVolume;

      for (let i = 0; i < count; i++) {
        const q = Math.max(SPECTRUM_IDLE_LEVEL, sampleBar(i)) * scaleBase * visualVolumeScale;
        const cubeCount = Math.max(1, Math.ceil(q / Math.max(1, barWidth * 0.9)));
        const x = i === count - 1 ? width - barWidth : i * (barWidth + gap);

        for (let segment = 0; segment < cubeCount; segment++) {
          const y = height - segment * (cubeHeight + cubeGap);
          ctx.beginPath();
          ctx.roundRect(x, y - cubeHeight, barWidth, cubeHeight, Math.min(2 * dpr, cubeHeight / 2));
          ctx.fill();
        }
      }
    };

    const tick = (now: number) => {
      if (document.hidden || !isPlaying || prefersReducedMotion) {
        rafId = null;
        return;
      }

      // Throttle to ~30fps to avoid competing with glass compositing
      if (now - lastFrameTime >= 33) {
        lastFrameTime = now;
        const analyser = analyserRef.current;
        if (analyser) {
          if (!freqData || freqData.length !== analyser.frequencyBinCount) {
            freqData = new Uint8Array(analyser.frequencyBinCount);
          }
          analyser.getByteFrequencyData(freqData);
          for (let index = 0; index < SPECTRUM_BIN_COUNT; index++) {
            const start = Math.floor((index / SPECTRUM_BIN_COUNT) * freqData.length);
            const end = Math.max(start + 1, Math.floor(((index + 1) / SPECTRUM_BIN_COUNT) * freqData.length));
            let total = 0;
            for (let i = start; i < end; i++) total += freqData[i] || 0;
            bars[index] = Math.max(SPECTRUM_IDLE_LEVEL, Math.min(1, total / Math.max(1, end - start) / 255));
          }
        } else {
          bars.fill(SPECTRUM_IDLE_LEVEL);
        }
        draw();
      }
      rafId = window.requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId !== null || document.hidden || !isPlaying || prefersReducedMotion) return;
      rafId = window.requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      } else {
        startLoop();
      }
    };

    draw();
    startLoop();

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [analyserRef, compact, isPlaying, volume]);

  return (
    <div className={`relative w-full overflow-hidden ${compact ? 'h-6' : 'h-8'}`} aria-hidden="true">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full opacity-50" />
    </div>
  );
}

const VINYL_NEEDLE_SVG = "url('/vinyl-needle.svg')";

function VinylTurntable({ song, isPlaying }: { song: MusicQueueItem; isPlaying: boolean }) {
  return (
    <div className="relative mx-auto mt-12 mb-5 flex h-[280px] w-[280px] items-center justify-center md:mt-16 md:mb-8 lg:h-[340px] lg:w-[340px]">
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
        className="relative flex h-[246px] w-[246px] items-center justify-center overflow-hidden rounded-full lg:h-[300px] lg:w-[300px]"
        style={{
          background: "var(--ptv-vinyl-texture)",
          boxShadow: "var(--ptv-record-shadow)",
          animation: 'music-room-vinyl-spin 20s linear infinite',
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
        <div className="relative z-10 flex h-[158px] w-[158px] items-center justify-center overflow-hidden rounded-full border-[5px] border-black bg-zinc-800 lg:h-[192px] lg:w-[192px]">
          {song.pic ? (
            <img src={song.pic} alt={song.name} className="h-full w-full rounded-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-4xl text-zinc-500">♪</div>
          )}
        </div>
        <div className="absolute z-20 h-3 w-3 rounded-full bg-zinc-950 ring-1 ring-white/30" />
      </div>
    </div>
  );
}

export default function WatchRoomMusicPage() {
  const router = useRouter();
  const watchRoom = useWatchRoomContext();
  const { currentRoom, isOwner, socket, leaveRoom } = watchRoom;
  const audioRef = useRef<HTMLAudioElement>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const mediaSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const lastSongKeyRef = useRef('');
  const volumeRef = useRef(100);
  const playbackRequestIdRef = useRef(0);
  const lyricRequestIdRef = useRef(0);
  const mobileLyricsContainerRef = useRef<HTMLDivElement>(null);
  const desktopLyricsContainerRef = useRef<HTMLDivElement>(null);
  const mobileVolumeControlRef = useRef<HTMLDivElement>(null);
  const desktopVolumeControlRef = useRef<HTMLDivElement>(null);

  const [state, setState] = useState<MusicSyncState | null>(() => (
    currentRoom?.currentState?.type === 'music' ? currentRoom.currentState : null
  ));
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [needsActivation, setNeedsActivation] = useState(true);
  const [volume, setVolume] = useState(100);
  const [isDark, setIsDark] = useState(true);
  const [showVolumeSlider, setShowVolumeSlider] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'cover' | 'lyrics'>('cover');

  useEffect(() => {
    const nextState =
      currentRoom?.roomType === 'music' && currentRoom.currentState?.type === 'music'
        ? currentRoom.currentState
        : null;

    setState((prev) => {
      if (prev === nextState) return prev;
      return nextState;
    });

    if (!nextState) {
      playbackRequestIdRef.current += 1;
      audioRef.current?.pause();
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    setCurrentTime(adjustedTime(nextState, nextState.isPlaying));
    if (Number.isFinite(nextState.song.duration) && nextState.song.duration) {
      setDuration(nextState.song.duration);
    }
  }, [currentRoom?.currentState, currentRoom?.id, currentRoom?.roomType]);

  const currentLyricIndex = useMemo(() => {
    let index = -1;
    for (let i = 0; i < lyrics.length; i++) {
      if (lyrics[i].time <= currentTime) index = i;
      else break;
    }
    return index;
  }, [lyrics, currentTime]);

  useEffect(() => {
    if (currentLyricIndex < 0) return;
    const container = window.innerWidth < 768 ? mobileLyricsContainerRef.current : desktopLyricsContainerRef.current;
    if (!container) return;
    const active = container.querySelector<HTMLElement>(`[data-lyric-index="${currentLyricIndex}"]`);
    if (!active) return;
    active.scrollIntoView({ block: 'center', behavior: smoothScrollBehavior() });
  }, [currentLyricIndex]);

  useEffect(() => {
    if (!currentRoom) {
      router.replace('/watch-room');
      return;
    }
    if (currentRoom.roomType !== 'music' || isOwner) {
      router.replace('/watch-room');
    }
  }, [currentRoom, isOwner, router]);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const syncTheme = () => setIsDark(document.documentElement.classList.contains('dark'));
    syncTheme();

    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent) => {
      if (!showVolumeSlider) return;
      const target = event.target as Node | null;
      if (!target) return;
      const insideMobile = mobileVolumeControlRef.current?.contains(target) ?? false;
      const insideDesktop = desktopVolumeControlRef.current?.contains(target) ?? false;
      if (!insideMobile && !insideDesktop) {
        setShowVolumeSlider(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [showVolumeSlider]);

  useEffect(() => {
    volumeRef.current = volume;
    if (audioRef.current) {
      audioRef.current.volume = volume / 100;
    }
  }, [volume]);

  const ensureAnalyser = async () => {
    const audio = audioRef.current;
    if (!audio || typeof window === 'undefined') return;
    const AudioContextClass = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    if (!audioContextRef.current) audioContextRef.current = new AudioContextClass();
    if (!mediaSourceRef.current) mediaSourceRef.current = audioContextRef.current.createMediaElementSource(audio);
    if (!analyserRef.current) {
      const analyser = audioContextRef.current.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      mediaSourceRef.current.connect(analyser);
      analyser.connect(audioContextRef.current.destination);
      analyserRef.current = analyser;
    }
    if (audioContextRef.current.state === 'suspended') await audioContextRef.current.resume();
  };

  const applyPlaybackState = async (nextState: MusicSyncState) => {
    const audio = audioRef.current;
    if (!audio) return;
    const requestId = ++playbackRequestIdRef.current;

    const key = `${nextState.song.platform}:${nextState.song.id}:${nextState.quality}`;
    if (key !== lastSongKeyRef.current) {
      lastSongKeyRef.current = key;
      const lyricRequestId = ++lyricRequestIdRef.current;
      audio.src = buildStreamUrl(nextState.song, nextState.quality);
      audio.load();
      setLyrics([]);

      fetch('/api/music/v2/lyric', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          song: {
            songId: nextState.song.id,
            source: nextState.song.platform,
            name: nextState.song.name,
            singer: nextState.song.artist,
            songmid: nextState.song.songmid,
          },
        }),
      })
        .then((res) => readJsonResponse<any>(res, "观影室"))
        .then((data) => {
          if (lyricRequestId !== lyricRequestIdRef.current) return;
          if (!data.success) return;
          const lyricText = typeof data.data?.lyric === 'string' ? data.data.lyric : data.data?.lyric?.lyric ?? '';
          const tlyricText = typeof data.data?.tlyric === 'string' ? data.data.tlyric : data.data?.lyric?.tlyric ?? '';
          setLyrics(parseLyric(lyricText, tlyricText));
        })
        .catch(() => undefined);
    }

    if (requestId !== playbackRequestIdRef.current) return;

    const targetTime = adjustedTime(nextState, nextState.isPlaying);
    const seek = () => {
      if (requestId !== playbackRequestIdRef.current) return;
      if (Number.isFinite(targetTime) && Math.abs(audio.currentTime - targetTime) > 0.8) {
        audio.currentTime = Math.min(targetTime, Number.isFinite(audio.duration) ? Math.max(0, audio.duration - 0.25) : targetTime);
      }
    };

    if (audio.readyState >= 1) seek();
    else audio.addEventListener('loadedmetadata', seek, { once: true });

    if (requestId !== playbackRequestIdRef.current) return;

    if (nextState.isPlaying && !needsActivation) {
      await ensureAnalyser();
      if (requestId !== playbackRequestIdRef.current) return;
      try {
        await audio.play();
      } catch {
        if (requestId === playbackRequestIdRef.current) {
          setNeedsActivation(true);
        }
      }
      if (requestId !== playbackRequestIdRef.current || !nextState.isPlaying) {
        audio.pause();
      }
    } else {
      audio.pause();
    }
  };

  useEffect(() => {
    if (!state) return;
    void applyPlaybackState(state);
  }, [state, needsActivation]);

  useEffect(() => {
    if (!socket) return;

    const handleState = (nextState: MusicSyncState) => {
      setState(nextState);
      setCurrentTime(adjustedTime(nextState, nextState.isPlaying));
      if (Number.isFinite(nextState.song.duration) && nextState.song.duration) {
        setDuration(nextState.song.duration);
      }
    };
    socket.on('music:change', handleState);
    socket.on('music:update', handleState);
    socket.on('music:queue', handleState);
    socket.on('music:play', handleState);
    socket.on('music:pause', handleState);
    socket.on('music:seek', handleState);

    return () => {
      socket.off('music:change', handleState);
      socket.off('music:update', handleState);
      socket.off('music:queue', handleState);
      socket.off('music:play', handleState);
      socket.off('music:pause', handleState);
      socket.off('music:seek', handleState);
    };
  }, [socket]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => setCurrentTime(audio.currentTime || 0);
    const onDuration = () => setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('durationchange', onDuration);
    audio.addEventListener('loadedmetadata', onDuration);
    audio.addEventListener('ended', () => audio.pause());

    return () => {
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('durationchange', onDuration);
      audio.removeEventListener('loadedmetadata', onDuration);
    };
  }, []);

  useEffect(() => {
    return () => {
      audioContextRef.current?.close().catch(() => undefined);
    };
  }, []);

  const handleLeaveRoom = () => {
    audioRef.current?.pause();
    leaveRoom();
    router.push('/watch-room');
  };

  const activate = async () => {
    setNeedsActivation(false);
    await ensureAnalyser();
    if (state?.isPlaying) {
      audioRef.current?.play().catch(() => setNeedsActivation(true));
    }
  };

  const progress = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const song = state?.song;
  const nextSong = state?.nextSong || null;
  const themeRootClass = isDark ? 'bg-zinc-950 text-white' : 'bg-white text-zinc-900';
  const showCoverPanel = mobilePanel === 'cover';
  const showLyricsPanel = mobilePanel === 'lyrics';
  const isPlaying = Boolean(state?.isPlaying);
  const lyricActiveClass = isDark
    ? "scale-[1.12] text-apex-accent-on-soft"
    : "scale-[1.12] text-apex-accent-on-soft";
  const lyricNearbyClass = isDark ? 'text-zinc-400' : 'text-zinc-500';
  const lyricIdleClass = isDark ? 'text-zinc-600 opacity-80' : 'text-zinc-500 opacity-80';

  return (
    <main className={`f1-room-music relative min-h-screen overflow-hidden transition-colors ${themeRootClass}`}>
      <style>{`
        @keyframes music-room-vinyl-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
      <audio ref={audioRef} className="hidden" />

      {song?.pic && (
        <img src={song.pic} alt="" className={`absolute inset-0 h-full w-full object-cover blur-3xl ${isDark ? 'opacity-20' : 'opacity-12'}`} />
      )}
      <div className={`absolute inset-0 ${isDark ? 'bg-zinc-950/80' : 'bg-white/75'}`} />

      <section className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col px-5 py-6">
        <header className={`f1-shared-listening-header mb-4 flex flex-wrap items-center justify-between gap-3 text-sm ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>
          <div className="f1-shared-listening-actions flex shrink-0 items-center gap-2">
            <ApexButton
              type="button"
              tone="surface"
              size="sm"
              pull={false}
              onClick={() => router.push('/watch-room')}
              className="rounded-lg"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">返回观影室</span>
              <span className="sm:hidden">返回</span>
            </ApexButton>
            <ApexButton
              type="button"
              tone="surface"
              size="sm"
              pull={false}
              onClick={handleLeaveRoom}
              className="rounded-lg"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              离开房间
            </ApexButton>
          </div>
          <div className="f1-shared-listening-title min-w-0 flex-1">
            <span>一起听</span>
            <h1 title={currentRoom?.name || '音乐房间'}>{currentRoom?.name || '音乐房间'}</h1>
          </div>
        </header>

        {song ? (
          <>
            <div className="md:hidden">
              <div className="mx-auto flex w-full max-w-[430px] flex-col gap-3">
                <div ref={mobileVolumeControlRef} className={`f1-shared-listening-mobile-bar rounded-2xl border px-3 py-3 ${isDark ? 'border-white/10 bg-black/20' : 'border-zinc-200 bg-white/80 shadow-sm'}`}>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setMobilePanel(showCoverPanel ? 'lyrics' : 'cover')}
                      className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 text-left"
                      aria-label={showCoverPanel ? '切换到歌词视图' : '切换到封面视图'}
                    >
                      <div className="h-11 w-11 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-zinc-800">
                        {song.pic ? (
                          <img src={song.pic} alt={song.name} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-base text-zinc-500">♪</div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold">{song.name}</div>
                        <div className={`truncate text-xs ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>{song.artist}</div>
                      </div>
                    </button>
                    <div className="relative shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowVolumeSlider((prev) => !prev)}
                        className={`flex h-11 w-11 items-center justify-center rounded-xl border transition-colors ${
                          isDark
                            ? 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white'
                            : 'border-zinc-200 bg-zinc-100/80 text-zinc-700 hover:bg-zinc-200/80 hover:text-zinc-900'
                        }`}
                        title="调节音量"
                        aria-label="调节音量"
                        aria-expanded={showVolumeSlider}
                      >
                        {volume === 0 ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
                      </button>
                      <div className={`absolute right-0 top-full mt-2 z-30 transition-opacity ${showVolumeSlider ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
                        <div className={`rounded-xl border p-3 shadow-xl ${isDark ? 'border-white/10 bg-zinc-900/95' : 'border-zinc-200 bg-white'}`}>
                          <div className="flex flex-col items-center gap-2">
                            <span className={`text-xs font-mono tabular-nums ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>{volume}%</span>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={volume}
                              onChange={(e) => setVolume(Number(e.target.value))}
                              aria-label="音量大小"
                              className="h-24 w-2 cursor-pointer appearance-none rounded-full accent-[var(--ptv-accent)]"
                              style={{ writingMode: 'vertical-lr', WebkitAppearance: 'slider-vertical' }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="f1-shared-listening-mobile-switch mt-2.5 grid grid-cols-2 gap-2" role="group" aria-label="手机视图切换">
                    <button
                      type="button"
                      aria-pressed={showCoverPanel}
                      onClick={() => setMobilePanel('cover')}
                      className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        showCoverPanel
                          ? 'border-apex-accent bg-apex-selected text-apex-accent'
                          : isDark
                            ? 'border-white/10 bg-white/5 text-zinc-400 hover:text-white'
                            : 'border-zinc-200 bg-zinc-100/70 text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <Disc3 className="h-3.5 w-3.5" aria-hidden="true" />
                      封面
                    </button>
                    <button
                      type="button"
                      aria-pressed={showLyricsPanel}
                      onClick={() => setMobilePanel('lyrics')}
                      className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                        showLyricsPanel
                          ? 'border-apex-accent bg-apex-selected text-apex-accent'
                          : isDark
                            ? 'border-white/10 bg-white/5 text-zinc-400 hover:text-white'
                            : 'border-zinc-200 bg-zinc-100/70 text-zinc-600 hover:text-zinc-900'
                      }`}
                    >
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      歌词
                    </button>
                  </div>
                </div>

                {showCoverPanel ? (
                  <div className={`rounded-2xl border px-4 py-4 ${isDark ? 'border-white/10 bg-black/20' : 'border-zinc-200 bg-white/80 shadow-sm'}`}>
                    <div className="flex flex-col gap-4">
                      <VinylTurntable song={song} isPlaying={isPlaying} />
                      <AudioSpectrumCanvas analyserRef={analyserRef} isPlaying={isPlaying && !needsActivation} compact volume={volume} />
                      <div className="flex items-center gap-2 text-xs tabular-nums">
                        <span className={`w-10 ${isDark ? 'text-zinc-500' : 'text-zinc-600'}`}>{formatTime(currentTime)}</span>
                        <div className={`relative h-1.5 flex-1 overflow-hidden rounded-full ${isDark ? 'bg-white/10' : 'bg-zinc-200'}`}>
                          <div className="h-full rounded-full bg-apex-action" style={{ width: `${progress}%` }} />
                        </div>
                        <span className={`w-10 text-right ${isDark ? 'text-zinc-500' : 'text-zinc-600'}`}>{formatTime(duration)}</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div
                    ref={mobileLyricsContainerRef}
                    className={`rounded-2xl border px-4 py-4 ${isDark ? 'border-white/10 bg-black/20' : 'border-zinc-200 bg-white/80 shadow-sm'}`}
                  >
                    <div className="max-h-[58dvh] overflow-y-auto overflow-x-hidden overscroll-contain px-1">
                      {lyrics.length > 0 ? (
                        <div className="space-y-3">
                          {lyrics.map((line, index) => (
                            <div
                              key={`${line.time}-${index}`}
                              data-lyric-index={index}
                              className={`origin-center text-center text-base md:text-lg transition-[transform,color,opacity] duration-300 ${
                                index === currentLyricIndex
                                  ? lyricActiveClass
                                  : index === currentLyricIndex - 1 || index === currentLyricIndex + 1
                                    ? lyricNearbyClass
                                    : lyricIdleClass
                              }`}
                            >
                              <div>{line.text || '♪'}</div>
                              {line.translation && <div className={`mt-1 text-sm font-normal ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>{line.translation}</div>}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className={`flex min-h-[44dvh] items-center justify-center ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>暂无歌词</div>
                      )}
                    </div>
                    <div className="mt-3">
                      <AudioSpectrumCanvas analyserRef={analyserRef} isPlaying={isPlaying && !needsActivation} compact volume={volume} />
                    </div>
                    <div className="mt-4 flex items-center gap-2 text-xs tabular-nums">
                      <span className={`w-10 ${isDark ? 'text-zinc-500' : 'text-zinc-600'}`}>{formatTime(currentTime)}</span>
                      <div className={`relative h-1.5 flex-1 overflow-hidden rounded-full ${isDark ? 'bg-white/10' : 'bg-zinc-200'}`}>
                        <div className="h-full rounded-full bg-apex-action" style={{ width: `${progress}%` }} />
                      </div>
                      <span className={`w-10 text-right ${isDark ? 'text-zinc-500' : 'text-zinc-600'}`}>{formatTime(duration)}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="f1-shared-listening-stage hidden md:grid flex-1 gap-4">
              <div className="min-w-0">
                <div ref={desktopVolumeControlRef} className={`f1-shared-listening-record rounded-lg border p-4 md:p-6 ${isDark ? 'border-white/10 bg-black/20' : 'border-zinc-200 bg-white/80 shadow-sm'}`}>
                  <div className="relative flex justify-end">
                    <button
                      type="button"
                      onClick={() => setShowVolumeSlider((prev) => !prev)}
                      className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                        isDark
                          ? 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white'
                          : 'border-zinc-200 bg-zinc-100/80 text-zinc-700 hover:bg-zinc-200/80 hover:text-zinc-900'
                      }`}
                      title="调节音量"
                      aria-label="调节音量"
                      aria-expanded={showVolumeSlider}
                    >
                      {volume === 0 ? <VolumeX className="h-4 w-4" aria-hidden="true" /> : <Volume2 className="h-4 w-4" aria-hidden="true" />}
                    </button>
                    <div className={`absolute right-0 top-full mt-2 z-20 transition-opacity ${showVolumeSlider ? 'opacity-100' : 'pointer-events-none opacity-0'}`}>
                      <div className={`rounded-xl border p-3 shadow-xl ${isDark ? 'border-white/10 bg-zinc-900/95' : 'border-zinc-200 bg-white'}`}>
                        <div className="flex flex-col items-center gap-2">
                          <span className={`text-xs font-mono tabular-nums ${isDark ? 'text-zinc-300' : 'text-zinc-700'}`}>{volume}%</span>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={volume}
                            onChange={(e) => setVolume(Number(e.target.value))}
                            aria-label="音量大小"
                            className="h-24 w-2 cursor-pointer appearance-none rounded-full accent-[var(--ptv-accent)]"
                            style={{ writingMode: 'vertical-lr', WebkitAppearance: 'slider-vertical' }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                  <VinylTurntable song={song} isPlaying={isPlaying} />
                  <AudioSpectrumCanvas analyserRef={analyserRef} isPlaying={isPlaying && !needsActivation} compact volume={volume} />
                  <div className="mt-4 text-center">
                    <h2 className="truncate text-xl font-bold md:text-3xl">{song.name}</h2>
                    <p className={`mt-2 truncate text-sm md:text-base ${isDark ? 'text-zinc-400' : 'text-zinc-600'}`}>{song.artist}</p>
                    {nextSong && <p className={`mt-2 truncate text-xs md:text-sm ${isDark ? 'text-zinc-500' : 'text-zinc-600'}`}>下一首：{nextSong.name} - {nextSong.artist}</p>}
                  </div>
                  <div className="mt-5 flex items-center gap-2 text-xs tabular-nums">
                    <span className={`w-10 ${isDark ? 'text-zinc-500' : 'text-zinc-600'}`}>{formatTime(currentTime)}</span>
                    <div className={`relative h-1.5 flex-1 overflow-hidden rounded-full ${isDark ? 'bg-white/10' : 'bg-zinc-200'}`}>
                      <div className="h-full rounded-full bg-apex-action" style={{ width: `${progress}%` }} />
                    </div>
                    <span className={`w-10 text-right ${isDark ? 'text-zinc-500' : 'text-zinc-600'}`}>{formatTime(duration)}</span>
                  </div>
                </div>
              </div>

              <div
                ref={desktopLyricsContainerRef}
                className={`f1-shared-listening-lyrics min-h-0 rounded-lg border p-4 md:block md:h-[70vh] md:overflow-y-auto md:overflow-x-hidden md:p-6 ${isDark ? 'border-white/10 bg-black/20' : 'border-zinc-200 bg-white/80 shadow-sm'}`}
              >
                {lyrics.length > 0 ? (
                  <div className="space-y-4">
                    {lyrics.map((line, index) => (
                      <div
                        key={`${line.time}-${index}`}
                        data-lyric-index={index}
                        className={`origin-center text-center text-base md:text-lg transition-[transform,color,opacity] duration-300 ${
                          index === currentLyricIndex
                            ? lyricActiveClass
                            : index === currentLyricIndex - 1 || index === currentLyricIndex + 1
                              ? lyricNearbyClass
                              : lyricIdleClass
                        }`}
                      >
                        <div>{line.text || '♪'}</div>
                        {line.translation && <div className={`mt-1 text-sm font-normal ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>{line.translation}</div>}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className={`flex h-full min-h-[200px] items-center justify-center ${isDark ? 'text-zinc-500' : 'text-zinc-400'}`}>暂无歌词</div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className={`flex flex-1 items-center justify-center ${isDark ? 'text-zinc-400' : 'text-zinc-500'}`}>等待房主播放音乐</div>
        )}
      </section>

      {needsActivation && song && (
        <div className={`absolute inset-0 z-20 flex items-center justify-center backdrop-blur ${isDark ? 'bg-black/70' : 'bg-white/60'}`}>
          <ApexButton
            type="button"
            tone="primary"
            size="lg"
            pull={false}
            onClick={activate}
            className="rounded-full px-8 shadow-2xl"
          >
            点击加入一起听
          </ApexButton>
        </div>
      )}
    </main>
  );
}
