export interface DanmakuOffsets {
  episodes: number;
  seconds: number;
}

const DEFAULT_OFFSETS: DanmakuOffsets = { episodes: 0, seconds: 0 };
const STORAGE_PREFIX = 'danmaku_offsets:';
const listeners = new Set<() => void>();
const snapshotCache = new Map<
  string,
  { raw: string | null; value: DanmakuOffsets }
>();

function parseOffsets(raw: string | null): DanmakuOffsets {
  if (!raw) return DEFAULT_OFFSETS;
  try {
    const parsed = JSON.parse(raw) as Partial<DanmakuOffsets> | null;
    const episodes =
      typeof parsed?.episodes === 'number' && Number.isSafeInteger(parsed.episodes)
        ? parsed.episodes
        : 0;
    const seconds =
      typeof parsed?.seconds === 'number' && Number.isFinite(parsed.seconds)
        ? parsed.seconds
        : 0;
    if (episodes === 0 && seconds === 0) return DEFAULT_OFFSETS;
    return { episodes, seconds };
  } catch {
    return DEFAULT_OFFSETS;
  }
}

export function loadDanmakuOffsets(title: string): DanmakuOffsets {
  if (!title || typeof window === 'undefined') return DEFAULT_OFFSETS;

  try {
    return parseOffsets(localStorage.getItem(STORAGE_PREFIX + title));
  } catch {
    return DEFAULT_OFFSETS;
  }
}

export function getDanmakuOffsetsSnapshot(title: string): DanmakuOffsets {
  if (!title || typeof window === 'undefined') return DEFAULT_OFFSETS;

  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + title);
    const cached = snapshotCache.get(title);
    if (cached && cached.raw === raw) {
      return cached.value;
    }
    const value = parseOffsets(raw);
    snapshotCache.set(title, { raw, value });
    return value;
  } catch {
    return DEFAULT_OFFSETS;
  }
}

export function getDanmakuOffsetsServerSnapshot(): DanmakuOffsets {
  return DEFAULT_OFFSETS;
}

export function subscribeDanmakuOffsets(listener: () => void): () => void {
  listeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith(STORAGE_PREFIX)) {
      snapshotCache.clear();
      listener();
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
    }
  };
}

export function saveDanmakuOffsets(
  title: string,
  offsets: DanmakuOffsets
): void {
  if (!title || typeof window === 'undefined') return;

  try {
    const key = STORAGE_PREFIX + title;
    if (offsets.episodes === 0 && offsets.seconds === 0) {
      localStorage.removeItem(key);
      snapshotCache.set(title, { raw: null, value: DEFAULT_OFFSETS });
    } else {
      const raw = JSON.stringify(offsets);
      localStorage.setItem(key, raw);
      snapshotCache.set(title, { raw, value: offsets });
    }
    listeners.forEach((listener) => listener());
  } catch {
    // 忽略受限环境下的 localStorage 写入失败
  }
}

export function offsetDanmakuTimes<T extends { time: number }>(
  danmaku: T[],
  seconds: number
): T[] {
  return danmaku.flatMap((comment) => {
    const time = comment.time + seconds;
    // 插件会将 0 视作未指定时间，没有时间的弹幕会在当前进度之后出现。
    return time >= 0 && Number.isFinite(time)
      ? [{ ...comment, time: Math.max(Number.EPSILON, time) }]
      : [];
  });
}
