'use client';

import { createAdFilteringHlsLoader } from './hls-ad-filter.client';

const DEFAULT_PLAYBACK_PROBE_TIMEOUT_MS = 5000;

export interface PlaybackProbeOptions {
  url: string;
  type?: 'm3u8';
  useHlsJs: boolean;
  source?: string;
  blockAdEnabled?: boolean;
  customAdFilterCode?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface SmartSwitchProbeProgress {
  completed: number;
  total: number;
  currentName: string;
}

export function withPlaybackProbeTimeout<T>(
  task: (signal: AbortSignal) => Promise<T>,
  timeoutMs = DEFAULT_PLAYBACK_PROBE_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  const cleanup = () => {
    window.clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  };

  try {
    return Promise.resolve(task(controller.signal)).finally(cleanup);
  } catch (error) {
    cleanup();
    return Promise.reject(error);
  }
}

function isHlsUrl(url: string, type?: 'm3u8'): boolean {
  return (
    type === 'm3u8' ||
    /\.m3u8?(?:$|[/?#])/i.test(url) ||
    url.includes('/api/proxy-m3u8') ||
    url.includes('/api/proxy/vod/m3u8')
  );
}

function probeNativeVideoUrl(
  url: string,
  signal?: AbortSignal,
  timeoutMs = DEFAULT_PLAYBACK_PROBE_TIMEOUT_MS
): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted || typeof document === 'undefined') {
      resolve(false);
      return;
    }

    const video = document.createElement('video');
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      video.onloadedmetadata = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // Ignore cleanup errors on detached media elements.
      }
    };

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(ok);
    };

    const onAbort = () => finish(false);
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    signal?.addEventListener('abort', onAbort, { once: true });

    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.onloadedmetadata = () => finish(true);
    video.onerror = () => finish(false);
    video.src = url;
    video.load();
  });
}

export async function probePlaybackUrl(
  options: PlaybackProbeOptions
): Promise<boolean> {
  const {
    url,
    type,
    useHlsJs,
    source = '',
    blockAdEnabled = false,
    customAdFilterCode = '',
    signal,
    timeoutMs = DEFAULT_PLAYBACK_PROBE_TIMEOUT_MS,
  } = options;

  if (!url || signal?.aborted || typeof window === 'undefined') return false;

  if (useHlsJs && isHlsUrl(url, type)) {
    const { default: Hls } = await import('hls.js');
    if (signal?.aborted) return false;
    if (!Hls.isSupported()) {
      return probeNativeVideoUrl(url, signal, timeoutMs);
    }

    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.preload = 'metadata';

      const loadPolicy = {
        default: {
          maxTimeToFirstByteMs: timeoutMs,
          maxLoadTimeMs: timeoutMs,
          timeoutRetry: null,
          errorRetry: null,
        },
      };

      const hls = new Hls({
        enableWorker: false,
        autoStartLoad: true,
        startFragPrefetch: false,
        maxBufferLength: 2,
        maxMaxBufferLength: 4,
        manifestLoadPolicy: loadPolicy,
        playlistLoadPolicy: loadPolicy,
        fragLoadPolicy: loadPolicy,
        keyLoadPolicy: loadPolicy,
        ...(blockAdEnabled
          ? {
              loader: createAdFilteringHlsLoader(
                Hls,
                () => source,
                () => customAdFilterCode
              ),
            }
          : {}),
      });

      let settled = false;
      const onLevelLoaded = (
        _event: unknown,
        data: { details?: { fragments?: unknown[] } }
      ) => {
        if (!data?.details?.fragments?.length) {
          finish(false);
        }
      };

      const onFragLoaded = (
        _event: unknown,
        data: { payload?: { byteLength?: number } }
      ) => {
        const payloadBytes = data?.payload?.byteLength ?? 0;
        if (payloadBytes > 0) {
          finish(true);
        }
      };

      const onError = (_event: unknown, data: { fatal?: boolean }) => {
        if (data?.fatal) {
          finish(false);
        }
      };

      const cleanup = () => {
        window.clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        try {
          hls.off(Hls.Events.LEVEL_LOADED, onLevelLoaded);
          hls.off(Hls.Events.FRAG_LOADED, onFragLoaded);
          hls.off(Hls.Events.ERROR, onError);
          hls.stopLoad();
        } catch {
          // Ignore hls.js detach/stop errors.
        }
        // 延迟到当前事件派发栈退出后再 destroy，避免 hls.js 在 FRAG_LOADED/LEVEL_LOADED 回调同步栈内访问已销毁控制器报错
        window.setTimeout(() => {
          try {
            hls.destroy();
          } catch {
            // Ignore hls.js teardown errors.
          }
          try {
            video.pause();
            video.removeAttribute('src');
            video.load();
          } catch {
            // Ignore detached video cleanup errors.
          }
        }, 0);
      };

      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(ok);
      };

      const onAbort = () => finish(false);
      const timer = window.setTimeout(() => finish(false), timeoutMs);
      signal?.addEventListener('abort', onAbort, { once: true });

      // 校验解析出的媒体播放列表确实包含有效分片，过滤空壳/全被去广告滤空的假活源
      hls.on(Hls.Events.LEVEL_LOADED, onLevelLoaded);

      // 必须真正拉到首个有效分片，过滤 m3u8 200 但 ts 分片 403/404/无 CORS 的假活源
      hls.on(Hls.Events.FRAG_LOADED, onFragLoaded);

      hls.on(Hls.Events.ERROR, onError);

      try {
        hls.attachMedia(video);
        hls.loadSource(url);
      } catch {
        finish(false);
      }
    });
  }

  return probeNativeVideoUrl(url, signal, timeoutMs);
}

/**
 * 优先级并发竞速探测：
 * - 按候选顺序调度（concurrency = 1 时退化为严格串行，用于保护私人影库/网盘源防风控）
 * - 任意候选命中后立即 abort 其余所有正在进行的探测，迅速返回首个可用源
 */
export async function raceSmartSwitchCandidates<TCandidate, TResult>(
  candidates: TCandidate[],
  probeCandidate: (
    candidate: TCandidate,
    signal: AbortSignal
  ) => Promise<TResult | null>,
  options: {
    concurrency: number;
    signal?: AbortSignal;
    getLabel: (candidate: TCandidate) => string;
    onProgress?: (progress: SmartSwitchProbeProgress) => void;
    completedOffset?: number;
    totalCount?: number;
  }
): Promise<TResult | null> {
  const {
    concurrency,
    signal,
    getLabel,
    onProgress,
    completedOffset = 0,
    totalCount = candidates.length,
  } = options;

  if (!candidates.length || signal?.aborted) return null;

  const batchController = new AbortController();
  const onParentAbort = () => batchController.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });

  let nextIndex = 0;
  let completed = 0;
  let hasWinner = false;
  let winner: TResult | null = null;
  const activeLabels = new Map<number, string>();

  const workerCount = Math.max(1, Math.min(concurrency, candidates.length));

  const emitProgress = (fallbackName: string) => {
    const activeName = activeLabels.values().next().value;
    onProgress?.({
      completed: completedOffset + completed,
      total: totalCount,
      currentName: activeName ?? fallbackName,
    });
  };

  const worker = async () => {
    while (!batchController.signal.aborted && !hasWinner) {
      const idx = nextIndex++;
      if (idx >= candidates.length) break;
      const candidate = candidates[idx];
      const label = getLabel(candidate);
      activeLabels.set(idx, label);
      emitProgress(label);

      try {
        const result = await probeCandidate(candidate, batchController.signal);
        if (result !== null && !batchController.signal.aborted && !hasWinner) {
          hasWinner = true;
          winner = result;
          batchController.abort();
          return;
        }
      } catch {
        // Candidate failed or was aborted after another candidate won.
      } finally {
        activeLabels.delete(idx);
        completed += 1;
        if (!hasWinner && !batchController.signal.aborted) {
          emitProgress('');
        }
      }
    }
  };

  try {
    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    return signal?.aborted ? null : winner;
  } finally {
    signal?.removeEventListener('abort', onParentAbort);
  }
}
