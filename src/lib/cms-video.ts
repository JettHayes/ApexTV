import type { SearchResult } from '@/lib/types';

export interface CmsVideoItem {
  vod_id: string | number;
  vod_name: string;
  vod_pic: string;
  vod_remarks?: string;
  vod_play_from?: string;
  vod_play_url?: string;
  vod_class?: string;
  vod_year?: string;
  vod_content?: string;
  vod_douban_id?: number;
  type_name?: string;
  vod_total?: number;
}

export interface CmsVideoResponse {
  list?: CmsVideoItem[];
  total?: number;
  page?: number;
  pagecount?: number;
}

// 各线路按有效分集数择优，数量相同时保留第一条线路。
export function parsePlaybackLines(playUrl?: string) {
  let episodes: string[] = [];
  let titles: string[] = [];

  if (playUrl) {
    for (const line of playUrl.split('$$$')) {
      const urls: string[] = [];
      const names: string[] = [];
      for (const entry of line.split('#')) {
        const parts = entry.split('$');
        if (parts.length === 2 && parts[1].endsWith('.m3u8')) {
          names.push(parts[0]);
          urls.push(parts[1]);
        }
      }
      if (urls.length > episodes.length) {
        episodes = urls;
        titles = names;
      }
    }
  }
  return { episodes, titles };
}

// 单源列表依赖 vod_play_from，保留非 m3u8 地址和源站给出的顺序。
export function toSourceVideo(
  item: CmsVideoItem,
  site: { key: string; name: string }
): SearchResult {
  const episodes: string[] = [];
  const episodes_titles: string[] = [];

  if (item.vod_play_url && item.vod_play_from) {
    const playUrls = item.vod_play_url.split('#');
    playUrls.forEach((episodeStr) => {
      if (episodeStr.trim()) {
        const [name, url] = episodeStr.split('$');
        if (name && url) {
          episodes.push(url.trim());
          episodes_titles.push(name.trim());
        }
      }
    });
  }

  return {
    id: item.vod_id.toString(),
    title: item.vod_name,
    poster: item.vod_pic || '',
    year: item.vod_year || 'unknown',
    episodes,
    episodes_titles,
    source: site.key,
    source_name: site.name,
  };
}
