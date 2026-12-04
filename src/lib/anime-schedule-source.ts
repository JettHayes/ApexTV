import type { AnimeScheduleDataSource, AnimeScheduleDataSourceSetting } from './admin.types';

export const ANIME_SCHEDULE_SOURCES: readonly AnimeScheduleDataSource[] = ['anilist', 'bangumi', 'yuc'];
export const ANIME_SCHEDULE_LABELS: Record<AnimeScheduleDataSourceSetting, string> = {
  auto: '自动（失败时切换来源）',
  bangumi: 'Bangumi + LiveChart',
  anilist: 'AniList',
  yuc: 'YUC 新番表',
};

export function isAnimeScheduleDataSourceSetting(value: unknown): value is AnimeScheduleDataSourceSetting {
  return value === 'auto' || value === 'bangumi' || value === 'anilist' || value === 'yuc';
}

export function resolveAnimeScheduleDataSourceSetting(value?: unknown): AnimeScheduleDataSourceSetting {
  // 兼容旧配置，未设置时保留原来的 Bangumi 来源。
  return isAnimeScheduleDataSourceSetting(value) ? value : 'bangumi';
}
