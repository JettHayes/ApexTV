import {
  BANGUMI_FALLBACK_MIRROR,
  type BangumiMirror,
  normalizeBangumiMirrorPayload,
  resolveDefaultBangumiServerProxyMode,
} from './bangumi-mirrors';
import { getBangumiMirrors } from './bangumi-mirrors.server';
import { safeFetch } from './safe-http';

export type AnimeDataSource =
  | 'direct'
  | 'server-proxy'
  | 'custom-baseurl'
  | 'sakura';

export const DEFAULT_BANGUMI_BASE_URL = 'https://api.bgm.tv';
const MAX_SERVER_MIRROR_ATTEMPTS = 4;
const SERVER_MIRROR_PER_ATTEMPT_MS = 5000;
const SERVER_MIRROR_TOTAL_BUDGET_MS = 12000;

export function isCloudflareEnvironment(): boolean {
  return (
    process.env.CF_PAGES === '1' ||
    process.env.BUILD_TARGET === 'cloudflare' ||
    process.env.EDGEONE_PAGES === '1' ||
    process.env.BUILD_TARGET === 'edgeone'
  );
}

export function normalizeBangumiBaseUrl(baseUrl?: string): string {
  const normalized = (baseUrl || DEFAULT_BANGUMI_BASE_URL)
    .trim()
    .replace(/\/+$/, '');
  return normalized || DEFAULT_BANGUMI_BASE_URL;
}

function releaseResponseBody(response: Response): void {
  const body = response.body as
    | { cancel?: () => unknown; destroy?: () => unknown }
    | null
    | undefined;
  if (typeof body?.cancel === 'function') {
    void body.cancel();
  } else if (typeof body?.destroy === 'function') {
    body.destroy();
  }
}

export async function fetchBangumiFromServer(
  path: string,
  options?: {
    baseUrl?: string;
    proxy?: string;
    mode?: 'direct' | 'custom-baseurl' | 'sakura';
  }
): Promise<Response> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const proxy = options?.proxy?.trim();
  const mode =
    options?.mode || resolveDefaultBangumiServerProxyMode(options?.baseUrl);

  if (mode !== 'sakura') {
    const baseUrl =
      mode === 'custom-baseurl'
        ? normalizeBangumiBaseUrl(options?.baseUrl)
        : DEFAULT_BANGUMI_BASE_URL;
    return fetchBangumiUrl(
      `${baseUrl}${normalizedPath}`,
      proxy,
      proxy ? 30000 : 15000
    );
  }

  const rawMirrors = (await getBangumiMirrors(proxy)).mirrors.concat(
    BANGUMI_FALLBACK_MIRROR
  );
  const seenApiUrls = new Set<string>();
  const candidates: BangumiMirror[] = [];
  for (const mirror of rawMirrors) {
    if (seenApiUrls.has(mirror.apiUrl)) continue;
    seenApiUrls.add(mirror.apiUrl);
    candidates.push(mirror);
    if (candidates.length >= MAX_SERVER_MIRROR_ATTEMPTS) break;
  }

  const deadline = Date.now() + SERVER_MIRROR_TOTAL_BUDGET_MS;
  let lastResponse: Response | undefined;
  for (let i = 0; i < candidates.length; i += 1) {
    const remainingMs = deadline - Date.now();
    if (remainingMs < 500) break;

    const candidate = candidates[i];
    const attemptTimeoutMs = Math.min(SERVER_MIRROR_PER_ATTEMPT_MS, remainingMs);
    try {
      const response = await fetchBangumiUrl(
        `${candidate.apiUrl}${normalizedPath}`,
        proxy,
        attemptTimeoutMs
      );
      if (response.ok) {
        // 将镜像站返回的 lainUrl 图片地址统一还原为官方域名，避免污染服务端/数据库缓存
        const data: unknown = await response.json();
        normalizeBangumiMirrorPayload(data, candidate.lainUrl);
        if (lastResponse) {
          releaseResponseBody(lastResponse);
          lastResponse = undefined;
        }
        return new Response(JSON.stringify(data), {
          status: response.status,
          statusText: response.statusText,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
          },
        });
      }
      if (lastResponse) {
        releaseResponseBody(lastResponse);
      }
      lastResponse = response;
    } catch {
      // Try next mirror within shared budget.
    }
  }
  if (lastResponse) return lastResponse;
  throw new Error('没有可用的 Bangumi 镜像站');
}

async function fetchBangumiUrl(
  url: string,
  proxy?: string,
  timeoutMs = 15000
): Promise<Response> {
  const proxyUrl = proxy?.trim();
  const headers = {
    Accept: 'application/json',
    'Accept-Encoding': 'identity',
    'User-Agent': 'ApexTV/1.0 (https://github.com)',
  };
  const signal = AbortSignal.timeout(Math.max(1000, timeoutMs));

  if (isCloudflareEnvironment()) {
    return fetch(url, {
      headers,
      signal,
    }) as Promise<Response>;
  }

  return safeFetch(url, { headers, signal }, proxyUrl || undefined);
}
