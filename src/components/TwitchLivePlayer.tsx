'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ApexButton } from '@/components/ui/ApexButton';
import { reportAppError } from '@/lib/app-error';

interface TwitchInstance {
  addEventListener(event: string, callback: () => void): void;
  destroy(): void;
  play(): void;
}
interface TwitchSdk {
  Player: {
    new (
      id: string,
      options: {
        width: string;
        height: string;
        channel: string;
        parent: string[];
        autoplay: boolean;
      }
    ): TwitchInstance;
    READY: string;
    ONLINE: string;
    OFFLINE: string;
    ENDED: string;
    PLAYING: string;
    PLAYBACK_BLOCKED: string;
  };
}
type TwitchWindow = Window & { Twitch?: TwitchSdk };
let sdkPromise: Promise<TwitchSdk> | null = null;

function loadSdk(): Promise<TwitchSdk> {
  const loaded = (window as TwitchWindow).Twitch;
  if (loaded?.Player) return Promise.resolve(loaded);
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise<TwitchSdk>((resolve, reject) => {
    const script = document.createElement('script');
    const cleanup = () => {
      clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
    };
    const fail = () => {
      cleanup();
      script.remove();
      reject(Object.assign(new Error('Twitch 播放器组件加载失败'), { code: 'EMBED_COMPONENT_LOAD_FAILED' }));
    };
    const timer = setTimeout(fail, 10000);
    script.src = 'https://player.twitch.tv/js/embed/v1.js';
    script.async = true;
    script.onload = () => {
      const sdk = (window as TwitchWindow).Twitch;
      if (!sdk?.Player) {
        fail();
        return;
      }
      cleanup();
      resolve(sdk);
    };
    script.onerror = fail;
    document.head.appendChild(script);
  }).catch((error) => {
    sdkPromise = null;
    throw error;
  });
  return sdkPromise;
}

export default function TwitchLivePlayer({
  channel,
  embedUrl,
  title,
  onStatus,
}: {
  channel: string;
  embedUrl: string;
  title: string;
  onStatus: (status: 'live' | 'offline' | 'unknown') => void;
}) {
  const id = 'apex-twitch-' + useId().replace(/:/g, '');
  const playerRef = useRef<TwitchInstance | null>(null);
  const callbackRef = useRef(onStatus);
  callbackRef.current = onStatus;
  const [fallback, setFallback] = useState(false);
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);
  const readyTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    setFallback(false);
    setReady(false);
    setBlocked(false);
    setNotice('');
    readyTimer.current = setTimeout(() => {
      if (cancelled) return;
      setNotice('Twitch 播放器尚未就绪，请确认平台可以访问，或重试加载。');
      reportAppError({ code: 'EMBED_READY_TIMEOUT', message: 'Twitch 官方播放器等待就绪超时' }, '加载 Twitch 播放器', { level: 'warn' });
    }, 20000);
    let player: TwitchInstance | null = null;
    void loadSdk()
      .then((sdk) => {
        if (cancelled) return;
        player = new sdk.Player(id, {
          width: '100%',
          height: '100%',
          channel,
          parent: [window.location.hostname],
          autoplay: true,
        });
        playerRef.current = player;
        const listen = (event: string, callback: () => void) =>
          player!.addEventListener(event, () => {
            if (!cancelled) callback();
          });
        listen(sdk.Player.READY, () => { clearTimeout(readyTimer.current); setReady(true); setNotice(''); });
        listen(sdk.Player.ONLINE, () => callbackRef.current('live'));
        listen(sdk.Player.OFFLINE, () => callbackRef.current('offline'));
        listen(sdk.Player.ENDED, () => callbackRef.current('unknown'));
        listen(sdk.Player.PLAYING, () => {
          clearTimeout(readyTimer.current);
          setReady(true);
          setNotice('');
          setBlocked(false);
          callbackRef.current('live');
        });
        listen(sdk.Player.PLAYBACK_BLOCKED, () => {
          setReady(true);
          setBlocked(true);
        });
      })
      .catch((error) => {
        if (!cancelled) {
          reportAppError(error, '加载 Twitch 播放器', { level: 'warn' });
          try { player?.destroy(); } catch (cause) { reportAppError(cause, '清理 Twitch 播放器', { level: 'warn' }); }
          player = null;
          playerRef.current = null;
          setFallback(true);
          callbackRef.current('unknown');
        }
      });
    return () => {
      cancelled = true;
      clearTimeout(readyTimer.current);
      try { player?.destroy(); } catch (error) { reportAppError(error, '清理 Twitch 播放器', { level: 'warn' }); }
      playerRef.current = null;
    };
  }, [channel, embedUrl, id, attempt]);

  return (
    <div className='relative h-full w-full bg-black'>
      <div key={attempt} id={id} className='h-full w-full' />
      {fallback ? (
        <iframe
          src={embedUrl}
          title={title}
          className='absolute inset-0 h-full w-full border-0'
          allow='autoplay; encrypted-media; fullscreen; picture-in-picture'
          referrerPolicy='strict-origin-when-cross-origin'
          onLoad={() => { clearTimeout(readyTimer.current); setReady(true); setNotice(''); }}
          allowFullScreen
        />
      ) : (
        !ready && !notice && (
          <span className='pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-white'>
            正在连接 Twitch 播放器…
          </span>
        )
      )}
      {blocked && !fallback && (
        <ApexButton
          tone='media'
          size='md'
          pull={false}
          className='absolute bottom-4 left-4 z-10'
          onClick={() => {
            try { playerRef.current?.play(); }
            catch (error) { reportAppError(error, '启动 Twitch 播放'); setNotice('Twitch 暂时未能启动播放，请在官方播放器内再次点击播放。'); }
          }}
        >
          点击开始播放
        </ApexButton>
      )}
      {notice && <div className='ptv-embed-notice' role='status'><p>{notice}</p><ApexButton tone='media' size='sm' pull={false} onClick={() => setAttempt(value => value + 1)}>重试加载</ApexButton></div>}
    </div>
  );
}
