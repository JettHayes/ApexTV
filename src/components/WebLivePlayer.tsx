'use client';

import { useEffect, useRef, useState } from 'react';

import { ApexButton } from '@/components/ui/ApexButton';
import { formatAppError, reportAppError } from '@/lib/app-error';
import { attachTouchTapController } from '@/lib/player-enhancements';
import { webLivePlatformName } from '@/lib/web-live';

export type WebLivePlayerState = 'connecting' | 'playing' | 'buffering' | 'paused' | 'blocked';

export default function WebLivePlayer({
  url,
  type,
  onFailure,
  onPlaying,
  onBuffering,
  managedPlayback = false,
  platform = '',
  onStateChange,
}: {
  url: string;
  type: 'hls' | 'flv';
  onFailure: (message: string, retryable: boolean, code?: string, stage?: string) => void;
  onPlaying?: () => void;
  onBuffering?: () => void;
  managedPlayback?: boolean;
  platform?: string;
  onStateChange?: (state: WebLivePlayerState) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const resumeRef = useRef<() => void>(() => {});
  const [blocked, setBlocked] = useState(false);
  const failureRef = useRef(onFailure);
  failureRef.current = onFailure;
  const playingRef = useRef(onPlaying);
  playingRef.current = onPlaying;
  const bufferingRef = useRef(onBuffering);
  bufferingRef.current = onBuffering;
  const stateRef = useRef(onStateChange);
  stateRef.current = onStateChange;

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !url) return;
    let cancelled = false;
    let reported = false;
    let art: any = null;
    let destroyStream = () => {};
    let video: HTMLVideoElement | null = null;
    let restorePlay = () => {};
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const clearDeadline = () => { clearTimeout(deadline); deadline = undefined; };
    let hasPlayed = false;
    let waitingForClick = false;
    let mediaStage = '加载播放器组件';
    const state = (value: WebLivePlayerState) => {
      if (!cancelled) stateRef.current?.(value);
    };
    setBlocked(false);
    state('connecting');
    const fail = (message: string, retryable: boolean, code?: string, cause?: unknown) => {
      if (!cancelled && !reported) {
        reported = true;
        clearDeadline();
        if (code === 'PLAYBACK_ENDED') {
          if (managedPlayback) reportAppError({ code, message: '直播媒体已停止，正在核实房间开播状态' }, '播放直播 · ' + webLivePlatformName(platform), { level: 'warn' });
          failureRef.current(message, retryable, code, mediaStage);
        } else {
          const error = { code: code || 'MEDIA_PLAYBACK_FAILED', message, status: code?.startsWith('HTTP_') ? Number(code.slice(5)) : undefined, details: [mediaStage, cause instanceof Error ? cause.message : ''].filter(Boolean).join('；'), hint: '请重试当前线路，或手动选择其他格式或线路。' };
          const info = reportAppError(error, managedPlayback ? '播放直播 · ' + webLivePlatformName(platform) : '播放直播');
          failureRef.current(managedPlayback ? info.reason : formatAppError(error, '播放直播'), retryable, info.code, mediaStage);
        }
      }
    };
    // 平台直播只在当前线路内恢复，避免库内重试与页面换线同时运行。
    const armDeadline = () => {
      if (managedPlayback && !waitingForClick && deadline === undefined) deadline = setTimeout(() => {
        fail(hasPlayed ? '当前线路长时间没有返回可播放的数据' : '当前线路连接超时，尚未开始播放', true, 'REQUEST_TIMEOUT');
      }, hasPlayed ? 15000 : 20000);
    };
    const playRejected = (error: unknown) => {
      if (cancelled || reported) return;
      const name = (error as { name?: string })?.name;
      if (name === 'AbortError') return;
      if (name === 'NotAllowedError') {
        waitingForClick = true;
        clearDeadline();
        setBlocked(true);
        state('blocked');
        return;
      }
      fail(name === 'NotSupportedError' ? '当前播放方式无法读取这条直播流，请尝试其他格式或线路' : '直播播放未能启动，请重试当前线路', false, name === 'NotSupportedError' ? 'MEDIA_NOT_SUPPORTED' : 'MEDIA_PLAYBACK_FAILED', error);
    };

    const loadStream = async (element: HTMLVideoElement, streamUrl: string) => {
      if (cancelled) return;
      video = element;
      const originalPlay = element.play;
      const play = async () => {
        if (cancelled || reported) return;
        waitingForClick = false;
        setBlocked(false);
        if (!hasPlayed || element.paused) {
          state('connecting');
          armDeadline();
        }
        try { await originalPlay.call(element); }
        catch (error) { playRejected(error); }
      };
      if (managedPlayback) {
        // 接管本实例所有 play Promise，包括 Artplayer 控件触发的播放。
        element.play = play;
        restorePlay = () => { element.play = originalPlay; };
      }
      resumeRef.current = () => {
        if (cancelled || reported) return;
        waitingForClick = false;
        setBlocked(false);
        state('connecting');
        armDeadline();
        void play();
      };
      armDeadline();
      element.onplaying = () => {
        if (!cancelled && !reported) {
          hasPlayed = true;
          waitingForClick = false;
          clearDeadline();
          setBlocked(false);
          state('playing');
          playingRef.current?.();
        }
      };
      const stopStablePlayback = () => {
        if (cancelled || reported || waitingForClick) return;
        bufferingRef.current?.();
        if (hasPlayed && element.paused) return;
        state(hasPlayed ? 'buffering' : 'connecting');
        armDeadline();
      };
      element.onwaiting = stopStablePlayback;
      element.onstalled = stopStablePlayback;
      element.onpause = () => {
        if (cancelled || reported) return;
        bufferingRef.current?.();
        if (hasPlayed) {
          clearDeadline();
          state('paused');
        }
      };
      element.onended = () =>
        fail('直播已结束，正在检查房间状态', true, 'PLAYBACK_ENDED');
      try {
        if (type === 'hls') {
          mediaStage = '初始化 HLS 播放';
          const nativeHls = !!element.canPlayType('application/vnd.apple.mpegurl');
          const playWithNativeHls = () => {
            mediaStage = '等待浏览器读取 HLS 媒体';
            element.onerror = () => {
              const code = element.error?.code;
              fail(code === 3 ? '浏览器无法解码当前直播数据，请尝试其他格式或线路' : code === 4 ? '当前播放方式无法读取这条直播流，请尝试其他格式或线路' : '当前线路的媒体连接中断，请重试或手动换线', code !== 3 && code !== 4, code === 3 ? 'MEDIA_DECODE_FAILED' : code === 4 ? 'MEDIA_NOT_SUPPORTED' : 'MEDIA_PLAYBACK_FAILED', element.error ? new Error(element.error.message) : undefined);
            };
            element.src = streamUrl;
            void play();
          };
          if (!managedPlayback && nativeHls) {
            playWithNativeHls();
            return;
          }
          const Hls = (await import('hls.js')).default;
          if (cancelled) return;
          if (!Hls.isSupported()) {
            if (nativeHls) { playWithNativeHls(); return; }
            fail('当前浏览器不支持 HLS 播放，请切换线路或浏览器', false, 'MEDIA_NOT_SUPPORTED');
            return;
          }
          const hls = new Hls({ enableWorker: true, lowLatencyMode: true });
          destroyStream = () => hls.destroy();
          let mediaRecoveries = 0;
          hls.on(Hls.Events.ERROR, (_event, data) => {
            if (cancelled || reported) return;
            if (!data.fatal) return;
            if (
              data.type === Hls.ErrorTypes.MEDIA_ERROR &&
              mediaRecoveries++ < 1
            ) {
              armDeadline();
              hls.recoverMediaError();
            } else {
              const status = Number(data.response?.code);
              const networkError = data.type === Hls.ErrorTypes.NETWORK_ERROR;
              const mediaError = data.type === Hls.ErrorTypes.MEDIA_ERROR;
              fail(
                status === 401 || status === 403
                  ? managedPlayback ? '当前线路拒绝了播放请求，请重试获取地址；持续出现时手动换线。' : '播放地址已失效或访问被拒绝'
                  : mediaError ? '直播媒体解码失败' : managedPlayback && !networkError ? '当前直播流无法完成播放初始化，请尝试其他格式或线路' : '直播流连接失败',
                managedPlayback ? networkError : !mediaError,
                status === 401 || status === 403
                  ? managedPlayback ? `HTTP_${status}` : 'HTTP_EXPIRED'
                  : mediaError ? 'MEDIA_DECODE_FAILED' : status >= 400 && status <= 599 ? `HTTP_${status}` : managedPlayback && !networkError ? 'MEDIA_PLAYBACK_FAILED' : 'NETWORK_ERROR',
                data.error
              );
            }
          });
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (!cancelled && !reported) {
              mediaStage = '等待媒体分片';
              void play();
            }
          });
          hls.on(Hls.Events.FRAG_LOADING, () => { mediaStage = '下载媒体分片'; });
          hls.on(Hls.Events.FRAG_LOADED, () => { mediaStage = '解析媒体分片'; });
          hls.on(Hls.Events.FRAG_PARSED, () => { mediaStage = '写入媒体缓冲'; });
          hls.on(Hls.Events.BUFFER_APPENDED, () => { mediaStage = '等待浏览器播放媒体'; });
          mediaStage = '读取 HLS 播放清单';
          hls.loadSource(streamUrl);
          hls.attachMedia(element);
        } else {
          mediaStage = '读取 FLV 直播媒体';
          const flv = (await import('flv.js')).default;
          if (cancelled) return;
          if (!flv.isSupported()) {
            fail('当前浏览器不支持 FLV，请尝试 HLS 线路或其他设备', false, 'MEDIA_NOT_SUPPORTED');
            return;
          }
          const player = flv.createPlayer({
            type: 'flv',
            url: streamUrl,
            isLive: true,
          });
          destroyStream = () => {
            player.unload();
            player.detachMediaElement();
            player.destroy();
          };
          player.on(flv.Events.ERROR, (errorType, detail) => fail(
            errorType === flv.ErrorTypes.MEDIA_ERROR ? '浏览器无法解码当前 FLV 直播，请切换 HLS 格式' : '当前 FLV 线路连接失败，请重试或手动换线',
            errorType !== flv.ErrorTypes.MEDIA_ERROR,
            errorType === flv.ErrorTypes.MEDIA_ERROR ? 'MEDIA_DECODE_FAILED' : 'NETWORK_ERROR',
            new Error(String(detail))
          ));
          player.attachMediaElement(element);
          player.load();
          void play();
        }
      } catch (error) {
        fail('播放器初始化失败，请重试', true, 'PLAYER_INIT_FAILED', error);
      }
    };

    const start = async () => {
      try {
        const Artplayer = (await import('artplayer')).default;
        if (cancelled) return;
        Artplayer.MOBILE_CLICK_PLAY = false;
        Artplayer.MOBILE_DBCLICK_PLAY = true;
        // 静态设置隔离在子类上，不改变其他播放器实例。
        const Player = managedPlayback ? class extends Artplayer {
          static RECONNECT_TIME_MAX = 0;
          static RECONNECT_SLEEP_TIME = 0;
        } : Artplayer;
        art = new Player({
          container,
          url,
          type: type === 'hls' ? 'm3u8' : 'flv',
          isLive: true,
          autoplay: !managedPlayback,
          lang: 'zh-cn',
          fullscreen: true,
          fullscreenWeb: true,
          volume: 0.7,
          muted: false,
          setting: true,
          playsInline: true,
          customType: { m3u8: loadStream, flv: loadStream },
          icons: {
            loading:
              '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50" viewBox="0 0 100 100"><circle cx="50" cy="50" fill="none" stroke="currentColor" stroke-width="4" r="35" stroke-dasharray="164.93361431346415 56.97787143782138"><animateTransform attributeName="transform" type="rotate" repeatCount="indefinite" dur="1s" values="0 50 50;360 50 50" keyTimes="0;1"/></circle></svg>',
          },
        });
        attachTouchTapController(art);
      } catch (error) {
        fail('播放器初始化失败，请重试', true, 'PLAYER_INIT_FAILED', error);
      }
    };
    armDeadline();
    void start();
    return () => {
      cancelled = true;
      clearDeadline();
      resumeRef.current = () => {};
      restorePlay();
      if (video) {
        (video as HTMLVideoElement).onerror = null;
        (video as HTMLVideoElement).onplaying = null;
        (video as HTMLVideoElement).onended = null;
        (video as HTMLVideoElement).onwaiting = null;
        (video as HTMLVideoElement).onstalled = null;
        (video as HTMLVideoElement).onpause = null;
      }
      try { destroyStream(); }
      catch (error) { reportAppError(error, '清理直播媒体连接'); }
      try { art?.destroy(); }
      catch (error) { reportAppError(error, '清理直播播放器'); }
    };
  }, [url, type, managedPlayback, platform]);

  return <div className='ptv-web-live-player relative h-full w-full'>
    <div ref={containerRef} className='h-full w-full bg-black' />
    {blocked && (
      <div className='pointer-events-none absolute inset-0 z-[1000] flex items-center justify-center p-4'>
        <ApexButton
          tone='primary'
          size='lg'
          pull={false}
          className='pointer-events-auto !h-auto max-w-full flex-col !gap-1 !rounded-2xl !px-6 !py-3 text-center whitespace-normal'
          onClick={() => resumeRef.current()}
        >
          <span>点击播放</span>
          <span className='block text-xs font-normal opacity-90'>浏览器需要你确认后才能开始播放</span>
        </ApexButton>
      </div>
    )}
  </div>;
}
