'use client';

import {
  useBangumiImageSourceSnapshot,
  useBangumiMirror,
} from '@/hooks/useBangumiMirror';

import { readJsonResponse } from './app-error';
import {
  BANGUMI_FALLBACK_MIRROR,
  BANGUMI_OFFICIAL_SITE_URL,
  normalizeMirrorImages,
} from './bangumi-mirrors';
import { loadBangumiMirrors } from './bangumi-mirrors.client';

export type AnimeDataSource =
  | 'direct'
  | 'server-proxy'
  | 'custom-baseurl'
  | 'sakura';

export function isValidAnimeDataSource(
  value: string | null | undefined
): value is AnimeDataSource {
  return (
    value === 'direct' ||
    value === 'server-proxy' ||
    value === 'custom-baseurl' ||
    value === 'sakura'
  );
}

export interface BangumiCalendarData {
  weekday: {
    en: string;
  };
  items: {
    id: number;
    name: string;
    name_cn: string;
    rating: {
      score: number;
    };
    air_date: string;
    images: {
      large: string;
      common: string;
      medium: string;
      small: string;
      grid: string;
    };
  }[];
}

export interface BangumiSubjectData {
  id?: number;
  name: string;
  name_cn?: string;
  date?: string;
  images?: {
    large?: string;
    common?: string;
    medium?: string;
    small?: string;
    grid?: string;
  };
  rating?: {
    score: number;
    total: number;
  };
  summary?: string;
  tags?: { name: string }[];
  eps?: number;
}

// 时刻表（每日放送）数据结构 —— 对应 /api/bangumi/schedule
export interface BangumiScheduleItem {
  id: string;
  name: string;
  name_cn: string;
  alternateTitles?: string[];
  /** BGM 星期约定：0=周一 .. 6=周日。未知放送时间的条目也带星期 */
  weekday: number;
  /** 北京时间 HH:MM，仅匹配到精确放送时刻的条目有 */
  time?: string;
  scheduleLabel?: string;
  airingAt?: number;
  episode?: number;
  /** 评分文本（一位小数），如 "8.1" */
  rating?: string;
  air_date?: string;
  images?: {
    large?: string;
    common?: string;
    medium?: string;
    small?: string;
    grid?: string;
  };
}

export interface BangumiScheduleSlot {
  time: string;
  items: BangumiScheduleItem[];
}

export interface BangumiScheduleDay {
  date?: string;
  en: string;
  cn: string;
  slots: BangumiScheduleSlot[];
  /** 该日未知放送时间（BGM 有星期但匹配不到精确时刻）的条目 */
  unknown: BangumiScheduleItem[];
}

export interface BangumiScheduleData {
  online?: BangumiScheduleItem[];
  generatedAt: number;
  season: string;
  year: number;
  days: BangumiScheduleDay[];
  /** 未知放送时间（匹配不到 LiveChart 的条目），展示在最底部 */
  unknown: BangumiScheduleItem[];
}

const BANGUMI_OFFICIAL_BASE_URL = 'https://api.bgm.tv';
const SERVER_PROXY_BASE_URL = '/api/bangumi';

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

function getRuntimeConfig() {
  if (typeof window === 'undefined') return {} as any;
  return (window as any).RUNTIME_CONFIG || {};
}

function getPrimaryAnimeDataSource(): AnimeDataSource {
  if (typeof window === 'undefined') return 'direct';

  const saved = localStorage.getItem(
    'animeDataSource'
  ) as AnimeDataSource | null;
  if (isValidAnimeDataSource(saved)) {
    return saved;
  }

  const runtimeValue = getRuntimeConfig().BANGUMI_DATA_SOURCE as
    | AnimeDataSource
    | undefined;
  if (isValidAnimeDataSource(runtimeValue)) {
    return runtimeValue;
  }

  return 'direct';
}

function getBackupAnimeDataSource(
  primary: AnimeDataSource
): AnimeDataSource | null {
  if (typeof window === 'undefined')
    return primary === 'server-proxy' ? null : 'server-proxy';

  const saved = localStorage.getItem(
    'animeDataSourceBackup'
  ) as AnimeDataSource | null;
  const backup = isValidAnimeDataSource(saved) ? saved : 'server-proxy';

  return backup === primary ? null : backup;
}

function getCustomAnimeBaseUrl(): string {
  if (typeof window === 'undefined') return '';
  return normalizeBaseUrl(localStorage.getItem('animeCustomBaseUrl') || '') || getRuntimeConfig().BANGUMI_CUSTOM_BASE_URL || '';
}

function buildBangumiUrl(
  source: Exclude<AnimeDataSource, 'sakura'>,
  path: string
): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;

  switch (source) {
    case 'server-proxy':
      return `${SERVER_PROXY_BASE_URL}${normalizedPath}`;
    case 'custom-baseurl': {
      const customBaseUrl = normalizeBaseUrl(getCustomAnimeBaseUrl());
      return `${customBaseUrl || BANGUMI_OFFICIAL_BASE_URL}${normalizedPath}`;
    }
    case 'direct':
    default:
      return `${BANGUMI_OFFICIAL_BASE_URL}${normalizedPath}`;
  }
}

export function useBangumiSubjectUrl(id?: string | number): string | undefined {
  useBangumiImageSourceSnapshot();
  const hasValidId =
    id !== undefined && id !== null && String(id).trim() !== '' && id !== 0;
  const mirror = useBangumiMirror(
    hasValidId && getPrimaryAnimeDataSource() === 'sakura'
  );
  if (!hasValidId) return undefined;
  const base = mirror
    ? mirror.siteUrl ?? BANGUMI_FALLBACK_MIRROR.siteUrl
    : BANGUMI_OFFICIAL_SITE_URL;
  return `${base}/subject/${encodeURIComponent(String(id))}`;
}

const MAX_CLIENT_MIRROR_ATTEMPTS = 4;
const CLIENT_MIRROR_PER_ATTEMPT_MS = 5000;
const CLIENT_MIRROR_TOTAL_BUDGET_MS = 12000;

async function fetchBangumiJson<T>(
  url: string,
  timeoutMs = 15000
): Promise<T> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(Math.max(1000, timeoutMs)),
  });

  if (!response.ok) {
    throw new Error(`Bangumi 请求失败: ${response.status}`);
  }

  return response.json() as Promise<T>;
}

class BangumiMirrorFetchError extends Error {
  cause: unknown;

  constructor(cause: unknown) {
    super('Bangumi 镜像 API 跨域或网络请求失败');
    this.name = 'BangumiMirrorFetchError';
    this.cause = cause;
  }
}

async function fetchBangumiFromSource<T>(
  source: AnimeDataSource,
  path: string,
  applyMirrorImages: (data: T, lainBase: URL) => void
): Promise<T> {
  if (source !== 'sakura') {
    return fetchBangumiJson<T>(buildBangumiUrl(source, path));
  }

  const mirrors = (await loadBangumiMirrors()).slice(
    0,
    MAX_CLIENT_MIRROR_ATTEMPTS
  );
  const deadline = Date.now() + CLIENT_MIRROR_TOTAL_BUDGET_MS;
  let lastError: unknown = new Error('没有可用的 Bangumi 镜像站');
  let mirrorFetchError: unknown;

  for (const mirror of mirrors) {
    const remainingMs = deadline - Date.now();
    if (remainingMs < 500) break;

    try {
      const data = await fetchBangumiJson<T>(
        `${mirror.apiUrl}${path}`,
        Math.min(CLIENT_MIRROR_PER_ATTEMPT_MS, remainingMs)
      );
      applyMirrorImages(data, new URL(mirror.lainUrl));
      return data;
    } catch (error) {
      lastError = error;
      // 浏览器会将 CORS 拒绝和部分网络错误统一表现为 TypeError。
      // 继续尝试其他镜像；若都失败，再让调用方临时切到本站 API 路由。
      if (error instanceof TypeError) mirrorFetchError = error;
    }
  }

  if (mirrorFetchError) throw new BangumiMirrorFetchError(mirrorFetchError);
  throw lastError;
}

async function requestWithFallback<T>(
  path: string,
  applyMirrorImages: (data: T, lainBase: URL) => void
): Promise<T> {
  const primary = getPrimaryAnimeDataSource();
  const backup = getBackupAnimeDataSource(primary);

  try {
    return await fetchBangumiFromSource(primary, path, applyMirrorImages);
  } catch (primaryError) {
    if (primary === 'sakura' && primaryError instanceof BangumiMirrorFetchError) {
      try {
        // 仅 API 临时走本站服务器代理；图片 URL 仍按原有的本地设置处理。
        return await fetchBangumiFromSource(
          'server-proxy',
          path,
          applyMirrorImages
        );
      } catch (serverProxyError) {
        if (!backup || backup === 'server-proxy') throw serverProxyError;
      }
    }

    if (!backup) throw primaryError;

    try {
      return await fetchBangumiFromSource(backup, path, applyMirrorImages);
    } catch (backupError) {
      console.error('Bangumi 主源与备用源均请求失败:', {
        primary,
        backup,
        primaryError,
        backupError,
      });
      throw backupError;
    }
  }
}

// 日历缓存：复用首页「新番放送」的 localStorage 缓存（homepage_bangumi），
// 首页 / tv 动漫更新时间表 / 豆瓣每日放送 共用同一份数据，避免重复请求 Bangumi。
const BANGUMI_CALENDAR_CACHE_KEY = 'homepage_bangumi';
const BANGUMI_CALENDAR_CACHE_TTL = 60 * 60 * 1000; // 1 小时，与首页保持一致

function readBangumiCalendarCache(): BangumiCalendarData[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BANGUMI_CALENDAR_CACHE_KEY);
    if (!raw) return null;
    const { data, timestamp } = JSON.parse(raw);
    if (!Array.isArray(data) || data.length === 0) return null;
    if (Date.now() - timestamp > BANGUMI_CALENDAR_CACHE_TTL) return null;
    return data;
  } catch {
    return null;
  }
}

function writeBangumiCalendarCache(data: BangumiCalendarData[]): void {
  if (typeof window === 'undefined') return;
  if (!Array.isArray(data) || data.length === 0) return;
  try {
    localStorage.setItem(
      BANGUMI_CALENDAR_CACHE_KEY,
      JSON.stringify({ data, timestamp: Date.now() })
    );
  } catch {
    // localStorage 不可用时忽略
  }
}

/** 获取 BGM 日历（首页新番放送 / tv 每日放送 / 豆瓣每日放送共用），带 1 小时 localStorage 缓存 */
export async function GetBangumiCalendarData(): Promise<BangumiCalendarData[]> {
  const cached = readBangumiCalendarCache();
  if (cached) return cached;

  const data = await requestWithFallback<BangumiCalendarData[]>(
    '/calendar',
    (calendar, lainBase) => {
      for (const day of calendar) {
        for (const item of day.items) {
          normalizeMirrorImages(item, lainBase);
        }
      }
    }
  );
  writeBangumiCalendarCache(data);
  return data;
}

/**
 * 获取「每日放送」时刻表数据（周一到周日 + 未知放送时间）。
 * 走自建 /api/bangumi/schedule 路由（服务端聚合 BGM 日历 + LiveChart）。
 */
export async function GetBangumiScheduleData(
  source: 'bangumi' | 'yuc' = 'bangumi',
  signal: AbortSignal = AbortSignal.timeout(30000)
): Promise<BangumiScheduleData> {
  const response = await fetch(`/api/${source}/schedule`, { signal });
  return readJsonResponse<BangumiScheduleData>(response, '获取番剧时刻表');
}

export async function getBangumiSubject(
  id: number | string
): Promise<BangumiSubjectData> {
  return requestWithFallback<BangumiSubjectData>(
    `/v0/subjects/${encodeURIComponent(String(id))}`,
    normalizeMirrorImages
  );
}
