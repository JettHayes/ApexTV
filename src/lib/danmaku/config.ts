import type { AdminConfig } from '@/lib/admin.types';

export const BUILTIN_DANMAKU_API_BASE = 'https://mtvpls-danmu.netlify.app/87654321';
export const BUILTIN_DANMAKU_API_TOKEN = '87654321';

function trimTrailingSlash(value: string) {
  return value.replace(/\/+$/, '');
}

export function getDanmakuApiBaseUrl(siteConfig: AdminConfig['SiteConfig']) {
  if (siteConfig.DanmakuSourceType === 'builtin') {
    return BUILTIN_DANMAKU_API_BASE;
  }

  const base = trimTrailingSlash(siteConfig.DanmakuApiBase || 'http://localhost:9321');
  const token = (siteConfig.DanmakuApiToken || BUILTIN_DANMAKU_API_TOKEN).trim();

  return token === BUILTIN_DANMAKU_API_TOKEN ? base : `${base}/${token}`;
}

/** 仅对不包含播放地址的请求回退。两次请求各自限制等待时长，内置服务不用自定义令牌。 */
export async function fetchDanmaku(
  config: AdminConfig['SiteConfig'],
  path: string,
  init: RequestInit,
  timeout: number,
  allowFallback = true,
) {
  const base = getDanmakuApiBaseUrl(config);
  const canRetry = allowFallback && config.DanmakuSourceType === 'custom' &&
    config.DanmakuFallbackEnabled && base !== BUILTIN_DANMAKU_API_BASE;
  const request = (url: string) => fetch(url + path, { ...init, signal: AbortSignal.timeout(timeout) });
  try {
    const response = await request(base);
    if (response.ok || !canRetry) return response;
    await response.body?.cancel();
  } catch (error) {
    if (!canRetry) throw error;
  }
  return request(BUILTIN_DANMAKU_API_BASE);
}
