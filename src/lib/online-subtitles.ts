/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

import { getConfig } from '@/lib/config';
import { getNextApiKey } from '@/lib/tmdb.client';

export type OnlineSubtitleProvider = 'xunlei' | 'opensubtitles';

export interface OnlineSubtitleCandidate {
  id: string;
  provider: OnlineSubtitleProvider;
  providerLabel: string;
  title: string;
  language: string;
  languageLabel: string;
  format: string;
  renderMode: 'native' | 'jassub';
  /** 经站内安全代理 /api/subtitle/fetch 的实际加载地址 */
  url: string;
  fallbackUrl?: string;
  fallbackFormat?: string;
  /** 内部排序权重（越小越靠前） */
  score: number;
}

const SUPPORTED_ONLINE_EXTS = new Set([
  'srt',
  'ass',
  'ssa',
  'vtt',
  'sub',
  'sbv',
  'lrc',
]);

const ADVANCED_EXTS = new Set(['ass', 'ssa']);

/** 允许通过 /api/subtitle/fetch 代理拉取的字幕域名白名单（严格防 SSRF） */
const ALLOWED_SUBTITLE_HOST_PATTERNS = [
  /(?:^|\.)geilijiasu\.com$/i,
  /(?:^|\.)xunlei\.com$/i,
  /(?:^|\.)strem\.io$/i,
  /(?:^|\.)opensubtitles\.org$/i,
  /(?:^|\.)opensubtitles\.com$/i,
];

export function isAllowedOnlineSubtitleUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL((rawUrl || '').trim());
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_SUBTITLE_HOST_PATTERNS.some((pattern) => pattern.test(host));
  } catch {
    return false;
  }
}

export function normalizeOnlineSubtitleExt(
  rawExt?: string,
  fallbackName?: string
): string | null {
  const fromExt = (rawExt || '').trim().toLowerCase().replace(/^\./, '');
  if (SUPPORTED_ONLINE_EXTS.has(fromExt)) return fromExt;

  const fromName = (fallbackName || '')
    .trim()
    .toLowerCase()
    .match(/\.([a-z0-9]+)(?:\?.*)?$/)?.[1];
  if (fromName && SUPPORTED_ONLINE_EXTS.has(fromName)) return fromName;

  return null;
}

export function buildOnlineSubtitleProxyUrl(opts: {
  sourceUrl: string;
  format: string;
  convertToVtt?: boolean;
}): string {
  const params = new URLSearchParams({
    url: opts.sourceUrl,
    format: opts.format,
  });
  if (opts.convertToVtt) {
    params.set('convert', 'vtt');
  }
  return `/api/subtitle/fetch?${params.toString()}`;
}

interface LangClassification {
  code: string;
  label: string;
  priority: number;
}

function classifySubtitleLanguage(
  name: string,
  langHints: string[] = []
): LangClassification {
  const combined = `${langHints.join(' ')} ${name}`
    .normalize('NFKC')
    .toLowerCase();

  if (
    /(?:简英|简繁英|中英|双语|chs[._\s&-]*eng|eng[._\s&-]*chs|sc[._\s&-]*eng|zh[._\s&-]*en|chs&eng|zh&en)/i.test(
      combined
    )
  ) {
    return { code: 'zh', label: '简英双语', priority: 10 };
  }
  if (
    /(?:繁英|雙語|cht[._\s&-]*eng|eng[._\s&-]*cht|tc[._\s&-]*eng|cht&eng)/i.test(
      combined
    )
  ) {
    return { code: 'zh-Hant', label: '繁英双语', priority: 14 };
  }
  if (
    /(?:简体|简中|简字|中字|zh-cn|zh_cn|zh-hans|chs|sc\b|gb\b)/i.test(combined)
  ) {
    return { code: 'zh-Hans', label: '简体中文', priority: 20 };
  }
  if (
    /(?:繁体|繁體|繁中|繁字|zh-tw|zh_tw|zh-hk|zh-hant|cht|tc\b|big5)/i.test(
      combined
    )
  ) {
    return { code: 'zh-Hant', label: '繁体中文', priority: 25 };
  }
  if (/(?:中文|国语|國語|\bzho\b|\bchi\b|\bzh\b)/i.test(combined)) {
    return { code: 'zh', label: '中文', priority: 30 };
  }
  if (/(?:英文|英语|\beng\b|\ben\b|english)/i.test(combined)) {
    return { code: 'en', label: '英文', priority: 60 };
  }
  if (/(?:日文|日语|\bjpn\b|\bja\b|japanese)/i.test(combined)) {
    return { code: 'ja', label: '日文', priority: 70 };
  }
  return { code: 'unknown', label: '其他', priority: 50 };
}

function cleanDisplayTitle(rawName: string, fallback: string): string {
  const name = (rawName || '').trim();
  if (!name) return fallback;
  return name.replace(/\.(srt|ass|ssa|vtt|sub|sbv|lrc)(\.(srt|ass|ssa|vtt))?$/i, '').trim() || name;
}

/** 1. 迅雷影音公开字幕搜索（完全免费、免 API Key） */
async function searchXunleiSubtitles(
  queries: string[],
  timeoutMs = 6000
): Promise<OnlineSubtitleCandidate[]> {
  const uniqueQueries = Array.from(
    new Set(queries.map((q) => q.trim()).filter(Boolean))
  ).slice(0, 2);
  if (uniqueQueries.length === 0) return [];

  const responses = await Promise.allSettled(
    uniqueQueries.map(async (q) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(
          `https://api-shoulei-ssl.xunlei.com/oracle/subtitle?name=${encodeURIComponent(q)}`,
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
              Accept: 'application/json',
            },
            signal: controller.signal,
            cache: 'no-store',
          }
        );
        if (!res.ok) return [];
        const json = await res.json();
        return Array.isArray(json?.data) ? json.data : [];
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const seenUrls = new Set<string>();
  const items: OnlineSubtitleCandidate[] = [];

  for (const res of responses) {
    if (res.status !== 'fulfilled') continue;
    for (const raw of res.value) {
      const rawUrl = typeof raw?.url === 'string' ? raw.url.trim() : '';
      if (!rawUrl || seenUrls.has(rawUrl) || !isAllowedOnlineSubtitleUrl(rawUrl)) {
        continue;
      }

      const ext = normalizeOnlineSubtitleExt(raw?.ext, raw?.name || rawUrl);
      if (!ext) continue;

      seenUrls.add(rawUrl);

      const rawTitle = String(raw?.name || raw?.simple_name || '迅雷字幕');
      const langs = Array.isArray(raw?.languages)
        ? raw.languages.map((l: unknown) => String(l))
        : [];
      const langMeta = classifySubtitleLanguage(rawTitle, langs);
      const isAdvanced = ADVANCED_EXTS.has(ext);
      const formatBonus = isAdvanced ? 0 : ext === 'srt' || ext === 'vtt' ? 2 : 5;
      const xunleiScore = Number(raw?.score || 0);

      items.push({
        id: `xl_${raw?.cid || raw?.gcid || items.length}`,
        provider: 'xunlei',
        providerLabel: '迅雷',
        title: cleanDisplayTitle(rawTitle, '迅雷字幕'),
        language: langMeta.code,
        languageLabel: langMeta.label,
        format: ext,
        renderMode: isAdvanced ? 'jassub' : 'native',
        url: buildOnlineSubtitleProxyUrl({
          sourceUrl: rawUrl,
          format: ext,
          convertToVtt: !isAdvanced,
        }),
        ...(isAdvanced
          ? {
              fallbackUrl: buildOnlineSubtitleProxyUrl({
                sourceUrl: rawUrl,
                format: ext,
                convertToVtt: true,
              }),
              fallbackFormat: 'vtt',
            }
          : {}),
        score: langMeta.priority * 10 + formatBonus - Math.min(xunleiScore, 10) * 0.2,
      });
    }
  }

  return items;
}

/** 通过已配置的 TMDB Key 解析 IMDb ID（用于精准查询 OpenSubtitles v3） */
async function resolveImdbIdViaTmdb(opts: {
  query: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  tmdbId?: number;
}): Promise<{ imdbId: string; resolvedMediaType: 'movie' | 'tv' } | null> {
  try {
    const config = await getConfig();
    const rawKey = config.SiteConfig?.TMDBApiKey;
    if (!rawKey || !rawKey.trim()) return null;

    const apiKey = getNextApiKey(rawKey);
    if (!apiKey) return null;

    const baseUrl = (
      config.SiteConfig?.TMDBReverseProxy || 'https://api.themoviedb.org'
    ).replace(/\/+$/, '');

    let targetTmdbId =
      opts.tmdbId && Number.isFinite(opts.tmdbId) && opts.tmdbId > 0
        ? opts.tmdbId
        : undefined;
    let resolvedMediaType: 'movie' | 'tv' = opts.mediaType || 'movie';

    if (!targetTmdbId && opts.query.trim()) {
      const searchUrl = new URL(`${baseUrl}/3/search/multi`);
      searchUrl.searchParams.set('api_key', apiKey);
      searchUrl.searchParams.set('language', 'zh-CN');
      searchUrl.searchParams.set('query', opts.query.trim());
      searchUrl.searchParams.set('page', '1');
      if (opts.year && /^\d{4}$/.test(opts.year)) {
        searchUrl.searchParams.set('year', opts.year);
      }

      const searchRes = await fetch(searchUrl.toString(), {
        signal: AbortSignal.timeout(4500),
      });
      if (searchRes.ok) {
        const searchJson = await searchRes.json();
        const candidates = Array.isArray(searchJson?.results)
          ? searchJson.results.filter(
              (r: any) => r?.media_type === 'movie' || r?.media_type === 'tv'
            )
          : [];
        const preferred =
          (opts.mediaType
            ? candidates.find((r: any) => r.media_type === opts.mediaType)
            : null) || candidates[0];
        if (preferred?.id) {
          targetTmdbId = Number(preferred.id);
          resolvedMediaType = preferred.media_type === 'tv' ? 'tv' : 'movie';
        }
      }
    }

    if (!targetTmdbId) return null;

    const extUrl = `${baseUrl}/3/${resolvedMediaType}/${targetTmdbId}/external_ids?api_key=${encodeURIComponent(apiKey)}`;
    const extRes = await fetch(extUrl, {
      signal: AbortSignal.timeout(4500),
    });
    if (!extRes.ok) return null;
    const extJson = await extRes.json();
    const imdbId =
      typeof extJson?.imdb_id === 'string' && /^tt\d+$/i.test(extJson.imdb_id.trim())
        ? extJson.imdb_id.trim()
        : '';
    if (!imdbId) return null;

    return { imdbId, resolvedMediaType };
  } catch {
    return null;
  }
}

/** 2. Stremio OpenSubtitles v3 公共字幕接口（完全免费、免 API Key） */
async function searchOpenSubtitlesV3(opts: {
  imdbId: string;
  mediaType: 'movie' | 'tv';
  season?: number;
  episode?: number;
  timeoutMs?: number;
}): Promise<OnlineSubtitleCandidate[]> {
  const { imdbId, mediaType, season, episode, timeoutMs = 6000 } = opts;
  if (!/^tt\d+$/i.test(imdbId)) return [];

  const resourceId =
    mediaType === 'tv' && season && episode
      ? `${imdbId}:${season}:${episode}`
      : imdbId;
  const endpointType = mediaType === 'tv' && season && episode ? 'series' : 'movie';
  const endpoint = `https://opensubtitles-v3.strem.io/subtitles/${endpointType}/${encodeURIComponent(resourceId)}.json`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(endpoint, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'application/json',
      },
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!res.ok) return [];
    const json = await res.json();
    const rawList = Array.isArray(json?.subtitles) ? json.subtitles : [];

    // 优先过滤中文与少量英文，避免 300 条全语种列表噪声过多
    const zhItems: any[] = [];
    const enItems: any[] = [];
    for (const entry of rawList) {
      const lang = String(entry?.lang || '').toLowerCase();
      if (/^(zho|chi|zh|zht|zhs)/.test(lang)) {
        zhItems.push(entry);
      } else if (/^(eng|en)/.test(lang) && enItems.length < 8) {
        enItems.push(entry);
      }
    }

    const picked = [...zhItems.slice(0, 24), ...enItems];
    const seenUrls = new Set<string>();
    const results: OnlineSubtitleCandidate[] = [];

    for (const entry of picked) {
      const rawUrl = typeof entry?.url === 'string' ? entry.url.trim() : '';
      if (!rawUrl || seenUrls.has(rawUrl) || !isAllowedOnlineSubtitleUrl(rawUrl)) {
        continue;
      }
      seenUrls.add(rawUrl);

      const rawName = String(
        entry?.movieReleaseName ||
          entry?.subtitleFileName ||
          `OpenSubtitles ${entry?.id || ''}`
      );
      const ext = normalizeOnlineSubtitleExt(undefined, rawName) || 'srt';
      const isAdvanced = ADVANCED_EXTS.has(ext);
      const langMeta = classifySubtitleLanguage(rawName, [String(entry?.lang || '')]);
      const isRemuxOrBluray = /remux|bluray|uhd|2160p/i.test(rawName);

      results.push({
        id: `os_${entry?.id || results.length}`,
        provider: 'opensubtitles',
        providerLabel: 'OpenSubtitles',
        title: cleanDisplayTitle(rawName, 'OpenSubtitles 字幕'),
        language: langMeta.code,
        languageLabel: langMeta.label,
        format: ext,
        renderMode: isAdvanced ? 'jassub' : 'native',
        url: buildOnlineSubtitleProxyUrl({
          sourceUrl: rawUrl,
          format: ext,
          convertToVtt: !isAdvanced,
        }),
        ...(isAdvanced
          ? {
              fallbackUrl: buildOnlineSubtitleProxyUrl({
                sourceUrl: rawUrl,
                format: ext,
                convertToVtt: true,
              }),
              fallbackFormat: 'vtt',
            }
          : {}),
        // OpenSubtitles 中文原盘字幕微加权，与迅雷自然混排
        score:
          langMeta.priority * 10 +
          (isAdvanced ? 0 : 1) -
          (isRemuxOrBluray ? 3 : 0),
      });
    }

    return results;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export interface SearchOnlineSubtitlesParams {
  query: string;
  fileName?: string;
  year?: string;
  mediaType?: 'movie' | 'tv';
  season?: number;
  episode?: number;
  tmdbId?: number;
  imdbId?: string;
}

/**
 * 聚合搜索免 Key 免费在线字幕（迅雷影音 + OpenSubtitles v3）
 */
export async function searchOnlineSubtitles(
  params: SearchOnlineSubtitlesParams
): Promise<{
  items: OnlineSubtitleCandidate[];
  imdbId?: string;
  providers: {
    xunlei: number;
    opensubtitles: number;
  };
}> {
  const cleanQuery = (params.query || '').trim();
  const cleanFileName = (params.fileName || '').trim();
  const cleanYear = (params.year || '').trim();

  // 迅雷查询词：优先精准原盘文件名 + 中文片名（带年份更准）
  const xunleiQueries: string[] = [];
  if (cleanFileName && cleanFileName.toLowerCase() !== cleanQuery.toLowerCase()) {
    xunleiQueries.push(cleanFileName);
  }
  if (cleanQuery) {
    xunleiQueries.push(
      cleanYear && !cleanQuery.includes(cleanYear)
        ? `${cleanQuery} ${cleanYear}`
        : cleanQuery
    );
  }

  // 解析 IMDb ID（用于 OpenSubtitles v3）
  const imdbResolvePromise = (async () => {
    if (params.imdbId && /^tt\d+$/i.test(params.imdbId.trim())) {
      return {
        imdbId: params.imdbId.trim(),
        resolvedMediaType: params.mediaType || ('movie' as const),
      };
    }
    return resolveImdbIdViaTmdb({
      query: cleanQuery || cleanFileName,
      year: cleanYear || undefined,
      mediaType: params.mediaType,
      tmdbId: params.tmdbId,
    });
  })();

  const [xunleiItems, imdbMeta] = await Promise.all([
    searchXunleiSubtitles(xunleiQueries),
    imdbResolvePromise,
  ]);

  const openSubtitlesItems = imdbMeta
    ? await searchOpenSubtitlesV3({
        imdbId: imdbMeta.imdbId,
        mediaType: imdbMeta.resolvedMediaType,
        season: params.season,
        episode: params.episode,
      })
    : [];

  const merged = [...xunleiItems, ...openSubtitlesItems].sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.title.localeCompare(b.title);
  });

  // 限制返回最多 60 条，避免超大列表拖慢移动端滚动
  const limited = merged.slice(0, 60);

  return {
    items: limited,
    imdbId: imdbMeta?.imdbId,
    providers: {
      xunlei: xunleiItems.length,
      opensubtitles: openSubtitlesItems.length,
    },
  };
}
