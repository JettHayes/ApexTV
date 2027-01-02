/* eslint-disable @typescript-eslint/no-explicit-any */
import { createAcgRssSearchHandler } from '@/lib/acg-rss-search';

export const runtime = 'nodejs';

/**
 * POST /api/acg/mikan
 * 搜索 Mikan RSS（仅管理员和站长可用，不支持分页）
 */
export const POST = createAcgRssSearchHandler({
  name: 'Mikan',
  defaultBaseUrl: 'https://mikanani.me',
  getReverseProxy: (siteConfig) => siteConfig.MagnetMikanReverseProxy,
  buildSearchUrl: (baseUrl, keyword) =>
    `${baseUrl}/RSS/Search?searchstr=${encodeURIComponent(keyword)}`,
  mapItem: (item: any, index: number, { pickText, extractImages }) => {
    const title = pickText(item.title);
    const link = pickText(item.link);
    const pubDate =
      pickText(item.pubDate) ||
      pickText(item.torrent?.[0]?.pubDate) ||
      pickText(item['dc:date']);
    const description =
      pickText(item.description) ||
      pickText(item['content:encoded']) ||
      '';
    const torrentUrl =
      pickText(item.enclosure?.[0]?.$?.url) ||
      pickText(item.enclosure?.[0]?.$?.href) ||
      pickText(item.enclosure?.[0]) ||
      '';
    // guid 必须是唯一纯字符串，避免 xml 对象导致前端 key 冲突
    const guid =
      pickText(item.guid) ||
      torrentUrl ||
      link ||
      `${title}-${pubDate}-${index}`;

    return {
      title,
      link,
      guid,
      pubDate,
      torrentUrl,
      description,
      images: extractImages(description),
    };
  },
});
