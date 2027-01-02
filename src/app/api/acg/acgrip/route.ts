import { createAcgRssSearchHandler } from '@/lib/acg-rss-search';

export const runtime = 'nodejs';

/**
 * POST /api/acg/acgrip
 * 搜索 ACG.RIP 磁力资源（仅管理员和站长可用，支持分页）
 */
export const POST = createAcgRssSearchHandler({
  name: 'ACG.RIP',
  defaultBaseUrl: 'https://acg.rip',
  getReverseProxy: (siteConfig) => siteConfig.MagnetAcgripReverseProxy,
  buildSearchUrl: (baseUrl, keyword, page) =>
    `${baseUrl}/page/${page}.xml?term=${encodeURIComponent(keyword)}`,
  supportsPagination: true,
});
