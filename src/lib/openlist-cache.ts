// metainfo.json 进程内缓存（默认 30 分钟，配合 LastRefreshTime 做跨实例失效校验；可通过 METAINFO_CACHE_SECONDS 覆写）
interface MetaInfoCacheEntry {
  expiresAt: number;
  data: MetaInfo;
}

// videoinfo.json 缓存 (1天)
interface VideoInfoCacheEntry {
  expiresAt: number;
  data: VideoInfo;
}

const METAINFO_CACHE_SECONDS = parseInt(
  process.env.METAINFO_CACHE_SECONDS || '1800',
  10
);
const METAINFO_CACHE_TTL_MS =
  (Number.isFinite(METAINFO_CACHE_SECONDS) && METAINFO_CACHE_SECONDS >= 0
    ? METAINFO_CACHE_SECONDS
    : 1800) * 1000;
const VIDEOINFO_CACHE_TTL_MS = (parseInt(process.env.VIDEOINFO_CACHE_MINUTES || '1440', 10)) * 60 * 1000; // 默认1天

const METAINFO_CACHE: Map<string, MetaInfoCacheEntry> = new Map();
const VIDEOINFO_CACHE: Map<string, VideoInfoCacheEntry> = new Map();

export interface MetaInfo {
  folders: {
    [key: string]: {
      folderName: string; // 原始文件夹名称
      tmdb_id: number;
      douban_id?: number; // 手动纠错填写的豆瓣 ID（可选）
      title: string;
      poster_path: string | null;
      release_date: string;
      overview: string;
      vote_average: number;
      media_type: 'movie' | 'tv';
      last_updated: number;
      failed?: boolean; // 标记是否搜索失败
      season_number?: number; // 季度编号（仅电视剧）
      season_name?: string; // 季度名称（仅电视剧）
    };
  };
  last_refresh: number;
}

export interface VideoInfo {
  episodes: {
    [fileName: string]: {
      episode: number;
      season?: number;
      title?: string;
      parsed_from: 'videoinfo' | 'filename';
      isOVA?: boolean;
    };
  };
  last_updated: number;
}

// MetaInfo 缓存操作（使用固定键）
const METAINFO_CACHE_KEY = 'openlist_meta';

export function getCachedMetaInfo(expectedRefreshTime?: number): MetaInfo | null {
  const entry = METAINFO_CACHE.get(METAINFO_CACHE_KEY);
  if (!entry) return null;

  if (entry.expiresAt <= Date.now()) {
    METAINFO_CACHE.delete(METAINFO_CACHE_KEY);
    return null;
  }

  // 若外部配置记录的 LastRefreshTime 较内存缓存更新，立即判定跨实例缓存过期
  if (
    typeof expectedRefreshTime === 'number' &&
    expectedRefreshTime > 0 &&
    Number(entry.data.last_refresh || 0) < expectedRefreshTime
  ) {
    METAINFO_CACHE.delete(METAINFO_CACHE_KEY);
    return null;
  }

  return entry.data;
}

export function setCachedMetaInfo(data: MetaInfo): void {
  if (METAINFO_CACHE_TTL_MS <= 0) {
    METAINFO_CACHE.delete(METAINFO_CACHE_KEY);
    return;
  }
  METAINFO_CACHE.set(METAINFO_CACHE_KEY, {
    expiresAt: Date.now() + METAINFO_CACHE_TTL_MS,
    data,
  });
}

export function invalidateMetaInfoCache(): void {
  METAINFO_CACHE.delete(METAINFO_CACHE_KEY);
}

// VideoInfo 缓存操作
export function getCachedVideoInfo(folderPath: string): VideoInfo | null {
  const entry = VIDEOINFO_CACHE.get(folderPath);
  if (!entry) return null;

  if (entry.expiresAt <= Date.now()) {
    VIDEOINFO_CACHE.delete(folderPath);
    return null;
  }

  return entry.data;
}

export function setCachedVideoInfo(
  folderPath: string,
  data: VideoInfo
): void {
  VIDEOINFO_CACHE.set(folderPath, {
    expiresAt: Date.now() + VIDEOINFO_CACHE_TTL_MS,
    data,
  });
}

export function invalidateVideoInfoCache(folderPath: string): void {
  VIDEOINFO_CACHE.delete(folderPath);
}
