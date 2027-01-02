import { createAcgRssSearchHandler } from '@/lib/acg-rss-search';

export const runtime = 'nodejs';

/**
 * POST /api/acg/dmhy
 * 搜索 动漫花园 (share.dmhy.org) RSS（仅管理员和站长可用）
 * - http://share.dmhy.org/topics/rss/rss.xml?keyword=xxx
 * - RSS 不支持分页（page>1 返回空 items）
 */
export const POST = createAcgRssSearchHandler({
  name: 'DMHY',
  defaultBaseUrl: 'http://share.dmhy.org',
  getReverseProxy: (siteConfig) => siteConfig.MagnetDmhyReverseProxy,
  buildSearchUrl: (baseUrl, keyword) => {
    const params = new URLSearchParams({ keyword });
    return `${baseUrl}/topics/rss/rss.xml?${params.toString()}`;
  },
});
