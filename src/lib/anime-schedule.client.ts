'use client';

import type { AnimeScheduleDataSource, AnimeScheduleDataSourceSetting } from './admin.types';
import { ANIME_SCHEDULE_LABELS, ANIME_SCHEDULE_SOURCES, resolveAnimeScheduleDataSourceSetting } from './anime-schedule-source';
import { GetAniListScheduleData } from './anilist-schedule.client';
import { AppRequestError, reportAppError } from './app-error';
import { type BangumiScheduleData, GetBangumiScheduleData } from './bangumi.client';

export interface AnimeScheduleResult {
  source: AnimeScheduleDataSource;
  data: BangumiScheduleData;
  expiresAt?: number;
}

export function getAnimeScheduleSetting(): AnimeScheduleDataSourceSetting {
  const config = typeof window === 'undefined' ? undefined :
    (window as Window & { RUNTIME_CONFIG?: { ANIME_SCHEDULE_DATA_SOURCE?: unknown } }).RUNTIME_CONFIG;
  return resolveAnimeScheduleDataSourceSetting(
    config?.ANIME_SCHEDULE_DATA_SOURCE
  );
}

export function hasAnimeSchedule(data: BangumiScheduleData): boolean {
  return Array.isArray(data?.days) && (Boolean(data.online?.length) || Boolean(data.unknown?.length) ||
    data.days.some((day) => Boolean(day.unknown?.length) || day.slots?.some((slot) => slot.items?.length > 0)));
}

export async function loadAnimeSchedule(
  setting: AnimeScheduleDataSourceSetting = getAnimeScheduleSetting(),
  signal?: AbortSignal
): Promise<AnimeScheduleResult> {
  const sources = setting === 'auto' ? ANIME_SCHEDULE_SOURCES : [setting];
  const deadline = Date.now() + 30000;
  let lastError: unknown;
  for (const source of sources) {
    const controller = new AbortController();
    const cancel = () => controller.abort(signal?.reason);
    if (signal?.aborted) { cancel(); throw signal.reason; }
    signal?.addEventListener('abort', cancel, { once: true });
    const timeout = setting === 'auto' ? Math.min(source === 'anilist' ? 15000 : 8000, Math.max(1, deadline - Date.now())) : 30000;
    const timer = setTimeout(() => controller.abort(new DOMException('时刻表来源请求超时', 'TimeoutError')), timeout);
    try {
      const result = source === 'anilist'
        ? await GetAniListScheduleData(controller.signal)
        : { data: await GetBangumiScheduleData(source, controller.signal), expiresAt: undefined };
      if (!hasAnimeSchedule(result.data)) throw new AppRequestError({ code: 'EMPTY_SCHEDULE', message: '来源没有返回可用的放送安排' }, '获取番剧时刻表');
      return { source, ...result };
    } catch (error) {
      if (signal?.aborted) throw signal.reason;
      lastError = error;
      reportAppError(error, '获取 ' + ANIME_SCHEDULE_LABELS[source] + ' 时刻表', { level: setting === 'auto' ? 'warn' : 'error' });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }
  throw lastError;
}
