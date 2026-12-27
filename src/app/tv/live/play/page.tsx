'use client';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';


import { AlertTriangle, ArrowLeft, Clock, Heart, Loader2, Maximize, Radio, RotateCcw, Search, Star, Volume2, VolumeX } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';

import { deleteFavorite, isFavorited, saveFavorite } from '@/lib/db.client';
import { resolveLiveUrl, type LiveSource, type LiveChannel, type TVPlayerSourceType } from '@/lib/tv-live-source';

import TVNativeVideo from '@/components/tv/player/TVNativeVideo';
import TVVirtualRemote from '@/components/tv/TVVirtualRemote';
import { ApexButton } from '@/components/ui/ApexButton';

type EpgProgram = { start: string; end: string; title: string };

const TV_LIVE_LAST_CHANNEL_KEY = 'tv_live_last_channel';
const TV_VOLUME_KEY = 'tv_player_volume';
const TV_MUTED_KEY = 'tv_player_muted';
const REMOTE_KEY_DEDUPE_MS = 350;

function loadTVVolumeState() {
  if (typeof window === 'undefined') return { volume: 1, muted: false };

  const savedVolume = localStorage.getItem(TV_VOLUME_KEY);
  const parsedVolume = savedVolume === null ? NaN : Number(savedVolume);
  const volume = Number.isFinite(parsedVolume)
    ? Math.max(0, Math.min(1, parsedVolume))
    : 1;
  const savedMuted = localStorage.getItem(TV_MUTED_KEY);

  return {
    volume,
    muted: savedMuted === null ? volume <= 0 : savedMuted === 'true',
  };
}

function getLogoUrl(logo?: string, source?: string) {
  if (!logo) return '';
  const sourceParam = source ? `&source=${encodeURIComponent(source)}` : '';
  return `/api/proxy/logo?url=${encodeURIComponent(logo)}${sourceParam}`;
}


function TVLivePlayClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const needSource = searchParams.get('source');
  const needChannel = searchParams.get('id');

  const [sources, setSources] = useState<LiveSource[]>([]);
  const [source, setSource] = useState<LiveSource | null>(null);
  const [channels, setChannels] = useState<LiveChannel[]>([]);
  const [channel, setChannel] = useState<LiveChannel | null>(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoType, setVideoType] = useState<TVPlayerSourceType | undefined>();
  const [unsupportedError, setUnsupportedError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showPanel, setShowPanel] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState('');
  const [query, setQuery] = useState('');
  const [digitBuffer, setDigitBuffer] = useState('');
  const [playbackError, setPlaybackError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [favorited, setFavorited] = useState(false);
  const [epgPrograms, setEpgPrograms] = useState<EpgProgram[]>([]);
  const [epgLoading, setEpgLoading] = useState(false);
  const [initialVolumeState] = useState(loadTVVolumeState);
  const [muted, setMuted] = useState(initialVolumeState.muted);
  const [volume, setVolume] = useState(initialVolumeState.volume);
  const [showVolumeHint, setShowVolumeHint] = useState(false);
  const [channelHint, setChannelHint] = useState<{ number: number; name: string } | null>(null);
  const channelButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const digitTimerRef = useRef<number | null>(null);
  const volumeHintTimerRef = useRef<number | null>(null);
  const channelHintTimerRef = useRef<number | null>(null);
  const menuKeyTimeRef = useRef(0);
  const backKeyTimeRef = useRef(0);

  useEffect(() => {
    let alive = true;
    fetch('/api/live/sources')
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) throw new Error('无权限访问电视直播，请先登录或检查权限');
        if (!r.ok) await readJsonResponse(r, "电视端");
        return readJsonResponse<any>(r, "电视端");
      })
      .then((data) => {
        if (!alive) return;
        const list = data.data || [];
        setSources(list);
        const selected = list.find((s: LiveSource) => s.key === needSource) || list[0] || null;
        setSource(selected);
        if (!selected) setLoading(false);
      })
      .catch((err) => {
        setError(formatAppError(reportAppError(err, "电视端"), "电视端"));
        setLoading(false);
      });
    return () => { alive = false; };
  }, [needSource]);

  useEffect(() => {
    if (!source) return;
    let alive = true;
    setLoading(true);
    setError('');
    fetch(`/api/live/channels?source=${encodeURIComponent(source.key)}`)
      .then(async (r) => {
        if (r.status === 401 || r.status === 403) throw new Error('无权限访问电视直播，请先登录或检查权限');
        if (!r.ok) await readJsonResponse(r, "电视端");
        return readJsonResponse<any>(r, "电视端");
      })
      .then((data) => {
        if (!alive) return;
        const list = (data.data || []).map((item: any) => ({
          id: item.id,
          tvgId: item.tvgId || item.name,
          name: item.name,
          logo: item.logo,
          group: item.group || '其他',
          url: item.url,
        }));
        setChannels(list);
        const selected = list.find((c: LiveChannel) => c.id === needChannel) || list[0] || null;
        setChannel(selected);
        setSelectedGroup(selected?.group || list[0]?.group || '');
      })
      .catch((err) => setError(formatAppError(reportAppError(err, "电视端"), "电视端")))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [source, needChannel]);

  useEffect(() => {
    let alive = true;
    if (!channel) return;
    setVideoUrl('');
    setVideoType(undefined);
    setUnsupportedError('');
    setPlaybackError(false);
    setRetryCount(0);
    resolveLiveUrl(channel.url, source)
      .then(({ url, type }) => {
        if (!alive) return;
        setVideoType(type);
        setVideoUrl(url);
      })
      .catch((err) => {
        if (!alive) return;
        setUnsupportedError(formatAppError(reportAppError(err, "电视端"), "电视端"));
      });
    return () => { alive = false; };
  }, [channel, source]);

  useEffect(() => {
    if (!source || !channel) return;
    isFavorited(`live_${source.key}`, `live_${channel.id}`).then(setFavorited).catch(() => undefined);
  }, [channel, source]);

  useEffect(() => {
    if (!source || !channel?.tvgId) {
      setEpgPrograms([]);
      return;
    }
    let alive = true;
    setEpgLoading(true);
    fetch(`/api/live/epg?source=${encodeURIComponent(source.key)}&tvgId=${encodeURIComponent(channel.tvgId)}`)
      .then((r) => r.ok ? readJsonResponse<any>(r, "电视端") : null)
      .then((data) => {
        if (!alive) return;
        setEpgPrograms((data?.data?.programs || []).slice(0, 12));
      })
      .catch(() => alive && setEpgPrograms([]))
      .finally(() => alive && setEpgLoading(false));
    return () => { alive = false; };
  }, [channel?.tvgId, source]);

  useEffect(() => {
    if (!source || !channel) return;
    try {
      localStorage.setItem(
        TV_LIVE_LAST_CHANNEL_KEY,
        JSON.stringify({
          source: source.key,
          sourceName: source.name,
          id: channel.id,
          title: channel.name,
          group: channel.group || '',
          logo: channel.logo || '',
          updatedAt: Date.now(),
        })
      );
    } catch {
      // ignore storage failures
    }
  }, [channel, source]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(TV_VOLUME_KEY, String(volume));
    localStorage.setItem(TV_MUTED_KEY, String(muted));
  }, [muted, volume]);

  useEffect(() => {
    if (!playbackError || !channel || retryCount >= 3) return;
    const timer = window.setTimeout(() => {
      setRetryCount((value) => value + 1);
      setPlaybackError(false);
      setVideoUrl('');
      setVideoType(undefined);
      setUnsupportedError('');
      resolveLiveUrl(channel.url, source)
        .then(({ url, type }) => {
          setVideoType(type);
          setVideoUrl(url);
        })
        .catch((err) => setUnsupportedError(formatAppError(reportAppError(err, "电视端"), "电视端")));
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [channel, playbackError, retryCount, source]);

  const groups = useMemo(() => Array.from(new Set(channels.map((item) => item.group || '其他'))), [channels]);
  const filteredChannels = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return channels.filter((item) => {
      const groupMatched = (item.group || '其他') === selectedGroup;
      const queryMatched = !keyword || item.name.toLowerCase().includes(keyword) || (item.group || '').toLowerCase().includes(keyword);
      return groupMatched && queryMatched;
    });
  }, [channels, query, selectedGroup]);

  const precheckChannel = async (next: LiveChannel) => {
    if (!source) return;
    try {
      await fetch(`/api/live/precheck?url=${encodeURIComponent(next.url)}&apextv-source=${encodeURIComponent(source.key)}`, { cache: 'no-store' });
    } catch {
      // 预检查失败不阻止切台，播放器错误层会给出重试/换台。
    }
  };

  const switchChannel = (next: LiveChannel, revealControls = true) => {
    precheckChannel(next);
    setChannel(next);
    setSelectedGroup(next.group || '其他');
    if (revealControls) setShowPanel(true);
    const number = channels.findIndex((item) => item.id === next.id) + 1;
    setChannelHint({ number: number > 0 ? number : 1, name: next.name });
    if (channelHintTimerRef.current) window.clearTimeout(channelHintTimerRef.current);
    channelHintTimerRef.current = window.setTimeout(() => setChannelHint(null), 5000);
  };

  const switchSource = (next: LiveSource) => {
    setSource(next);
    setChannel(null);
    setChannels([]);
    setSelectedGroup('');
    setQuery('');
    setShowPanel(true);
    router.replace(`/tv/live/play?source=${encodeURIComponent(next.key)}`);
  };

  const toggleFavorite = async () => {
    if (!source || !channel) return;
    if (favorited) {
      await deleteFavorite(`live_${source.key}`, `live_${channel.id}`);
      setFavorited(false);
    } else {
      await saveFavorite(`live_${source.key}`, `live_${channel.id}`, {
        title: channel.name,
        source_name: source.name,
        year: '',
        cover: getLogoUrl(channel.logo, source.key),
        total_episodes: 1,
        save_time: Date.now(),
        search_title: channel.name,
        origin: 'live',
      });
      setFavorited(true);
    }
  };

  const setVideoVolume = (next: number) => {
    const safe = Math.max(0, Math.min(1, next));
    const video = document.querySelector<HTMLVideoElement>('[data-tv-player-root] video');
    if (video) {
      video.volume = safe;
      video.muted = safe <= 0;
    }
    setVolume(safe);
    setMuted(safe <= 0);
    setShowVolumeHint(true);
    if (volumeHintTimerRef.current) window.clearTimeout(volumeHintTimerRef.current);
    volumeHintTimerRef.current = window.setTimeout(() => setShowVolumeHint(false), 1200);
  };

  const toggleMute = () => {
    const video = document.querySelector<HTMLVideoElement>('[data-tv-player-root] video');
    const next = !muted;
    if (video) video.muted = next;
    setMuted(next);
  };

  const toggleFullscreen = () => {
    const root = document.querySelector<HTMLElement>('[data-tv-player-root]');
    if (!root) return;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
    else root.requestFullscreen?.().catch(() => undefined);
  };

  useEffect(() => {
    if (!videoUrl) return;
    window.requestAnimationFrame(() => {
      const video = document.querySelector<HTMLVideoElement>('[data-tv-player-root] video');
      if (!video) return;
      video.volume = volume;
      video.muted = muted;
    });
  }, [muted, videoUrl, volume]);

  useEffect(() => {
    const togglePanelByRemoteKey = (event: { preventDefault: () => void }) => {
      const now = Date.now();
      if (now - menuKeyTimeRef.current < REMOTE_KEY_DEDUPE_MS) return;
      menuKeyTimeRef.current = now;
      event.preventDefault();
      setShowPanel((value) => !value);
    };

    const onKey = (event: KeyboardEvent) => {
      const isMenuKey =
        event.key === 'ContextMenu' ||
        event.key === 'Menu' ||
        event.key === 'BrowserContextMenu' ||
        event.code === 'ContextMenu' ||
        event.code === 'Menu' ||
        event.keyCode === 93 ||
        event.keyCode === 82;
      if (isMenuKey) {
        event.stopImmediatePropagation();
        togglePanelByRemoteKey(event);
        return;
      }

      if (event.type === 'keyup') return;

      if (/^[0-9]$/.test(event.key) && channels.length) {
        event.preventDefault();
        const nextBuffer = `${digitBuffer}${event.key}`.slice(-4);
        setDigitBuffer(nextBuffer);
        if (digitTimerRef.current) window.clearTimeout(digitTimerRef.current);
        digitTimerRef.current = window.setTimeout(() => {
          const target = Number(nextBuffer);
          const next = channels[target - 1];
          if (next) switchChannel(next);
          setDigitBuffer('');
        }, 850);
      }
      if (event.key === 'Enter') {
        const active = document.activeElement;
        const isControlFocused = active instanceof HTMLElement && Boolean(active.closest('[data-tv-live-control]'));
        if (!showPanel) {
          event.preventDefault();
          event.stopImmediatePropagation();
          setShowPanel(true);
          return;
        }
        if (!isControlFocused) {
          event.preventDefault();
          event.stopImmediatePropagation();
          setShowPanel((v) => !v);
          return;
        }
      }
      if (!showPanel && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const currentIndex = channels.findIndex((item) => item.id === channel?.id);
        if (currentIndex >= 0) {
          const nextIndex = event.key === 'ArrowUp' ? currentIndex - 1 : currentIndex + 1;
          const next = channels[Math.max(0, Math.min(channels.length - 1, nextIndex))];
          if (next && next.id !== channel?.id) switchChannel(next, false);
        }
        return;
      }
      if (!showPanel && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setVideoVolume(volume + (event.key === 'ArrowRight' ? 0.05 : -0.05));
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        const now = Date.now();
        if (showPanel) {
          backKeyTimeRef.current = now;
          setShowPanel(false);
        } else if (now - backKeyTimeRef.current >= 250) {
          router.back();
        }
        return;
      }
      if (event.key === 'PageUp' || event.key === 'PageDown') {
        const currentIndex = channels.findIndex((item) => item.id === channel?.id);
        if (currentIndex >= 0) {
          const nextIndex = event.key === 'PageUp' ? currentIndex - 1 : currentIndex + 1;
          const next = channels[Math.max(0, Math.min(channels.length - 1, nextIndex))];
          if (next) switchChannel(next);
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
    };
  }, [channel?.id, channels, digitBuffer, router, showPanel, source, volume]);

  useEffect(() => {
    if (!showPanel || !channel?.id) return;
    window.requestAnimationFrame(() => {
      channelButtonRefs.current[channel.id]?.focus({ preventScroll: true });
      channelButtonRefs.current[channel.id]?.scrollIntoView({ block: 'center', inline: 'nearest' });
    });
  }, [channel?.id, selectedGroup, showPanel]);

  if (loading) {
    return <main className='fixed inset-0 flex items-center justify-center bg-black text-3xl font-bold text-white'><Loader2 className='mr-4 h-10 w-10 animate-spin text-rose-500' />正在进入电视直播...</main>;
  }

  if (error || !channel) {
    return (
      <main className='fixed inset-0 flex items-center justify-center bg-black p-10 text-center text-white'>
        <section role='alert' className='max-w-3xl rounded-[36px] border border-red-500/40 bg-red-950/50 p-10 shadow-2xl shadow-red-950/40'>
          <AlertTriangle className='mx-auto mb-5 h-16 w-16 text-red-300' />
          <h1 className='text-4xl font-black text-red-100'>{error || '没有可播放频道'}</h1>
          <div className='mt-8 flex justify-center gap-4'>
            <ApexButton
              type='button'
              tone='primary'
              size='lg'
              pull={false}
              onClick={() => window.location.reload()}
              icon={<RotateCcw className='h-7 w-7' aria-hidden='true' />}
              iconPosition='start'
              className='tv-focusable !h-auto rounded-2xl px-7 py-4 text-2xl font-black'
            >
              重试
            </ApexButton>
            <ApexButton
              type='button'
              tone='media'
              size='lg'
              pull={false}
              onClick={() => router.back()}
              className='tv-focusable !h-auto rounded-2xl px-7 py-4 text-2xl font-black'
            >
              返回
            </ApexButton>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main
      data-tv-player-root
      data-tv-controls-open={showPanel ? 'true' : 'false'}
      className='f1-tv-player f1-tv-live-player fixed inset-0 overflow-hidden bg-black text-white'
      onContextMenu={(event) => {
        const now = Date.now();
        if (now - menuKeyTimeRef.current < REMOTE_KEY_DEDUPE_MS) return;
        menuKeyTimeRef.current = now;
        event.preventDefault();
        setShowPanel((value) => !value);
      }}
    >
      {unsupportedError ? (
        <div role='alert' className='flex h-full items-center justify-center bg-black p-10 text-center text-white'>
          <section className='max-w-3xl rounded-[36px] border border-amber-500/40 bg-slate-950/92 p-9 shadow-2xl shadow-black/70'>
            <AlertTriangle className='mx-auto mb-5 h-14 w-14 text-amber-300' />
            <h2 className='text-4xl font-black'>当前直播流格式不支持</h2>
            <p className='mt-3 text-2xl text-slate-300'>{unsupportedError}</p>
            <ApexButton
              type='button'
              tone='media'
              size='lg'
              pull={false}
              onClick={() => setShowPanel(true)}
              className='tv-focusable mt-8 !h-auto rounded-2xl px-7 py-4 text-2xl font-black'
            >
              频道列表
            </ApexButton>
          </section>
        </div>
      ) : videoUrl ? <TVNativeVideo key={`${videoType || 'auto'}:${videoUrl}`} url={videoUrl} sourceType={videoType} poster={getLogoUrl(channel.logo, source?.key)} live title={channel.name} onError={() => setPlaybackError(true)} /> : <div className='flex h-full items-center justify-center text-3xl font-bold'><Loader2 className='mr-4 h-10 w-10 animate-spin text-rose-500' />正在解析直播地址...</div>}

      {playbackError && (
        <div role='alert' className='absolute inset-0 z-30 flex items-center justify-center bg-black/72 p-8 text-white backdrop-blur-sm'>
          <section className='max-w-3xl rounded-[36px] border border-white/10 bg-slate-950/92 p-9 text-center shadow-2xl shadow-black/70'>
            <AlertTriangle className='mx-auto mb-5 h-14 w-14 text-amber-300' />
            <h2 className='text-4xl font-black'>当前频道播放失败</h2>
            <p className='mt-3 text-2xl text-slate-300'>{retryCount < 3 ? `正在自动重连（${retryCount + 1}/3）...` : '可以重试当前频道，或打开频道面板切换频道/直播源。'}</p>
            <div className='mt-8 flex justify-center gap-4'>
              <ApexButton
                type='button'
                tone='primary'
                size='lg'
                pull={false}
                onClick={() => { setPlaybackError(false); setUnsupportedError(''); setVideoUrl(''); setVideoType(undefined); if (channel) resolveLiveUrl(channel.url, source).then(({ url, type }) => { setVideoType(type); setVideoUrl(url); }).catch((err) => setUnsupportedError(formatAppError(reportAppError(err, "电视端"), "电视端"))); }}
                icon={<RotateCcw className='h-7 w-7' aria-hidden='true' />}
                iconPosition='start'
                className='tv-focusable !h-auto rounded-2xl px-7 py-4 text-2xl font-black'
              >
                重试
              </ApexButton>
              <ApexButton
                type='button'
                tone='media'
                size='lg'
                pull={false}
                onClick={() => { setPlaybackError(false); setShowPanel(true); }}
                className='tv-focusable !h-auto rounded-2xl px-7 py-4 text-2xl font-black'
              >
                频道列表
              </ApexButton>
            </div>
          </section>
        </div>
      )}

      <div className={`absolute inset-0 pointer-events-none transition-opacity duration-300 ${showPanel ? 'opacity-100' : 'opacity-0'}`}>
        <div className='absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-black/90 to-transparent' />
        <div className='absolute inset-y-0 left-0 w-[560px] bg-gradient-to-r from-black/90 to-transparent' />
      </div>

      <div className='f1-tv-live-hud pointer-events-none absolute inset-0 flex flex-col gap-3 p-3 sm:gap-4 sm:p-8'>
        <div className={`f1-tv-player-heading flex shrink-0 flex-wrap items-center justify-between gap-3 transition-opacity duration-300 ${showPanel ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'}`}>
          <ApexButton
            type='button'
            tone='media'
            size='lg'
            pull={false}
            onClick={() => { if (showPanel) setShowPanel(false); else router.back(); }}
            data-tv-live-control
            icon={<ArrowLeft className='h-7 w-7' aria-hidden='true' />}
            iconPosition='start'
            className='tv-focusable !h-auto shrink-0 rounded-2xl px-5 py-4 text-2xl font-black'
          >
            返回
          </ApexButton>
          <div className='flex min-w-0 items-center gap-4 rounded-2xl bg-black/70 px-5 py-3 backdrop-blur'>
            {channel.logo ? <img src={getLogoUrl(channel.logo, source?.key)} alt='' className='h-10 w-10 shrink-0 rounded-xl object-contain sm:h-12 sm:w-12' /> : <Radio className='h-9 w-9 shrink-0 text-rose-500' aria-hidden='true' />}
            <div className='min-w-0'><div className='truncate text-2xl font-black sm:text-3xl'>{channel.name}</div><div className='truncate text-base text-slate-300 sm:text-xl'>{source?.name} · {channel.group}</div></div>
          </div>
          <div className='flex shrink-0 items-center gap-2 sm:gap-3'>
            <ApexButton
              type='button'
              tone='media'
              size='lg'
              iconOnly
              pull={false}
              aria-label={muted ? '取消静音' : '静音'}
              onClick={toggleMute}
              data-tv-live-control
              className='tv-focusable !h-auto !w-auto rounded-2xl !p-3.5 sm:!p-4'
            >
              {muted ? <VolumeX className='h-6 w-6 sm:h-7 sm:w-7' aria-hidden='true' /> : <Volume2 className='h-6 w-6 sm:h-7 sm:w-7' aria-hidden='true' />}
            </ApexButton>
            <input aria-label='直播音量' data-tv-live-control type='range' min='0' max='1' step='0.05' value={muted ? 0 : volume} onChange={(e) => setVideoVolume(Number(e.target.value))} className='tv-focusable w-20 accent-rose-600 sm:w-28' />
            <ApexButton
              type='button'
              tone='media'
              size='lg'
              iconOnly
              pull={false}
              aria-label='切换全屏'
              onClick={toggleFullscreen}
              data-tv-live-control
              className='tv-focusable !h-auto !w-auto rounded-2xl !p-3.5 sm:!p-4'
            >
              <Maximize className='h-6 w-6 sm:h-7 sm:w-7' aria-hidden='true' />
            </ApexButton>
            <ApexButton
              type='button'
              tone={favorited ? 'primary' : 'media'}
              size='lg'
              pull={false}
              onClick={toggleFavorite}
              data-tv-live-control
              data-selected={favorited}
              aria-pressed={favorited}
              icon={<Heart className={`h-6 w-6 sm:h-7 sm:w-7 ${favorited ? 'fill-current' : ''}`} aria-hidden='true' />}
              iconPosition='start'
              className='tv-focusable !h-auto rounded-2xl px-4 py-3.5 text-xl font-black sm:px-5 sm:py-4 sm:text-2xl'
            >
              收藏
            </ApexButton>
          </div>
        </div>

        {showPanel && (
          <aside data-tv-live-control className='ptv-content-in f1-tv-channel-panel pointer-events-auto grid min-h-0 flex-1 gap-4 self-start'>
          <header className='f1-tv-channel-heading'><h2>电视直播</h2><span>{filteredChannels.length} 个频道</span></header>
          <div className='f1-tv-channel-filters overflow-y-auto px-2 py-2'>
            {sources.length > 1 && (
              <>
                <h2 className='mb-3 text-2xl font-black'>直播源</h2>
                <div className='mb-5 space-y-3'>
                  {sources.map((item) => (
                    <ApexButton
                      key={item.key}
                      type='button'
                      tone='media'
                      size='md'
                      pull={false}
                      onClick={() => switchSource(item)}
                      data-selected={source?.key === item.key}
                      aria-pressed={source?.key === item.key}
                      className='tv-focusable !h-auto w-full justify-start rounded-2xl px-4 py-4 text-left text-xl font-black'
                    >
                      {item.name}
                    </ApexButton>
                  ))}
                </div>
              </>
            )}
            <h2 className='mb-4 text-2xl font-black'>分类</h2>
            <div className='space-y-3'>
              {groups.map((group) => <button key={group} type='button' onClick={() => setSelectedGroup(group)} data-selected={selectedGroup === group} aria-pressed={selectedGroup === group} className={`tv-focusable w-full cursor-pointer rounded-2xl px-4 py-4 text-left text-xl font-black outline-none ${selectedGroup === group ? 'bg-rose-600' : 'bg-white/10'}`}>{group}</button>)}
            </div>
          </div>
          <div className='f1-tv-channel-content overflow-y-auto px-2 py-2'>
            <h2 className='mb-4 flex items-center gap-2 text-2xl font-black'><Star className='h-6 w-6 text-rose-500' aria-hidden='true' />频道</h2>
            <section className='f1-tv-programme mb-4 p-4'>
              <h3 className='mb-3 flex items-center gap-2 text-xl font-black text-slate-100'><Clock className='h-5 w-5 text-rose-400' aria-hidden='true' />节目单</h3>
              {epgLoading ? <div className='text-lg text-slate-400'>正在加载 EPG...</div> : epgPrograms.length > 0 ? (
                <div className='max-h-36 space-y-2 overflow-y-auto pr-2'>
                  {epgPrograms.map((program, index) => <div key={`${program.start}-${index}`} className='rounded-xl bg-black/25 px-3 py-2 text-base text-slate-200'><span className='mr-2 text-slate-400'>{program.start?.slice(8, 12)}-{program.end?.slice(8, 12)}</span>{program.title}</div>)}
                </div>
              ) : <div className='text-lg text-slate-400'>暂无节目单</div>}
            </section>
            <label className='mb-4 flex h-14 items-center gap-3 rounded-2xl border border-white/10 bg-white/10 px-4 focus-within:border-rose-500'>
              <Search className='h-6 w-6 text-slate-300' aria-hidden='true' />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder='搜索频道' className='tv-focusable h-12 flex-1 bg-transparent text-xl font-bold text-white outline-none placeholder:text-slate-500' />
            </label>
            <div className='f1-tv-channels grid grid-cols-1 gap-3 p-1'>
              {filteredChannels.map((item) => {
                const absoluteIndex = channels.findIndex((c) => c.id === item.id) + 1;
                const playing = item.id === channel.id;
                return (
                  <button
                    key={item.id}
                    type='button'
                    ref={(el) => { channelButtonRefs.current[item.id] = el; }}
                    onClick={() => switchChannel(item)}
                    data-selected={playing}
                    data-playing={playing ? 'true' : undefined}
                    aria-current={playing ? 'true' : undefined}
                    className={`tv-focusable flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl px-4 py-3 text-left text-xl font-black outline-none ${playing ? 'bg-rose-600' : 'bg-white/10'}`}
                  >
                    {item.logo ? <img src={getLogoUrl(item.logo, source?.key)} alt='' className='h-9 w-9 shrink-0 rounded-lg object-contain' /> : <Radio className='h-8 w-8 shrink-0 text-rose-400' aria-hidden='true' />}
                    <span className='min-w-12 shrink-0 text-slate-300'>#{absoluteIndex}</span>
                    <span className='line-clamp-1 min-w-0 flex-1'>{item.name}</span>
                    {playing && (
                      <span className='f1-tv-playing-pill shrink-0'>
                        <span className='f1-tv-playing-dot' aria-hidden='true' />
                        直播中
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>
        )}
      </div>
      {digitBuffer && <div className='absolute right-10 top-32 z-[90] rounded-xl bg-black/75 px-7 py-5 text-5xl font-black text-white shadow-2xl'>频道 {digitBuffer}</div>}
      {channelHint && (
        <div className='absolute right-20 top-24 z-[70] max-w-[520px] rounded-xl bg-black/80 px-7 py-5 text-right text-white shadow-2xl backdrop-blur'>
          <div className='text-2xl font-black text-rose-200'>#{channelHint.number}</div>
          <div className='mt-1 line-clamp-1 text-4xl font-black'>{channelHint.name}</div>
        </div>
      )}
      {showVolumeHint && !showPanel && (
        <div className='absolute right-10 top-1/2 flex -translate-y-1/2 flex-col items-center gap-4 rounded-xl bg-black/80 px-6 py-7 text-3xl font-black text-white shadow-2xl backdrop-blur'>
          {muted || volume <= 0 ? <VolumeX className='h-10 w-10' /> : <Volume2 className='h-10 w-10' />}
          <div className='relative h-56 w-4 overflow-hidden rounded-full bg-white/20'>
            <div className='absolute bottom-0 left-0 right-0 rounded-full bg-rose-600' style={{ height: `${Math.round((muted ? 0 : volume) * 100)}%` }} />
          </div>
          <div className='min-w-16 text-center'>{Math.round((muted ? 0 : volume) * 100)}</div>
        </div>
      )}
      <TVVirtualRemote />
    </main>
  );
}

export default function TVLivePlayPage() {
  return <Suspense fallback={null}><TVLivePlayClient /></Suspense>;
}
