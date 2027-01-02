/* eslint-disable @typescript-eslint/no-explicit-any */
import { createAcgRssSearchHandler } from '@/lib/acg-rss-search';

export const runtime = 'nodejs';

/**
 * POST /api/acg/nyaa
 * 搜索 Nyaa RSS（仅管理员和站长可用，不支持分页）
 * - https://nyaa.si/?page=rss&q=xxx&c=1_0&f=0
 */
export const POST = createAcgRssSearchHandler({
  name: 'Nyaa',
  defaultBaseUrl: 'https://nyaa.si',
  getReverseProxy: (siteConfig) => siteConfig.MagnetNyaaReverseProxy,
  buildSearchUrl: (baseUrl, keyword) => {
    const params = new URLSearchParams({
      page: 'rss',
      q: keyword,
      c: '1_0',
      f: '0',
    });
    return `${baseUrl}/?${params.toString()}`;
  },
  mapItem: (item: any, _index: number, { pickText, extractImages }) => {
    const title = pickText(item.title);
    // Nyaa RSS 的 link 是 .torrent 下载地址，guid 才是详情页（且 guid 带 isPermaLink 属性）
    const torrentUrl = pickText(item.link);
    const detailUrl = pickText(item.guid) || torrentUrl;
    const pubDate = pickText(item.pubDate);
    const guid = detailUrl || torrentUrl || `${title}-${pubDate}`;
    const size = pickText(item['nyaa:size']);
    const category = pickText(item['nyaa:category']);
    const seeders = pickText(item['nyaa:seeders']);
    const leechers = pickText(item['nyaa:leechers']);
    const downloads = pickText(item['nyaa:downloads']);
    const infoHash = pickText(item['nyaa:infoHash']);
    const description =
      pickText(item.description) ||
      [
        size && `大小：${size}`,
        category && `分类：${category}`,
        seeders && `Seeders：${seeders}`,
        leechers && `Leechers：${leechers}`,
        downloads && `下载：${downloads}`,
        infoHash && `Hash：${infoHash}`,
      ]
        .filter(Boolean)
        .join(' | ');

    return {
      title,
      link: detailUrl,
      guid,
      pubDate,
      torrentUrl,
      description,
      images: extractImages(description),
    };
  },
});
