'use client';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';

import {
  AlertTriangle,
  ChevronDown,
  Download,
  ExternalLink,
  Info,
  LayoutGrid,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Play,
  Radio,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { useWebLiveSync } from '@/hooks/useWebLiveSync';
import { useYouTubeLiveRefresh } from '@/hooks/useYouTubeLiveRefresh';
import { useWebLiveRecovery } from '@/hooks/useWebLiveRecovery';
import { motionDuration } from '@/lib/motion';
import { getWebLiveRoomUrl, isManagedWebLivePlatform, webLiveSourceLabel, type WebLivePlayback, type WebLiveRoomInfo, type WebLiveSource, type WebLiveVariant, webLivePlatformName } from '@/lib/web-live';
import { chooseVariant, formatName, qualityName, qualityOptions, resolveVariant, variantFormat, type WebLivePreference } from '@/lib/web-live-variants';

import LiveTabs from '@/components/LiveTabs';
import WebLivePlaybackControls from '@/components/WebLivePlaybackControls';
import LoadingStyle, {
  type LoadingStep,
} from '@/components/LoadingStyle';
import PageLayout from '@/components/PageLayout';
import WebLiveRoomDetails, { WebLiveAvatar } from '@/components/WebLiveRoomInfo';
import WebLivePlayer, { type WebLivePlayerState } from '@/components/WebLivePlayer';
import WebLivePlatformIcon from '@/components/WebLivePlatformIcon';
import TwitchLivePlayer from '@/components/TwitchLivePlayer';
import OfficialLiveFrame from '@/components/OfficialLiveFrame';
import { ApexButton } from '@/components/ui/ApexButton';


/* 初始化加载动画（后台「个性化配置 → 初始化加载样式」可切换旧版/方格/魔法阵）。
 * 款式本身见 components/LoadingStyle。 */
type WebLiveLoadingStepKey = 'loading' | 'fetching' | 'ready';

const WEB_LIVE_LOADING_STEP_META: Record<
  WebLiveLoadingStepKey,
  LoadingStep
> = {
  loading: { label: '加载', icon: <Radio /> },
  fetching: { label: '获取', icon: <Download /> },
  ready: { label: '就绪', icon: <Play /> },
};

const WEB_LIVE_LOADING_STEPS: WebLiveLoadingStepKey[] = [
  'loading',
  'fetching',
  'ready',
];

/* 播放器蒙层只有两步：加载，然后播放 */
const WEB_LIVE_PLAYER_STEPS: LoadingStep[] = [
  { label: '加载', icon: <Loader2 /> },
  { label: '播放', icon: <Play /> },
];

export default function WebLivePage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadingStage, setLoadingStage] = useState<'loading' | 'fetching' | 'ready'>('loading');
  const [loadingMessage, setLoadingMessage] = useState('正在加载直播源...');
  const [sources, setSources] = useState<WebLiveSource[]>([]);
  const [sourcesError, setSourcesError] = useState('');
  const [currentSource, setCurrentSource] = useState<WebLiveSource | null>(null);
  const [playback, setPlayback] = useState<WebLivePlayback | null>(null);
  const [selectedVariant, setSelectedVariant] = useState('');
  const [selectionNotice, setSelectionNotice] = useState('');
  const [showAdvancedPlayback, setShowAdvancedPlayback] = useState(false);
  const preferenceRef = useRef<WebLivePreference | null>(null);
  const stablePlaybackTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const originalVideoUrl = playback?.variants?.find(item => item.id === selectedVariant)?.originalUrl || playback?.originalUrl || '';
  const managedStream = !!currentSource && isManagedWebLivePlatform(currentSource.platform);
  const officialEmbed = currentSource?.platform === 'youtube' || currentSource?.platform === 'twitch';
  const [playerState, setPlayerState] = useState<WebLivePlayerState>('connecting');
  const [streamInfo, setStreamInfo] = useState<WebLiveRoomInfo | null>(null);
  const [isChannelListCollapsed, setIsChannelListCollapsed] = useState(false);
  const [isPanelClosing, setIsPanelClosing] = useState(false);
  const panelCloseTimerRef = useRef<number | null>(null);
  const broadcastWorkspaceRef = useRef<HTMLDivElement | null>(null);
  const [canSplitBroadcast, setCanSplitBroadcast] = useState<boolean | null>(null);

  useEffect(() => () => {
    if (panelCloseTimerRef.current !== null) {
      window.clearTimeout(panelCloseTimerRef.current);
      panelCloseTimerRef.current = null;
    }
  }, []);

  const toggleChannelListCollapsed = () => {
    if (panelCloseTimerRef.current !== null) {
      window.clearTimeout(panelCloseTimerRef.current);
      panelCloseTimerRef.current = null;
    }
    if (isChannelListCollapsed || isPanelClosing) {
      setIsPanelClosing(false);
      setIsChannelListCollapsed(false);
      return;
    }
    const duration = motionDuration(140);
    if (duration <= 0) {
      setIsPanelClosing(false);
      setIsChannelListCollapsed(true);
      return;
    }
    setIsPanelClosing(true);
    panelCloseTimerRef.current = window.setTimeout(() => {
      panelCloseTimerRef.current = null;
      setIsChannelListCollapsed(true);
      setIsPanelClosing(false);
    }, duration);
  };
  const [isVideoLoading, setIsVideoLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [canAutoRetry, setCanAutoRetry] = useState(false);
  const [errorCode, setErrorCode] = useState('');
  const [errorStage, setErrorStage] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<string | null>(null);
  const [isWebLiveEnabled, setIsWebLiveEnabled] = useState<boolean | null>(null);
  const hasAutoLoadedRef = useRef(false); // 防止重复自动加载
  const streamRequestRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const el = broadcastWorkspaceRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateSplit = (width: number) => {
      // Only place right panel (>=320px + 16px gap) beside player when player area keeps >=600px
      const next = width >= 936;
      setCanSplitBroadcast((prev) => (prev === next ? prev : next));
    };
    updateSplit(el.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) updateSplit(entry.contentRect.width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, isWebLiveEnabled]);

  useYouTubeLiveRefresh(currentSource, isVideoLoading, (result) => {
    setPlayback(previous => previous?.embedUrl === result.embedUrl && previous?.liveStatus === result.liveStatus ? previous : result);
    setStreamInfo(result);
    setErrorMessage(null);
    setCanAutoRetry(false);
    setErrorCode('');
  });

  const resetRecovery = useWebLiveRecovery({
    source: currentSource,
    phase: errorMessage ? canAutoRetry && !managedStream ? 'retry' : 'idle' : playback?.liveStatus === 'offline' ? 'waiting' : 'idle',
    paused: isVideoLoading,
    onReady: () => currentSource ? handleSourceClick(currentSource, true) : undefined,
    onOffline: (result) => {
      setPlayback(result);
      setStreamInfo(previous => ({ ...previous, ...result, avatar: result.avatar || previous?.avatar, cover: result.cover || previous?.cover }));
      setErrorMessage(null);
      setCanAutoRetry(false);
      setErrorCode('');
    },
    onError: (message, retryable, code) => {
      setErrorMessage(message);
      setCanAutoRetry(retryable);
      setErrorCode(code || 'NETWORK_ERROR');
    },
    onExhausted: () => {
      setCanAutoRetry(false);
      setErrorMessage('多次重连仍未成功，请检查自定义地址；临时签名地址可能已过期，需要更新。');
    },
  });

  // 观影室同步功能
  const webLiveSync = useWebLiveSync({
    currentSourceKey: currentSource?.key || '',
    currentSourceName: currentSource?.name || '',
    currentSourcePlatform: currentSource?.platform || '',
    currentSourceRoomId: currentSource?.roomId || '',
    onSourceChange: (sourceKey, platform, roomId) => {
      // 房员接收到直播源切换指令
      if (!sources || !Array.isArray(sources)) return;
      const source = sources.find(s => s.key === sourceKey);
      if (source) {
        handleSourceClick(source);
      }
    },
  });

  useEffect(() => {
    const controller = new AbortController();

    if (typeof window !== 'undefined') {
      // 检查网络直播功能是否启用
      const runtimeConfig = (window as any).RUNTIME_CONFIG;
      const enabled = runtimeConfig?.WEB_LIVE_ENABLED ?? false;
      setIsWebLiveEnabled(enabled);

      if (enabled) {
        fetchSources(controller.signal);
      } else {
        setLoading(false);
      }
    }

    return () => {
      controller.abort();
    };
  }, []);

  const fetchSources = async (signal: AbortSignal) => {
    try {
      setLoading(true);
      setLoadingStage('loading');
      setLoadingMessage('正在加载直播源...');
      setSourcesError('');
      const res = await fetch('/api/web-live/sources', { signal });
      setLoadingStage('fetching');
      const data = await readJsonResponse<WebLiveSource[]>(res, '获取直播源');
      if (signal.aborted) return;
      setSources(data);
      setLoadingStage('ready');
    } catch (error) {
      if (!signal.aborted) {
        reportAppError(error, '获取直播源');
        setSourcesError(formatAppError(error, '获取直播源'));
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  };

  // 当 sources 加载完成后，检查 URL 参数并自动加载对应的频道
  useEffect(() => {
    if (!sources || sources.length === 0) return;

    // 直接从 searchParams 读取，而不是从 useState
    const needLoadPlatform = searchParams.get('platform');
    const needLoadRoomId = searchParams.get('roomId');

    if (!needLoadPlatform || !needLoadRoomId) {
      hasAutoLoadedRef.current = false; // 重置标志
      return;
    }

    // 检查是否已经加载了这个频道
    if (currentSource?.platform === needLoadPlatform && currentSource?.roomId === needLoadRoomId) {
      return;
    }

    // 防止重复加载
    if (hasAutoLoadedRef.current) {
      return;
    }

    hasAutoLoadedRef.current = true;

    // 查找匹配的 source
    const foundSource = sources.find(s => s.platform === needLoadPlatform && s.roomId === needLoadRoomId);
    if (foundSource) {
      handleSourceClick(foundSource);
    } else {
      hasAutoLoadedRef.current = false; // 重置标志以便重试
    }
  }, [sources, searchParams]);

  useEffect(() => () => {
    const pending = streamRequestRef.current;
    streamRequestRef.current = null;
    pending?.abort();
    clearTimeout(stablePlaybackTimerRef.current);
  }, []);

  const handleSourceClick = async (source: WebLiveSource, automatic = false) => {
    clearTimeout(stablePlaybackTimerRef.current);
    if (!automatic) {
      resetRecovery();
      if (source.key !== currentSource?.key) preferenceRef.current = null;
    }
    streamRequestRef.current?.abort();
    const controller = new AbortController();
    streamRequestRef.current = controller;
    if (source.key !== currentSource?.key) {
      setPlayback(null);
      setSelectedVariant('');
      setSelectionNotice('');
    }
    setCurrentSource(source);
    setPlayerState('connecting');
    setIsVideoLoading(true);
    setErrorStage('');
    setErrorMessage(null);
    setCanAutoRetry(false);
    setErrorCode('');
    if (!automatic && (!isManagedWebLivePlatform(source.platform) || source.key !== currentSource?.key)) setStreamInfo(null);

    const params = new URLSearchParams(searchParams.toString());
    params.set('platform', source.platform);
    params.set('roomId', source.roomId);
    router.replace(`/web-live?${params.toString()}`);

    try {
      const query = new URLSearchParams({ platform: source.platform, roomId: source.roomId, sourceKey: source.key });
      let response = await fetch(`/api/web-live/stream?${query}`, { signal: controller.signal });
      if (response.status === 404) {
        const refreshed = await fetch('/api/web-live/sources', { signal: controller.signal });
        if (refreshed.ok) {
          const updatedSources: WebLiveSource[] = await refreshed.json();
          if (controller.signal.aborted) return;
          setSources(updatedSources);
          const updated = updatedSources.find((item) => item.key === source.key && !item.disabled);
          if (!updated) throw Object.assign(new Error('直播源已不存在或已停用，请选择其他房间'), { retryable: false, code: 'SOURCE_MISSING' });
          setCurrentSource(updated);
          query.set('platform', updated.platform);
          query.set('roomId', updated.roomId);
          response = await fetch(`/api/web-live/stream?${query}`, { signal: controller.signal });
        }
      }
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw Object.assign(new Error(data.error || '获取直播流失败'), {
        status: response.status,
        upstreamStatus: data.upstreamStatus,
        retryable: data.retryable ?? response.status >= 500,
        code: data.code || 'NETWORK_ERROR',
      });
      const result = data as WebLivePlayback;
      setPlayback(result);
      setStreamInfo(result);
      const variants = result.variants || [];
      const preference = preferenceRef.current;
      let preferredType: 'hls' | 'flv' = 'hls';
      if (!preference && source.platform !== 'bilibili' && isManagedWebLivePlatform(source.platform) && variants.some(item => item.type === 'flv')) {
        try {
          const flv = (await import('flv.js')).default;
          if (flv.isSupported()) preferredType = 'flv';
        } catch (error) {
          reportAppError(error, '检查 FLV 播放能力', { level: 'warn' });
        }
        if (controller.signal.aborted) return;
      }
      const resolved = resolveVariant(variants, preference, preferredType);
      const preferred = resolved.selected;
      setSelectedVariant(preferred?.id || '');
      if (isManagedWebLivePlatform(source.platform) && !automatic && preference && preferred && resolved.fallback) {
        reportAppError({ code: 'LINE_UNAVAILABLE', message: '原画质、格式或线路已不在最新返回列表中，等待用户确认新选项。' }, '选择直播播放线路', { level: 'warn' });
        setSelectionNotice('平台返回的线路已更新，尚未自动播放，请确认下方选项后继续。');
        setErrorMessage('原画质、格式或线路已不在最新返回列表中，请选择下方选项后继续播放。');
        setErrorCode('LINE_UNAVAILABLE');
        setErrorStage('确认播放线路');
        return;
      }
      setSelectionNotice(resolved.fallback
        ? '原画质或线路暂不可用，已切换到当前可用选项。' : '');
      if (preferred) preferenceRef.current = { quality: qualityName(preferred), cdn: preferred.cdn, type: preferred.type, format: preferred.format };
    } catch (error) {
      if (!controller.signal.aborted) {
        const failure = error as Error & { retryable?: boolean; code?: string };
        const info = reportAppError(error, '获取直播流');
        setErrorMessage(isManagedWebLivePlatform(source.platform) ? info.reason : formatAppError(error, '获取直播流'));
        setCanAutoRetry(!isManagedWebLivePlatform(source.platform) && failure.retryable !== false);
        setErrorCode(info.code);
        setErrorStage('获取房间播放信息');
      }
    } finally {
      if (!controller.signal.aborted) setIsVideoLoading(false);
    }
  };

  const handlePlaybackFailure = (message: string, retryable: boolean, code = 'NETWORK_ERROR', stage = '') => {
    clearTimeout(stablePlaybackTimerRef.current);
    const customExpired = currentSource?.platform === 'custom' && code === 'HTTP_EXPIRED';
    const customEnded = currentSource?.platform === 'custom' && code === 'PLAYBACK_ENDED';
    setErrorMessage(customExpired ? '自定义播放地址已失效或访问被拒绝，请更新源地址；系统无法替外部源续签。' : customEnded ? '自定义直播源已结束，请检查是否为回放地址或需要更新的临时地址。' : message);
    setCanAutoRetry(!managedStream && retryable && !customExpired && !customEnded);
    setErrorCode(customExpired ? 'CUSTOM_URL_EXPIRED' : code);
    setErrorStage(stage);
    if (managedStream && code === 'PLAYBACK_ENDED' && currentSource) void checkStreamEnded(currentSource);
  };

  // 流结束只核实一次开播状态；仍在开播时交给用户重试，不自动换线路。
  const checkStreamEnded = async (source: WebLiveSource) => {
    streamRequestRef.current?.abort();
    const controller = new AbortController();
    streamRequestRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const query = new URLSearchParams({ platform: source.platform, roomId: source.roomId, sourceKey: source.key, probe: '1' });
      const response = await fetch(`/api/web-live/stream?${query}`, { signal: controller.signal, cache: 'no-store' });
      const result = await readJsonResponse<WebLivePlayback>(response, '确认直播开播状态');
      if (controller.signal.aborted) return;
      if (result.liveStatus === 'offline') {
        setPlayback(previous => previous ? { ...previous, ...result } : result);
        setStreamInfo(previous => ({ ...previous, ...result }));
        setErrorMessage(null);
        setErrorCode('');
      } else setErrorMessage('直播间仍在开播，但当前线路已停止播放，请重试或手动换线。');
    } catch (error) {
      if (streamRequestRef.current !== controller) return;
      if (controller.signal.aborted) {
        setErrorMessage('确认开播状态超时，请手动重试当前线路。');
        setErrorCode('REQUEST_TIMEOUT');
      } else {
        const info = reportAppError(error, '确认直播开播状态');
        setErrorMessage('直播画面已结束，暂时无法确认开播状态，请手动重试。');
        setErrorCode(info.code);
      }
    } finally { clearTimeout(timer); }
  };

  const handlePlaying = () => {
    clearTimeout(stablePlaybackTimerRef.current);
    // 短暂出画面后立即断流不算恢复，连续播放后再重置重试计数。
    stablePlaybackTimerRef.current = setTimeout(() => {
      resetRecovery();
    }, 15000);
    setCanAutoRetry(false);
    setErrorMessage(null);
    setErrorCode('');
    setStreamInfo(previous => ({ ...previous, liveStatus: 'live' }));
  };

  const handleTwitchStatus = (status: 'live' | 'offline' | 'unknown') => {
    setStreamInfo(previous => ({ ...previous, liveStatus: status }));
    setPlayback(previous => previous ? { ...previous, liveStatus: status } : previous);
    setErrorMessage(null);
    setCanAutoRetry(false);
  };

  const getRoomUrl = (source: WebLiveSource) => getWebLiveRoomUrl(source.platform, source.roomId);
  const variant = playback?.variants?.find((item) => item.id === selectedVariant);
  const variants = playback?.variants || [];
  const qualities = qualityOptions(variants);
  const qualityVariants = variant ? variants.filter((item) => qualityName(item) === qualityName(variant)) : [];
  const cdns = Array.from(new Set(qualityVariants.map((item) => item.cdn || '')));
  const protocols = qualityVariants.filter((item) => (item.cdn || '') === (variant?.cdn || ''));
  const protocolTypes = Array.from(new Set(protocols.map((item) => item.type)));
  const alternativeLine = managedStream && variant
    ? qualityVariants.find(item => item.format === variant.format && item.id !== variant.id)
    : undefined;
  const selectVariant = (item: WebLiveVariant | undefined, notice = '') => {
    if (!item) return;
    clearTimeout(stablePlaybackTimerRef.current);
    const pending = streamRequestRef.current;
    streamRequestRef.current = null;
    pending?.abort();
    resetRecovery();
    setIsVideoLoading(false);
    setErrorMessage(null);
    setCanAutoRetry(false);
    setErrorCode('');
    setPlayerState('connecting');
    setSelectionNotice(notice);
    setErrorStage('');
    preferenceRef.current = { quality: qualityName(item), cdn: item.cdn, type: item.type, format: item.format };
    setSelectedVariant(item.id);
  };

  const platforms = Array.from(new Set(sources.map(s => s.platform)));

  // 根据选中的平台筛选房间
  const filteredSources = selectedPlatform
    ? sources.filter(s => s.platform === selectedPlatform)
    : sources;

  // 处理平台点击
  const handlePlatformClick = (platform: string) => {
    setSelectedPlatform(platform);
  };

  // 清除平台筛选
  const clearPlatformFilter = () => {
    setSelectedPlatform(null);
  };

  // 初始化加载样式的步骤模型（说明见文件顶部）
  const activeLiveStepIdx = Math.max(
    0,
    WEB_LIVE_LOADING_STEPS.indexOf(loadingStage)
  );
  // 方格/魔法阵不出现 emoji：阶段语义由描边图标承担，文案只留纯中文
  const plainLoadingMessage = loadingMessage
    .replace(/^[^一-龥]+/, '')
    .replace(/[\s.．。]+$/, '');
  // 蒙层只有个布尔量，没有子阶段可跟，固定停在「加载」这一格
  const playerStepIdx = 0;

  // 如果功能未启用，显示提示
  if (isWebLiveEnabled === false) {
    return (
      <PageLayout activePath='/web-live'>
        <div className='flex items-center justify-center min-h-screen bg-transparent'>
          <div className='text-center max-w-md mx-auto px-6'>
            <div className='relative mb-8'>
              <div className='relative mx-auto w-24 h-24 bg-gradient-to-r from-orange-500 to-red-600 rounded-2xl shadow-2xl flex items-center justify-center transform hover:scale-105 transition-transform duration-300'>
                <AlertTriangle className='w-12 h-12 text-white' />
                <div className='absolute -inset-2 bg-gradient-to-r from-orange-500 to-red-600 rounded-2xl opacity-20 animate-pulse'></div>
              </div>
            </div>

            <div className='space-y-4'>
              <h3 className='text-2xl font-bold text-gray-900 dark:text-gray-100'>功能未启用</h3>
              <div className='bg-orange-50 dark:bg-orange-900/20 border border-orange-200 dark:border-orange-800 rounded-lg p-4'>
                <p className='text-sm text-gray-700 dark:text-gray-300 leading-relaxed'>
                  网络直播功能当前未启用。请联系管理员在管理面板中开启此功能。
                </p>
              </div>
            </div>
          </div>
        </div>
      </PageLayout>
    );
  }

  if (loading) {
    return (
      <PageLayout activePath='/web-live'>
        {/* fixed 铺满视口：main 在移动端有 3rem 顶距和底部安全区，
            用 min-h-screen 会把内容整体压到视口中心偏下 */}
        <div className='mtv-load-overlay fixed inset-0 flex items-center justify-center pointer-events-none'>
          <div className='text-center max-w-md mx-auto px-6'>
            {/* 三种加载款式（旧版那一套各页自备） */}
            <LoadingStyle
              steps={WEB_LIVE_LOADING_STEPS.map(
                (k) => WEB_LIVE_LOADING_STEP_META[k]
              )}
              activeStepIdx={activeLiveStepIdx}
              message={plainLoadingMessage}
              legacy={
                <>
                  {/* 动画直播图标 */}
                  <div className='relative mb-8'>
                    <div className="relative mx-auto w-24 h-24 bg-gradient-to-r from-apex-media-panel to-apex-media-high rounded-2xl shadow-2xl flex items-center justify-center transform hover:scale-105 transition-transform duration-300">
                      <div className='text-white text-4xl'>📺</div>
                      {/* 旋转光环 */}
                      <div className="absolute -inset-2 bg-gradient-to-r from-apex-media-panel to-apex-media-high rounded-2xl opacity-20 animate-spin"></div>
                    </div>

                    {/* 浮动粒子效果 */}
                    <div className='absolute top-0 left-0 w-full h-full pointer-events-none'>
                      <div className='absolute top-2 left-2 w-2 h-2 bg-green-400 rounded-full animate-bounce'></div>
                      <div
                        className="absolute top-4 right-4 w-1.5 h-1.5 bg-apex-action rounded-full animate-bounce"
                        style={{ animationDelay: '0.5s' }}
                      ></div>
                      <div
                        className='absolute bottom-3 left-6 w-1 h-1 bg-lime-400 rounded-full animate-bounce'
                        style={{ animationDelay: '1s' }}
                      ></div>
                    </div>
                  </div>

                  {/* 进度指示器 */}
                  <div className='mb-6 w-80 mx-auto'>
                    <div className='flex justify-center space-x-2 mb-4'>
                      <div
                        className={`w-3 h-3 rounded-full transition-all duration-500 ${loadingStage === 'loading' ? 'bg-green-500 scale-125' : 'bg-green-500'}`}
                      ></div>
                      <div
                        className={`w-3 h-3 rounded-full transition-all duration-500 ${loadingStage === 'fetching' ? 'bg-green-500 scale-125' : 'bg-green-500'}`}
                      ></div>
                      <div
                        className={`w-3 h-3 rounded-full transition-all duration-500 ${loadingStage === 'ready' ? 'bg-green-500 scale-125' : 'bg-gray-300'}`}
                      ></div>
                    </div>

                    {/* 进度条 */}
                    <div className='w-full bg-gray-200 dark:bg-gray-700 rounded-full h-2 overflow-hidden'>
                      <div
                        className="h-full bg-gradient-to-r from-apex-media-panel to-apex-media-high rounded-full transition-all duration-1000 ease-out"
                        style={{
                          width: loadingStage === 'loading' ? '33%' : loadingStage === 'fetching' ? '66%' : '100%',
                        }}
                      ></div>
                    </div>
                  </div>

                  {/* 加载消息 */}
                  <div className='space-y-2'>
                    <p className='text-xl font-semibold text-gray-800 dark:text-gray-200 animate-pulse'>
                      {loadingMessage}
                    </p>
                  </div>
                </>
              }
            />
          </div>
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout activePath='/web-live'>
      <div className='ptv-live-page apex-live-content f1-web-live-page'>
        <div className='f1-network-reference-main flex flex-col gap-4'>
        <LiveTabs active='web-live' />
        <header className='f1-broadcast-page-heading flex items-center justify-between gap-4'>
          <div className='flex items-center gap-3 min-w-0 flex-1'>
            <span className='inline-flex items-center gap-1.5 rounded-lg border border-apex-accent/25 bg-apex-selected px-2.5 py-1 text-xs font-semibold tracking-wide text-apex-accent-on-soft flex-shrink-0'>
              <Radio className='h-3.5 w-3.5' />
              <span>直播</span>
            </span>
            <h1 className='flex items-center gap-2 text-base sm:text-lg font-semibold text-apex-text min-w-0 flex-1'>
              <span className='truncate text-apex-muted font-medium'>
                {currentSource ? webLivePlatformName(currentSource.platform) : '网络直播'}
              </span>
              {currentSource?.name && (
                <>
                  <span className='text-apex-line flex-shrink-0' aria-hidden='true'>/</span>
                  <span className='truncate text-apex-text' title={currentSource.name}>
                    {currentSource.name}
                  </span>
                </>
              )}
            </h1>
          </div>

          <div className='f1-broadcast-view-toggle hidden lg:flex flex-shrink-0'>
            <ApexButton
              tone={isChannelListCollapsed || isPanelClosing ? 'primary' : 'surface'}
              size='sm'
              pull={false}
              className='f1-tv-toggle-btn'
              icon={
                isChannelListCollapsed || isPanelClosing ? (
                  <PanelRightOpen aria-hidden='true' />
                ) : (
                  <PanelRightClose aria-hidden='true' />
                )
              }
              iconPosition='start'
              onClick={toggleChannelListCollapsed}
              title={isChannelListCollapsed || isPanelClosing ? '展开房间列表' : '收起房间列表'}
              aria-pressed={!(isChannelListCollapsed || isPanelClosing)}
            >
              {isChannelListCollapsed || isPanelClosing ? '展开列表' : '收起列表'}
            </ApexButton>
          </div>
        </header>

        <div
          ref={broadcastWorkspaceRef}
          className='f1-broadcast-workspace'
          data-broadcast-split={canSplitBroadcast === null ? undefined : canSplitBroadcast ? 'true' : 'false'}
        >

          <div className={`ptv-player-grid f1-network-broadcast-grid ${isChannelListCollapsed ? 'ptv-player-grid-collapsed' : ''}`}>
            <div className='ptv-player-stage'>
              <div className='ptv-player-canvas relative w-full aspect-video' style={currentSource?.platform === 'twitch' ? { minHeight: 300 } : undefined}>
                <div className='bg-black w-full h-full rounded-xl overflow-hidden shadow-lg border border-white/0 dark:border-white/30'>
                  {currentSource?.platform === 'twitch' && playback?.embedUrl ? (
                    <TwitchLivePlayer channel={currentSource.roomId} embedUrl={playback.embedUrl} title={streamInfo?.title || currentSource.name} onStatus={handleTwitchStatus} />
                  ) : playback?.kind === 'embed' && playback.embedUrl ? (
                    <OfficialLiveFrame key={currentSource?.key} url={playback.embedUrl} title={streamInfo?.title || currentSource?.name || '直播'} />
                  ) : playback?.kind === 'stream' && playback.url && playback.liveStatus !== 'offline' && !errorMessage && !isVideoLoading && (
                    <WebLivePlayer url={variant?.url || playback.url} type={variant?.type || playback.type || 'hls'} platform={currentSource?.platform} managedPlayback={managedStream} onStateChange={managedStream ? setPlayerState : undefined} onFailure={handlePlaybackFailure} onPlaying={handlePlaying} onBuffering={() => clearTimeout(stablePlaybackTimerRef.current)} />
                  )}
                </div>

                {playback?.liveStatus === 'offline' && !isVideoLoading && !errorMessage && (
                  <div className='ptv-live-offline absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center'>
                    <Radio className='h-8 w-8' aria-hidden />
                    <h3>直播间当前未开播</h3>
                    <p>开播后会自动连接，无需重新添加直播地址。</p>
                    <ApexButton
                      tone='primary'
                      size='md'
                      pull={false}
                      onClick={() => currentSource && handleSourceClick(currentSource)}
                    >
                      立即检查
                    </ApexButton>
                  </div>
                )}

                {errorMessage && (
                  <div className='ptv-bili-error' role='alert'>
                    <div className='ptv-bili-error-content'>
                      <AlertTriangle aria-hidden='true' />
                      <h3>{errorCode === 'PLATFORM_RESTRICTED' ? '平台限制了当前访问' : errorCode === 'LINE_UNAVAILABLE' ? '请确认播放线路' : errorCode === 'CUSTOM_URL_EXPIRED' ? '播放地址需要更新' : officialEmbed ? '暂时无法连接官方播放器' : '当前线路暂时无法播放'}</h3>
                      <p>{errorMessage}</p>
                      <div className='ptv-bili-error-actions'>
                        <ApexButton
                          tone='primary'
                          size='md'
                          pull={false}
                          onClick={() => errorCode === 'LINE_UNAVAILABLE' && variant ? selectVariant(variant, '已按你的确认播放所选线路。') : currentSource && handleSourceClick(currentSource)}
                        >
                          {errorCode === 'LINE_UNAVAILABLE' ? '播放所选线路' : officialEmbed ? '重新连接' : '重试当前线路'}
                        </ApexButton>
                        {alternativeLine && (
                          <ApexButton
                            tone='media'
                            size='md'
                            pull={false}
                            onClick={() => selectVariant(alternativeLine, '已按你的选择切换线路；不会自动更换画质或线路。')}
                          >
                            尝试其他线路
                          </ApexButton>
                        )}
                      </div>
                      {canAutoRetry && <p>稍后会再次检查，也可以立即重试。</p>}
                      <details className='ptv-bili-diagnostics'>
                        <summary><span>技术详情</span><ChevronDown aria-hidden='true' /></summary>
                        <div className='ptv-bili-diagnostics-body'>
                          <dl>
                            <div><dt>错误代码</dt><dd><code>{errorCode || 'MEDIA_PLAYBACK_FAILED'}</code></dd></div>
                            {variant && <div><dt>播放格式</dt><dd>{formatName(variantFormat(variant))}</dd></div>}
                            {errorStage && <div><dt>处理阶段</dt><dd>{errorStage}</dd></div>}
                          </dl>
                          <p>更多诊断可在浏览器控制台查看，媒体地址已脱敏。</p>
                        </div>
                      </details>
                    </div>
                  </div>
                )}

                {/* 加载蒙层：常驻挂载，靠透明度淡入淡出；隐藏态 invisible 避免阻断硬件解码合成 */}
                <div className={`absolute inset-0 bg-black/[0.88] bg-gradient-to-b from-black/[0.86] to-black/[0.92] rounded-xl overflow-hidden shadow-lg border border-white/0 dark:border-white/30 flex items-center justify-center z-[500] transition-[opacity,visibility] duration-200 ease-[cubic-bezier(.16,1,.3,1)] ${isVideoLoading ? 'opacity-100 visible' : 'opacity-0 invisible pointer-events-none'}`}>
                  {isVideoLoading && (
                    <div className='text-center max-w-md mx-auto px-6'>
                      {/* 三种加载款式（旧版那一套各页自备） */}
                      <LoadingStyle
                        steps={WEB_LIVE_PLAYER_STEPS}
                        activeStepIdx={playerStepIdx}
                        message='加载中'
                        onDark
                        legacy={
                          <>
                            <div className='relative mb-8'>
                              <div className="relative mx-auto w-24 h-24 bg-gradient-to-r from-apex-media-panel to-apex-media-high rounded-2xl shadow-2xl flex items-center justify-center transform hover:scale-105 transition-transform duration-300">
                                <div className='text-white text-4xl'>📺</div>
                                <div className="absolute -inset-2 bg-gradient-to-r from-apex-media-panel to-apex-media-high rounded-2xl opacity-20 animate-spin"></div>
                              </div>
                            </div>
                            <div className='space-y-2'>
                              <p className='text-xl font-semibold text-white animate-pulse'>🔄 加载中...</p>
                            </div>
                          </>
                        }
                      />
                    </div>
                  )}
                </div>
              </div>

              {(currentSource || (playback?.kind === 'stream' && originalVideoUrl && !webLiveSync.isInRoom)) && (
                <div className='f1-tv-channel-bar'>
                  {currentSource && (
                    <WebLiveRoomDetails source={currentSource} info={streamInfo} loading={isVideoLoading} error={!!errorMessage} playerState={managedStream ? playerState : undefined} />
                  )}

                  {/* 外部播放器栏 - 与电视直播保持一致 */}
                  {currentSource && playback?.kind === 'stream' && originalVideoUrl && !webLiveSync.isInRoom && (
                    <div className='f1-ext-player-bar'>
                      <span className='text-[11px] font-medium tracking-wide text-apex-muted flex-shrink-0'>
                        外部播放
                      </span>
                      <div className='f1-ext-player-actions'>
                        {/* 网页打开（主操作） */}
                        <ApexButton
                          tone='surface'
                          size='sm'
                          pull={false}
                          icon={<ExternalLink aria-hidden='true' />}
                          iconPosition='start'
                          onClick={(e) => {
                            e.preventDefault();
                            const roomUrl = getRoomUrl(currentSource);
                            if (roomUrl) {
                              window.open(roomUrl, '_blank');
                            }
                          }}
                          title='在原平台网页打开'
                        >
                          网页打开
                        </ApexButton>

                        <details className='ptv-player-more f1-ext-player-menu'>
                          <summary className='f1-ext-player-summary'>
                            <span>更多播放器</span>
                            <ChevronDown className='f1-ext-player-chevron h-3.5 w-3.5' aria-hidden='true' />
                          </summary>
                          <div className='ptv-player-more-options'>
                            {/* PotPlayer */}
                            <button
                              type='button'
                              onClick={(e) => {
                                e.preventDefault();
                                if (originalVideoUrl) {
                                  window.open(`potplayer://${originalVideoUrl}`, '_blank');
                                }
                              }}
                              className='f1-tv-ext-btn inline-flex items-center gap-1.5 rounded-lg border border-apex-line bg-apex-surface px-2.5 py-1.5 text-xs font-medium text-apex-text transition-colors duration-150 hover:border-apex-accent/50 hover:bg-apex-selected hover:text-apex-accent-on-soft flex-shrink-0'
                              title='PotPlayer'
                            >
                              <img src='/players/potplayer.png' alt='PotPlayer' className='h-3.5 w-3.5 flex-shrink-0' />
                              <span>PotPlayer</span>
                            </button>

                            {/* VLC */}
                            <button
                              type='button'
                              onClick={(e) => {
                                e.preventDefault();
                                if (originalVideoUrl) {
                                  window.open(`vlc://${originalVideoUrl}`, '_blank');
                                }
                              }}
                              className='f1-tv-ext-btn inline-flex items-center gap-1.5 rounded-lg border border-apex-line bg-apex-surface px-2.5 py-1.5 text-xs font-medium text-apex-text transition-colors duration-150 hover:border-apex-accent/50 hover:bg-apex-selected hover:text-apex-accent-on-soft flex-shrink-0'
                              title='VLC'
                            >
                              <img src='/players/vlc.png' alt='VLC' className='h-3.5 w-3.5 flex-shrink-0' />
                              <span>VLC</span>
                            </button>

                            {/* MPV */}
                            <button
                              type='button'
                              onClick={(e) => {
                                e.preventDefault();
                                if (originalVideoUrl) {
                                  window.open(`mpv://${originalVideoUrl}`, '_blank');
                                }
                              }}
                              className='f1-tv-ext-btn inline-flex items-center gap-1.5 rounded-lg border border-apex-line bg-apex-surface px-2.5 py-1.5 text-xs font-medium text-apex-text transition-colors duration-150 hover:border-apex-accent/50 hover:bg-apex-selected hover:text-apex-accent-on-soft flex-shrink-0'
                              title='MPV'
                            >
                              <img src='/players/mpv.png' alt='MPV' className='h-3.5 w-3.5 flex-shrink-0' />
                              <span>MPV</span>
                            </button>

                            {/* MX Player */}
                            <button
                              type='button'
                              onClick={(e) => {
                                e.preventDefault();
                                if (originalVideoUrl) {
                                  window.open(
                                    `intent://${originalVideoUrl}#Intent;package=com.mxtech.videoplayer.ad;S.title=${encodeURIComponent(
                                      currentSource?.name || '直播'
                                    )};end`,
                                    '_blank'
                                  );
                                }
                              }}
                              className='f1-tv-ext-btn inline-flex items-center gap-1.5 rounded-lg border border-apex-line bg-apex-surface px-2.5 py-1.5 text-xs font-medium text-apex-text transition-colors duration-150 hover:border-apex-accent/50 hover:bg-apex-selected hover:text-apex-accent-on-soft flex-shrink-0'
                              title='MX Player'
                            >
                              <img src='/players/mxplayer.png' alt='MX Player' className='h-3.5 w-3.5 flex-shrink-0' />
                              <span>MX Player</span>
                            </button>

                            {/* nPlayer */}
                            <button
                              type='button'
                              onClick={(e) => {
                                e.preventDefault();
                                if (originalVideoUrl) {
                                  window.open(`nplayer-${originalVideoUrl}`, '_blank');
                                }
                              }}
                              className='f1-tv-ext-btn inline-flex items-center gap-1.5 rounded-lg border border-apex-line bg-apex-surface px-2.5 py-1.5 text-xs font-medium text-apex-text transition-colors duration-150 hover:border-apex-accent/50 hover:bg-apex-selected hover:text-apex-accent-on-soft flex-shrink-0'
                              title='nPlayer'
                            >
                              <img src='/players/nplayer.png' alt='nPlayer' className='h-3.5 w-3.5 flex-shrink-0' />
                              <span>nPlayer</span>
                            </button>

                            {/* IINA */}
                            <button
                              type='button'
                              onClick={(e) => {
                                e.preventDefault();
                                if (originalVideoUrl) {
                                  window.open(
                                    `iina://weblink?url=${encodeURIComponent(originalVideoUrl)}`,
                                    '_blank'
                                  );
                                }
                              }}
                              className='f1-tv-ext-btn inline-flex items-center gap-1.5 rounded-lg border border-apex-line bg-apex-surface px-2.5 py-1.5 text-xs font-medium text-apex-text transition-colors duration-150 hover:border-apex-accent/50 hover:bg-apex-selected hover:text-apex-accent-on-soft flex-shrink-0'
                              title='IINA'
                            >
                              <img src='/players/iina.png' alt='IINA' className='h-3.5 w-3.5 flex-shrink-0' />
                              <span>IINA</span>
                            </button>
                          </div>
                        </details>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {playback?.kind === 'stream' && playback.url && playback.liveStatus !== 'offline' && (
                managedStream && variant ? <WebLivePlaybackControls
                  variants={variants}
                  selected={variant}
                  notice={selectionNotice}
                  expanded={showAdvancedPlayback}
                  onExpand={() => setShowAdvancedPlayback(open => !open)}
                  onSelect={selectVariant}
                /> : <section className='ptv-live-settings f1-broadcast-console' aria-label='直播画质与线路'>
                  <div id='network-playback-controls' className='f1-broadcast-console-heading'><h2>播放设置</h2><span>画质与线路</span></div>
                  {variant && (
                    <div className='ptv-live-controls'>
                      <label className='ptv-live-field'>
                        <span>清晰度</span>
                        <span className='ptv-live-select'>
                        <select value={qualityName(variant)} onChange={(event) => {
                          const next = chooseVariant(variants, event.target.value, variant.cdn, variant.type);
                          selectVariant(next, next && (next.cdn !== variant.cdn || next.type !== variant.type) ? '该画质没有当前线路或协议，已选择可用选项。' : '');
                        }}>
                          {qualities.map((quality) => <option key={quality} value={quality}>{quality}</option>)}
                        </select>
                        <ChevronDown aria-hidden='true' />
                        </span>
                      </label>
                      {cdns.length > 1 && <label className='ptv-live-field ptv-live-field--route'>
                        <span>播放线路</span>
                        <span className='ptv-live-select'>
                        <select value={variant.cdn || ''} onChange={(event) => {
                          const next = chooseVariant(qualityVariants.filter((item) => (item.cdn || '') === event.target.value), qualityName(variant), event.target.value || undefined, variant.type);
                          selectVariant(next, next && next.type !== variant.type ? '该线路没有当前协议，已选择可用协议。' : '');
                        }}>
                          {cdns.map((cdn, index) => <option key={cdn} value={cdn}>线路 {index + 1}{cdn === 'AL' ? ' · 阿里云' : cdn === 'TX' ? ' · 腾讯云' : cdn.startsWith('ts-') ? ' · HLS' : cdn.startsWith('fmp4-') ? ' · HLS 备用' : cdn.startsWith('flv-') ? ' · FLV' : ''}</option>)}
                        </select>
                        <ChevronDown aria-hidden='true' />
                        </span>
                      </label>}
                      {protocolTypes.length > 1 && (
                        <ApexButton
                          tone={showAdvancedPlayback ? 'primary' : 'surface'}
                          size='sm'
                          pull={false}
                          className='ptv-live-advanced-toggle'
                          icon={<SlidersHorizontal aria-hidden='true' />}
                          iconPosition='start'
                          aria-expanded={showAdvancedPlayback}
                          aria-controls='web-live-advanced'
                          onClick={() => setShowAdvancedPlayback((open) => !open)}
                        >
                          <span className='inline-flex items-center gap-1'>
                            <span>高级选项</span>
                            <ChevronDown aria-hidden='true' className='ptv-live-disclosure-arrow h-3.5 w-3.5' />
                          </span>
                        </ApexButton>
                      )}
                    </div>
                  )}
                  {variant && protocolTypes.length > 1 && showAdvancedPlayback && (
                    <div id='web-live-advanced' className='ptv-live-advanced ptv-content-in'>
                      <label className='ptv-live-field ptv-live-field--protocol'>
                        <span>播放协议</span>
                        <span className='ptv-live-select'>
                          <select value={variant.type} onChange={(event) => selectVariant(protocols.find((item) => item.type === event.target.value))}>
                            {protocolTypes.map((protocol) => <option key={protocol} value={protocol}>{protocol === 'hls' ? 'HLS · 兼容优先' : 'FLV · 备用协议'}</option>)}
                          </select>
                          <ChevronDown aria-hidden='true' />
                        </span>
                      </label>
                      <p>手机优先选择 HLS；部分移动浏览器无法播放 FLV。</p>
                    </div>
                  )}
                  {selectionNotice && <p className='ptv-live-notice' role='status'><Info aria-hidden='true' />{selectionNotice}</p>}
                  {variant && (
                    <details className='ptv-live-help'>
                      <summary><Info aria-hidden='true' /><span>画质与播放提示</span><ChevronDown aria-hidden='true' className='ptv-live-disclosure-arrow' /></summary>
                      <dl>
                        <div><dt>可选画质</dt><dd>{playback.qualityNote || '当前列表仅显示平台向访客开放的画质。'}</dd></div>
                        {/\d+M/i.test(qualityName(variant)) && <div><dt>码率标识</dt><dd>M 表示平台标注的码率，数值越高，所需带宽越大。</dd></div>}
                        <div><dt>播放卡顿</dt><dd>先降低清晰度；仍不流畅时，再切换播放线路。</dd></div>
                      </dl>
                    </details>
                  )}
                </section>
              )}

            </div>

            <aside
              className='ptv-player-panel f1-room-panel overflow-hidden'
              data-closing={isPanelClosing ? 'true' : undefined}
              aria-label='直播房间列表'
            >
              <div className='flex h-full flex-col overflow-hidden'>
                <div className='flex-shrink-0 border-b border-apex-line bg-apex-panel/70 px-3.5 py-3'>
                  <div className='flex items-center justify-between gap-2'>
                    <h2 className='text-sm font-semibold tracking-tight text-apex-text'>直播房间</h2>
                    <div className='flex items-center gap-1.5'>
                      {selectedPlatform && (
                        <button
                          type='button'
                          onClick={clearPlatformFilter}
                          className='f1-tv-pill-btn inline-flex items-center gap-1 rounded-md border border-apex-line bg-apex-surface px-2 py-0.5 text-[11px] font-medium text-apex-muted transition-colors hover:border-apex-accent/40 hover:bg-apex-selected hover:text-apex-accent-on-soft'
                          title='清除平台筛选'
                        >
                          <X className='h-3 w-3' />
                          <span>重置</span>
                        </button>
                      )}
                      <span className='rounded-md bg-apex-selected px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-apex-accent-on-soft'>
                        {filteredSources.length}
                      </span>
                    </div>
                  </div>
                  <nav className='f1-web-live-platform-tabs mt-2.5' aria-label='直播平台'>
                    <button
                      type='button'
                      aria-pressed={!selectedPlatform}
                      onClick={clearPlatformFilter}
                      disabled={webLiveSync.shouldDisableControls}
                    >
                      <span className='f1-platform-icon inline-flex h-4 w-4 flex-shrink-0 items-center justify-center' aria-hidden='true'>
                        <LayoutGrid className='h-3.5 w-3.5' />
                      </span>
                      <span>全部</span>
                    </button>
                    {platforms.map((platform) => (
                      <button
                        key={platform}
                        type='button'
                        aria-pressed={selectedPlatform === platform}
                        onClick={() => handlePlatformClick(platform)}
                        disabled={webLiveSync.shouldDisableControls}
                      >
                        <WebLivePlatformIcon platform={platform} />
                        <span>{webLivePlatformName(platform)}</span>
                      </button>
                    ))}
                  </nav>
                </div>

                <div id='network-room-list' key={selectedPlatform ?? 'all'} className='ptv-fade-in flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 pb-[max(1rem,env(safe-area-inset-bottom))] space-y-2'>
                  {sourcesError ? (
                    <div role='alert' className='rounded-xl border border-apex-error/30 bg-apex-error/10 p-4 text-sm text-apex-error space-y-3'>
                      <p>{sourcesError}</p>
                      <ApexButton tone='primary' size='sm' pull={false} onClick={() => window.location.reload()}>
                        重试
                      </ApexButton>
                    </div>
                  ) : filteredSources.length > 0 ? (
                    filteredSources.map((source) => {
                      const isActive = source.key === currentSource?.key;
                      return (
                        <button
                          key={source.key}
                          type='button'
                          data-active={isActive ? 'true' : undefined}
                          onClick={() => handleSourceClick(source)}
                          disabled={webLiveSync.shouldDisableControls}
                          aria-pressed={isActive}
                          className={`f1-broadcast-item block w-full rounded-xl border p-2.5 text-left transition-[transform,background-color,color,border-color] duration-150 active:scale-[0.99] ${
                            isActive
                              ? 'border-apex-accent/45 bg-apex-selected/85'
                              : 'border-apex-line/60 bg-apex-panel/60 hover:border-apex-line hover:bg-apex-soft/70'
                          } ${webLiveSync.shouldDisableControls ? 'cursor-not-allowed opacity-50' : ''}`}
                        >
                          <div className='flex items-center gap-3'>
                            <WebLiveAvatar avatar={isActive ? streamInfo?.avatar || source.avatar : source.avatar} cover={isActive ? streamInfo?.cover || source.cover : source.cover} />
                            <div className='flex-1 min-w-0'>
                              <div className='flex items-center justify-between gap-2'>
                                <div className='truncate text-sm font-semibold text-apex-text' title={source.name}>
                                  {source.name}
                                </div>
                                {isActive && (
                                  <span className='flex-shrink-0 rounded-md bg-apex-action px-1.5 py-0.5 text-[10px] font-semibold leading-none text-apex-action-ink'>
                                    播放中
                                  </span>
                                )}
                              </div>
                              <div className='mt-1 truncate text-xs text-apex-muted' title={webLiveSourceLabel(source)}>
                                {webLiveSourceLabel(source)}
                              </div>
                            </div>
                          </div>
                        </button>
                      );
                    })
                  ) : (
                    <div className='flex flex-col items-center justify-center py-12 text-center'>
                      <div className='mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-apex-line bg-apex-soft text-apex-muted'>
                        <Radio className='h-5 w-5' />
                      </div>
                      <p className='text-sm font-semibold text-apex-text'>
                        {selectedPlatform ? '该平台暂无可用房间' : '暂无可用房间'}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </aside>
          </div>
        </div>
        </div>
      </div>
    </PageLayout>
  );
}
