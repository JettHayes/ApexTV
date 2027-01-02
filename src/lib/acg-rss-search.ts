/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import { parseStringPromise } from 'xml2js';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { getMagnetBaseUrl, universalMagnetFetch } from '@/lib/magnet.client';
import { hasFeaturePermission } from '@/lib/permissions';

const ACG_RSS_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

export type AcgSiteConfig = Awaited<ReturnType<typeof getConfig>>['SiteConfig'];

export interface AcgRssItem {
  title: string;
  link: string;
  guid: string;
  pubDate: string;
  torrentUrl: string;
  description: string;
  images: string[];
}

export interface AcgRssMapHelpers {
  pickText: typeof pickRssText;
  extractImages: typeof extractImagesFromDescription;
}

export interface AcgRssSearchAdapter {
  /** 日志与错误提示使用的源名称，如 'ACG.RIP' | 'DMHY' | 'Mikan' | 'Nyaa' */
  name: string;
  /** 默认站点基础 URL */
  defaultBaseUrl: string;
  /** 从 SiteConfig 提取对应的反代配置 */
  getReverseProxy: (siteConfig: AcgSiteConfig) => string | undefined;
  /** 构造最终 RSS 请求 URL */
  buildSearchUrl: (baseUrl: string, keyword: string, page: number) => string;
  /** 是否支持 page > 1 分页；默认 false（page > 1 直接返回空列表） */
  supportsPagination?: boolean;
  /** 自定义单条 RSS item 映射；不传则使用标准映射 */
  mapItem?: (item: any, index: number, helpers: AcgRssMapHelpers) => AcgRssItem;
}

export function pickRssText(value: any): string {
  if (value === undefined || value === null) return '';
  const first = Array.isArray(value) ? value[0] : value;
  if (first === undefined || first === null) return '';
  if (typeof first === 'object') {
    return String(first._ ?? first.$?.url ?? first.$?.href ?? '').trim();
  }
  return String(first).trim();
}

export function extractImagesFromDescription(description: string): string[] {
  if (!description) return [];
  const imgMatches = description.match(/src="([^"]+)"/g);
  if (!imgMatches) return [];
  return imgMatches
    .map((match) => {
      const urlMatch = match.match(/src="([^"]+)"/);
      return urlMatch ? urlMatch[1] : '';
    })
    .filter(Boolean);
}

export function mapDefaultAcgRssItem(item: any, index: number): AcgRssItem {
  const title = pickRssText(item.title);
  const link = pickRssText(item.link);
  const pubDate = pickRssText(item.pubDate);
  const description = pickRssText(item.description);
  const torrentUrl =
    pickRssText(item.enclosure?.[0]?.$?.url) ||
    pickRssText(item.enclosure?.[0]?.$?.href) ||
    pickRssText(item.enclosure?.[0]);
  // guid 在 xml2js 下常为 { _: url, $: { isPermaLink } }，必须抽成纯字符串，避免前端 key 冲突
  const guid =
    pickRssText(item.guid) ||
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
    images: extractImagesFromDescription(description),
  };
}

export function createAcgRssSearchHandler(adapter: AcgRssSearchAdapter) {
  const helpers: AcgRssMapHelpers = {
    pickText: pickRssText,
    extractImages: extractImagesFromDescription,
  };
  const mapItem = adapter.mapItem ?? ((item: any, index: number) => mapDefaultAcgRssItem(item, index));

  return async function POST(req: NextRequest) {
    try {
      const authInfo = getAuthInfoFromCookie(req);
      if (
        !authInfo?.username ||
        !(await hasFeaturePermission(authInfo.username, 'magnet_search'))
      ) {
        return NextResponse.json({ error: '无权限访问' }, { status: 403 });
      }

      const { keyword, page = 1 } = await req.json();

      if (!keyword || typeof keyword !== 'string') {
        return NextResponse.json(
          { error: '搜索关键词不能为空' },
          { status: 400 }
        );
      }

      const trimmedKeyword = keyword.trim();
      if (!trimmedKeyword) {
        return NextResponse.json(
          { error: '搜索关键词不能为空' },
          { status: 400 }
        );
      }

      const pageNum = parseInt(String(page), 10);
      if (isNaN(pageNum) || pageNum < 1) {
        return NextResponse.json(
          { error: '页码必须是大于0的整数' },
          { status: 400 }
        );
      }

      if (!adapter.supportsPagination && pageNum > 1) {
        return NextResponse.json({
          keyword: trimmedKeyword,
          page: pageNum,
          total: 0,
          items: [],
        });
      }

      const config = await getConfig();
      const searchBaseUrl = getMagnetBaseUrl(
        adapter.defaultBaseUrl,
        adapter.getReverseProxy(config.SiteConfig)
      );
      const searchUrl = adapter.buildSearchUrl(
        searchBaseUrl,
        trimmedKeyword,
        pageNum
      );

      const response = await universalMagnetFetch(
        searchUrl,
        config.SiteConfig.MagnetProxy,
        {
          headers: {
            'User-Agent': ACG_RSS_USER_AGENT,
          },
        }
      );

      if (!response.ok) {
        throw new Error(`${adapter.name} API 请求失败: ${response.status}`);
      }

      const xmlData = await response.text();
      const parsed = await parseStringPromise(xmlData);

      if (!parsed?.rss?.channel?.[0]?.item) {
        return NextResponse.json({
          keyword: trimmedKeyword,
          page: pageNum,
          total: 0,
          items: [],
        });
      }

      const items = parsed.rss.channel[0].item;
      const results = items.map((item: any, index: number) =>
        mapItem(item, index, helpers)
      );

      return NextResponse.json({
        keyword: trimmedKeyword,
        page: pageNum,
        total: results.length,
        items: results,
      });
    } catch (error: any) {
      console.error(`${adapter.name} 搜索失败:`, error);
      return NextResponse.json(
        { error: error.message || '搜索失败' },
        { status: 500 }
      );
    }
  };
}
