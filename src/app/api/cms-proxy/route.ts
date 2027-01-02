/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { generateAuthSignature } from '@/lib/auth-cookie';
import { getConfig } from '@/lib/config';
import { parseJsonLosslessIntegers } from '@/lib/json';
import { TOKEN_CONFIG } from '@/lib/refresh-token';
import {
  cancelResponseBody,
  isProxyTimeoutError,
  ProxyResponseSizeLimitError,
  readResponseTextWithLimit,
  resolveDefaultProxyPolicy,
  safeProxyFetch,
  SsrfBlockedError,
} from '@/lib/server/ssrf';
import { yellowWords } from '@/lib/yellow';

export const runtime = 'nodejs';

const MAX_CMS_RESPONSE_BYTES = 5 * 1024 * 1024; // 5MB
const VALID_HOST_HEADER_RE = /^(?:\[[0-9a-fA-F:]+\]|[a-zA-Z0-9.-]+)(?::\d{1,5})?$/;

function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function hasValidAuthCookie(request: NextRequest): Promise<boolean> {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo) return false;

  const secret = process.env.PASSWORD || '';
  if (!secret) return false;

  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return (
      typeof authInfo.password === 'string' &&
      authInfo.password.length > 0 &&
      timingSafeStringEqual(authInfo.password, secret)
    );
  }

  if (
    !authInfo.username ||
    !authInfo.role ||
    !authInfo.signature ||
    typeof authInfo.timestamp !== 'number' ||
    !Number.isFinite(authInfo.timestamp)
  ) {
    return false;
  }

  const now = Date.now();
  if (
    typeof authInfo.refreshExpires === 'number' &&
    now >= authInfo.refreshExpires
  ) {
    return false;
  }

  if (now - authInfo.timestamp > TOKEN_CONFIG.ACCESS_TOKEN_AGE) {
    return false;
  }

  const dataToSign = JSON.stringify({
    username: authInfo.username,
    role: authInfo.role,
    timestamp: authInfo.timestamp,
  });
  const expectedSignature = await generateAuthSignature(dataToSign, secret);
  return timingSafeStringEqual(authInfo.signature, expectedSignature);
}

async function isConfiguredCmsSourceHost(targetUrl: URL): Promise<boolean> {
  const targetHost = targetUrl.hostname.toLowerCase();
  const config = await getConfig({ maxAgeMs: 60_000 });
  const sources = config.SourceConfig || [];

  for (const source of sources) {
    if (!source || source.disabled || !source.api) continue;
    try {
      const parsed = new URL(source.api);
      if (
        (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        parsed.hostname.toLowerCase() === targetHost
      ) {
        return true;
      }
    } catch {
      // 忽略配置中的非法源地址
    }
  }

  return false;
}

function isValidHostHeader(host: string): boolean {
  if (!host || host.length > 255 || !VALID_HOST_HEADER_RE.test(host)) {
    return false;
  }
  if (host.includes('..')) {
    return false;
  }
  const portMatch = host.match(/:(\d+)$/);
  if (portMatch) {
    const port = Number(portMatch[1]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      return false;
    }
  }
  return true;
}

function resolveSafeProxyOrigin(request: NextRequest): string {
  const siteBase = process.env.SITE_BASE?.trim();
  if (siteBase) {
    try {
      const parsed = new URL(siteBase);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // SITE_BASE 格式异常时降级从请求头构造
    }
  }

  const rawHost =
    request.headers.get('host') || request.headers.get('x-forwarded-host') || '';
  const candidateHost = rawHost.split(',')[0]?.trim() || '';
  const requestUrl = new URL(request.url);
  const safeHost = isValidHostHeader(candidateHost)
    ? candidateHost
    : requestUrl.host;

  const rawProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();
  const safeProto =
    rawProto === 'http' || rawProto === 'https'
      ? rawProto
      : safeHost.startsWith('localhost') ||
          safeHost.startsWith('127.0.0.1') ||
          safeHost.startsWith('[::1]')
        ? 'http'
        : 'https';

  try {
    return new URL(`${safeProto}://${safeHost}`).origin;
  } catch {
    return requestUrl.origin;
  }
}

/**
 * CMS 采集站代理接口
 * 用于代理 CMS API 请求，并自动将播放链接替换为带去广告的代理链接
 * GET /api/cms-proxy?api=<CMS API地址>&参数1=值1&参数2=值2...
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const apiUrl = searchParams.get('api');
    const yellowFilter = searchParams.get('yellowFilter') === 'true';

    if (!apiUrl) {
      return NextResponse.json(
        { error: '缺少必要参数: api' },
        { status: 400 }
      );
    }

    // 构建完整的 API 请求 URL，包含所有查询参数
    let targetUrl: URL;
    try {
      targetUrl = new URL(apiUrl);
    } catch {
      return NextResponse.json(
        { error: '无效的 api 参数' },
        { status: 400 }
      );
    }

    if (targetUrl.protocol !== 'http:' && targetUrl.protocol !== 'https:') {
      return NextResponse.json(
        { error: '仅支持 HTTP/HTTPS 协议的采集源地址' },
        { status: 400 }
      );
    }

    // 鉴权门禁：要求已登录 Cookie 或请求的 apiUrl 匹配后台 SourceConfig 已配置的源域名白名单
    const isAuthenticated = await hasValidAuthCookie(request);
    if (!isAuthenticated) {
      const isWhitelistedSource = await isConfiguredCmsSourceHost(targetUrl);
      if (!isWhitelistedSource) {
        return NextResponse.json(
          { error: '未授权或未配置的采集源地址' },
          { status: 403 }
        );
      }
    }

    // 将所有查询参数（除了 api）转发到目标 API
    searchParams.forEach((value, key) => {
      if (key !== 'api') {
        targetUrl.searchParams.append(key, value);
      }
    });

    try {
      const response = await safeProxyFetch(targetUrl.toString(), {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
          Accept: 'application/json',
        },
        policy: resolveDefaultProxyPolicy('configured-source'),
        timeoutMs: 15000,
      });

      if (!response.ok) {
        cancelResponseBody(response);
        console.error(
          'CMS API 请求失败:',
          targetUrl.hostname,
          response.status,
          response.statusText
        );
        return NextResponse.json(
          { error: '请求 CMS API 失败' },
          { status: response.status }
        );
      }

      const rawText = await readResponseTextWithLimit(
        response,
        MAX_CMS_RESPONSE_BYTES
      );
      const data = parseJsonLosslessIntegers<any>(rawText);

      // 获取当前请求的合规 origin（SITE_BASE 环境变量优先 > 合规 Host 头）
      const origin = resolveSafeProxyOrigin(request);

      // 处理返回数据，替换播放链接为代理链接
      const processedData = processCmsResponse(data, origin, yellowFilter);

      return NextResponse.json(processedData, {
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-cache, no-store, must-revalidate',
        },
      });
    } catch (fetchError: any) {
      if (fetchError instanceof SsrfBlockedError) {
        return NextResponse.json(
          { error: '禁止代理访问内网或非法地址' },
          { status: 403 }
        );
      }

      if (fetchError instanceof ProxyResponseSizeLimitError) {
        return NextResponse.json(
          { error: '上游响应体积超出限制' },
          { status: 413 }
        );
      }

      if (isProxyTimeoutError(fetchError)) {
        console.error('CMS API 请求超时:', targetUrl.hostname);
        return NextResponse.json(
          { error: '请求超时' },
          { status: 504 }
        );
      }

      throw fetchError;
    }
  } catch (error) {
    console.error('CMS 代理失败:', error instanceof Error ? error.message : 'Unknown error');
    return NextResponse.json(
      { error: '代理失败' },
      { status: 500 }
    );
  }
}

/**
 * 处理 CMS API 返回数据，将播放链接替换为代理链接
 */
function processCmsResponse(data: any, proxyOrigin: string, yellowFilter: boolean): any {
  if (!data || typeof data !== 'object') {
    return data;
  }

  // 深拷贝数据，避免修改原始对象
  const processedData = JSON.parse(JSON.stringify(data));

  if (yellowFilter) {
    if (processedData.class && Array.isArray(processedData.class)) {
      processedData.class = processedData.class.filter((item: any) => !matchesYellowContent(item?.type_name));
    }

    if (processedData.list && Array.isArray(processedData.list)) {
      processedData.list = processedData.list.filter((item: any) => !matchesYellowContent(
        item?.vod_name,
        item?.type_name,
        item?.vod_remarks,
        item?.vod_content,
      ));

      if (typeof processedData.total === 'number') {
        processedData.total = processedData.list.length;
      }
      if (typeof processedData.limit === 'number') {
        processedData.limit = processedData.list.length;
      }
    }
  }

  // 获取 M3U8 代理 token
  const proxyToken = process.env.NEXT_PUBLIC_PROXY_M3U8_TOKEN || '';
  const tokenParam = proxyToken ? `&token=${encodeURIComponent(proxyToken)}` : '';

  // 处理列表数据
  if (processedData.list && Array.isArray(processedData.list)) {
    processedData.list = processedData.list.map((item: any, index: number) => {
      // 只处理有播放地址的项目
      if (item.vod_play_url && typeof item.vod_play_url === 'string') {
        try {
          const originalUrl = item.vod_play_url;
          item.vod_play_url = processPlayUrlString(item.vod_play_url, item.vod_play_from || '', proxyOrigin, tokenParam);

          // 只为第一个视频输出详细日志
          if (index === 0) {
            console.log('播放地址处理:', {
              vod_name: item.vod_name,
              vod_play_from: item.vod_play_from,
              original_length: originalUrl.length,
              processed_length: item.vod_play_url.length,
              original_preview: originalUrl.substring(0, 100),
              processed_preview: item.vod_play_url.substring(0, 150),
            });
          }
        } catch (error) {
          // 如果处理失败，保持原样
          console.error('处理播放地址失败:', error, item.vod_name);
        }
      }
      return item;
    });
  }

  return processedData;
}

function matchesYellowContent(...values: Array<string | undefined>): boolean {
  const normalized = values
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (!normalized) {
    return false;
  }

  return yellowWords.some((word) => normalized.includes(word.toLowerCase()));
}

/**
 * 处理播放地址字符串
 * 格式: 第01集$url1#第02集$url2#...
 */
function processPlayUrlString(playUrl: string, playFrom: string, proxyOrigin: string, tokenParam: string): string {
  if (!playUrl) return playUrl;

  // 按 $ 分割，分别处理每个播放源
  const playSources = playUrl.split('$$$');

  return playSources.map(source => {
    // 处理每个播放源的剧集列表
    const episodes = source.split('#');

    return episodes.map(episode => {
      // 格式: 第01集$url 或 url
      // 使用 indexOf 找到第一个 $ 的位置
      const dollarIndex = episode.indexOf('$');

      if (dollarIndex > 0) {
        // 有标题的格式: 第01集$url 或 第01集$url$其他
        const title = episode.substring(0, dollarIndex);
        const rest = episode.substring(dollarIndex + 1);

        // 检查后面是否还有 $，如果有就保留
        const nextDollarIndex = rest.indexOf('$');
        if (nextDollarIndex > 0) {
          // 格式: 第01集$url$其他
          const url = rest.substring(0, nextDollarIndex);
          const other = rest.substring(nextDollarIndex);
          const processedUrl = processUrl(url.trim(), playFrom, proxyOrigin, tokenParam);
          return `${title}$${processedUrl}${other}`;
        } else {
          // 格式: 第01集$url
          const processedUrl = processUrl(rest.trim(), playFrom, proxyOrigin, tokenParam);
          return `${title}$${processedUrl}`;
        }
      } else if (episode.trim()) {
        // 只有 URL 的格式
        const processedUrl = processUrl(episode.trim(), playFrom, proxyOrigin, tokenParam);
        return processedUrl;
      }

      return episode;
    }).join('#');
  }).join('$$$');
}

/**
 * 处理单个播放地址
 */
function processUrl(url: string, playFrom: string, proxyOrigin: string, tokenParam: string): string {
  if (!url) return url;

  // 只处理 m3u8 链接
  if (url.includes('.m3u8')) {
    // 提取播放源类型（如果有的话）
    const source = playFrom ? `&source=${encodeURIComponent(playFrom)}` : '';

    // 将 m3u8 链接替换为代理链接
    return `${proxyOrigin}/api/proxy-m3u8?url=${encodeURIComponent(url)}${source}${tokenParam}`;
  }

  // 非 m3u8 链接不处理
  return url;
}
