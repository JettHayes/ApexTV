/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'crypto';
import zlib from 'zlib';

import type { AdminConfig } from '@/lib/admin.types';
import type { BookSource, LegadoBookSourceRule } from '@/lib/book.types';
import { db } from '@/lib/db';
import { validateProxyUrlServerSide } from '@/lib/server/ssrf';

export interface LegadoSubscriptionMeta {
  id: string;
  name: string;
  url: string;
  enabled?: boolean;
  sourceCount?: number;
  lastSyncAt?: number;
  lastSuccessAt?: number;
  lastError?: string;
}

interface StoredManifest {
  id: string;
  name: string;
  url: string;
  hash: string;
  sourceCount: number;
  chunkCount: number;
  updatedAt: number;
  etag?: string;
  lastModified?: string;
  hasSourceIndex?: boolean;
  compressed?: boolean;
}

const CHUNK_SIZE = Number(process.env.LEGADO_SUBSCRIPTION_CHUNK_SIZE || 100);
const HASH_BATCH_SIZE = 50;
const TIMEOUT_MS = Number(process.env.LEGADO_SUBSCRIPTION_TIMEOUT_MS || process.env.LEGADO_TIMEOUT_MS || 30000);
const MAX_BYTES = Number(process.env.LEGADO_SUBSCRIPTION_MAX_BYTES || 20 * 1024 * 1024);
const SOURCES_CACHE_TTL_MS = Math.max(
  60_000,
  Number(process.env.LEGADO_SOURCES_CACHE_TTL_MS || 6 * 60 * 60 * 1000)
);
const GZIP_PREFIX = 'gz1:';
const sourcesCache = new Map<string, { sources: BookSource[]; expiresAt: number }>();
const sourcesLoadPromises = new Map<string, Promise<BookSource[]>>();
const singleSourceCache = new Map<string, { source: BookSource | null; expiresAt: number }>();
const singleSourceLoadPromises = new Map<string, Promise<BookSource | null>>();
const manifestCache = new Map<string, { manifest: StoredManifest | null; expiresAt: number }>();

function encodeCompressedJson(value: unknown): string {
  const raw = JSON.stringify(value);
  if (raw.length < 512) return raw;
  try {
    const gz = zlib.gzipSync(Buffer.from(raw, 'utf8'), { level: 6 });
    const encoded = GZIP_PREFIX + gz.toString('base64');
    return encoded.length < raw.length ? encoded : raw;
  } catch {
    return raw;
  }
}

function decodeCompressedJson<T>(raw: string): T {
  if (raw.startsWith(GZIP_PREFIX)) {
    const inflated = zlib.gunzipSync(Buffer.from(raw.slice(GZIP_PREFIX.length), 'base64')).toString('utf8');
    return JSON.parse(inflated) as T;
  }
  return JSON.parse(raw) as T;
}

function stableId(input: string) {
  return crypto.createHash('sha1').update(input).digest('hex').slice(0, 16);
}

function subscriptionId(url: string, name?: string) {
  return `legado_sub_${stableId(`${name || ''}|${url}`)}`;
}

function manifestKey(id: string) {
  return `legado:subscription:${id}:manifest`;
}

function chunkKey(id: string, index: number) {
  return `legado:subscription:${id}:chunk:${index}`;
}

function sourcesHashKey(id: string) {
  return `legado:subscription:${id}:sources`;
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchTextWithRetry(url: string, retries = 2): Promise<{ text: string; etag?: string; lastModified?: string }> {
  const safe = await validateProxyUrlServerSide(url);
  if (!safe) throw new Error('订阅地址未通过安全校验');

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        cache: 'no-store',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
          Accept: 'application/json,text/plain,*/*',
        },
      });
      if (!response.ok) throw new Error(`订阅请求失败: ${response.status}`);
      const contentLength = Number(response.headers.get('content-length') || '0');
      if (contentLength > MAX_BYTES) throw new Error('订阅内容过大');
      const text = await response.text();
      if (text.length > MAX_BYTES) throw new Error('订阅内容过大');
      return {
        text,
        etag: response.headers.get('etag') || undefined,
        lastModified: response.headers.get('last-modified') || undefined,
      };
    } catch (error) {
      lastError = error;
      if (attempt < retries) await wait(300 * (attempt + 1));
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('订阅请求失败');
}

function extractRuleList(input: any): LegadoBookSourceRule[] {
  if (Array.isArray(input)) return input.filter((item) => item && typeof item === 'object');
  if (!input || typeof input !== 'object') return [];
  for (const key of ['data', 'sources', 'bookSources', 'items', 'list']) {
    if (Array.isArray(input[key])) return input[key].filter((item: any) => item && typeof item === 'object');
  }
  return [input];
}

function normalizeRule(rule: LegadoBookSourceRule, subId: string, index: number): BookSource | null {
  const name = rule.bookSourceName || `Legado 书源 ${index + 1}`;
  const url = rule.bookSourceUrl || '';
  if (!url) return null;
  return {
    id: `legado_${stableId(`${subId}|${name}|${url}|${index}`)}`,
    name,
    type: 'legado',
    url,
    enabled: rule.enabled !== false,
    authMode: 'none',
    username: '',
    password: '',
    headerName: '',
    headerValue: '',
    searchTemplate: '',
    preferFormat: ['epub'],
    language: '',
    legado: rule,
  };
}

async function readManifest(id: string, version?: number): Promise<StoredManifest | null> {
  if (version !== undefined) {
    const mKey = `${id}|${version}`;
    const cached = manifestCache.get(mKey);
    if (cached && cached.expiresAt > Date.now()) return cached.manifest;
    const raw = await db.getGlobalValue(manifestKey(id));
    let manifest: StoredManifest | null = null;
    if (raw) {
      try {
        manifest = JSON.parse(raw) as StoredManifest;
      } catch {
        manifest = null;
      }
    }
    if (manifestCache.size >= 32) {
      const oldest = manifestCache.keys().next().value;
      if (oldest) manifestCache.delete(oldest);
    }
    manifestCache.set(mKey, { manifest, expiresAt: Date.now() + SOURCES_CACHE_TTL_MS });
    return manifest;
  }
  const raw = await db.getGlobalValue(manifestKey(id));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredManifest;
  } catch {
    return null;
  }
}

async function readSourcesFromDb(id: string, version?: number): Promise<BookSource[]> {
  const manifest = await readManifest(id, version);
  if (!manifest) throw new Error('订阅规则尚未完整加载，请重新同步订阅');
  const chunks = await Promise.all(
    Array.from({ length: manifest.chunkCount }, async (_, index) => {
      const raw = await db.getGlobalValue(chunkKey(id, index));
      if (!raw) throw new Error('订阅规则分片缺失，请重新同步订阅');
      try {
        const parsed = decodeCompressedJson<unknown>(raw);
        if (!Array.isArray(parsed)) throw new Error('invalid chunk');
        return parsed as BookSource[];
      } catch {
        throw new Error('订阅规则分片损坏，请重新同步订阅');
      }
    })
  );
  return chunks.flat();
}

export const legadoSubscriptionStore = {
  makeId: subscriptionId,

  async sync(input: { id?: string; name?: string; url: string }): Promise<LegadoSubscriptionMeta> {
    const url = input.url.trim();
    if (!url) throw new Error('订阅 URL 不能为空');
    const id = input.id || subscriptionId(url, input.name);
    const name = input.name?.trim() || 'Legado 订阅';
    const previous = await readManifest(id);
    const { text, etag, lastModified } = await fetchTextWithRetry(url);
    let parsed: any;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error('订阅内容不是合法 JSON');
    }
    const rules = extractRuleList(parsed);
    const sources = rules.map((rule, index) => normalizeRule(rule, id, index)).filter((item): item is BookSource => !!item);
    if (sources.length === 0) throw new Error('订阅内没有识别到有效 Legado 书源');

    const chunkCount = Math.ceil(sources.length / CHUNK_SIZE);
    const hash = crypto.createHash('sha1').update(JSON.stringify(sources)).digest('hex');
    for (let index = 0; index < chunkCount; index += 1) {
      const slice = sources.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE);
      await db.setGlobalValue(chunkKey(id, index), encodeCompressedJson(slice));
    }
    if (previous && previous.chunkCount > chunkCount) {
      for (let index = chunkCount; index < previous.chunkCount; index += 1) {
        await db.deleteGlobalValue(chunkKey(id, index));
      }
    }

    let hasSourceIndex = false;
    if (db.hasGlobalHashSupport()) {
      await db.deleteGlobalHash(sourcesHashKey(id));
      for (let offset = 0; offset < sources.length; offset += HASH_BATCH_SIZE) {
        const batch: Record<string, string> = {};
        for (const source of sources.slice(offset, offset + HASH_BATCH_SIZE)) {
          batch[source.id] = encodeCompressedJson(source);
        }
        await db.setGlobalHashFields(sourcesHashKey(id), batch);
      }
      hasSourceIndex = true;
    }

    const manifest: StoredManifest = {
      id,
      name,
      url,
      hash,
      sourceCount: sources.length,
      chunkCount,
      updatedAt: Date.now(),
      etag,
      lastModified,
      hasSourceIndex,
      compressed: true,
    };
    await db.setGlobalValue(manifestKey(id), JSON.stringify(manifest));
    this.clearCache(id);
    sourcesCache.set(`${id}|${manifest.updatedAt}`, {
      sources,
      expiresAt: Date.now() + SOURCES_CACHE_TTL_MS,
    });
    manifestCache.set(`${id}|${manifest.updatedAt}`, {
      manifest,
      expiresAt: Date.now() + SOURCES_CACHE_TTL_MS,
    });
    return { id, name, url, enabled: true, sourceCount: sources.length, lastSyncAt: manifest.updatedAt, lastSuccessAt: manifest.updatedAt, lastError: '' };
  },

  async getSources(id: string, version?: number): Promise<BookSource[]> {
    const key = `${id}|${version || 0}`;
    const cached = sourcesCache.get(key);
    if (cached && cached.expiresAt > Date.now()) return cached.sources;

    const pending = sourcesLoadPromises.get(key);
    if (pending) return pending;

    const promise = readSourcesFromDb(id, version)
      .then((sources) => {
        if (sourcesCache.size >= 16) {
          const oldest = sourcesCache.keys().next().value;
          if (oldest) sourcesCache.delete(oldest);
        }
        sourcesCache.set(key, { sources, expiresAt: Date.now() + SOURCES_CACHE_TTL_MS });
        sourcesLoadPromises.delete(key);
        return sources;
      })
      .catch((error) => {
        sourcesLoadPromises.delete(key);
        throw error;
      });
    sourcesLoadPromises.set(key, promise);
    return promise;
  },

  async getSourceById(
    sourceId: string,
    subscriptions: LegadoSubscriptionMeta[] = []
  ): Promise<BookSource | null> {
    const enabled = subscriptions.filter((item) => item.enabled !== false);
    if (enabled.length === 0) return null;

    const now = Date.now();
    // 1. 先检查单条书源缓存
    const versionSignature = enabled
      .map((item) => `${item.id}:${item.lastSuccessAt || item.lastSyncAt || 0}`)
      .join(',');
    const cacheKey = `${sourceId}|${versionSignature}`;
    const cachedSingle = singleSourceCache.get(cacheKey);
    if (cachedSingle && cachedSingle.expiresAt > now) {
      return cachedSingle.source;
    }

    // 2. 若某订阅全量已在当前实例内存中，直接 O(n) 内存命中，不触发任何 Redis 读取
    let allWarmInMemory = true;
    for (const item of enabled) {
      const subKey = `${item.id}|${item.lastSuccessAt || item.lastSyncAt || 0}`;
      const subCached = sourcesCache.get(subKey);
      if (subCached && subCached.expiresAt > now) {
        const hit = subCached.sources.find(
          (source) => source.id === sourceId && source.enabled !== false
        );
        if (hit) {
          if (singleSourceCache.size >= 256) {
            const oldest = singleSourceCache.keys().next().value;
            if (oldest) singleSourceCache.delete(oldest);
          }
          singleSourceCache.set(cacheKey, {
            source: hit,
            expiresAt: now + SOURCES_CACHE_TTL_MS,
          });
          return hit;
        }
      } else {
        allWarmInMemory = false;
      }
    }
    if (allWarmInMemory) {
      singleSourceCache.set(cacheKey, {
        source: null,
        expiresAt: now + SOURCES_CACHE_TTL_MS,
      });
      return null;
    }

    const pending = singleSourceLoadPromises.get(cacheKey);
    if (pending) return pending;

    const promise = (async (): Promise<BookSource | null> => {
      // 3. 快路径：走 Redis Hash 按 sourceId 精准单条 HGET（约 1~2 KB），避免拉取整包数 MB 分片
      if (db.hasGlobalHashSupport()) {
        const hits = await Promise.all(
          enabled.map(async (item) => {
            try {
              const raw = await db.getGlobalHashField(
                sourcesHashKey(item.id),
                sourceId
              );
              if (!raw) return null;
              const parsed = decodeCompressedJson<BookSource>(raw);
              return parsed && parsed.enabled !== false ? parsed : null;
            } catch {
              return null;
            }
          })
        );
        const found = hits.find(Boolean) || null;
        if (found) return found;
      }

      // 4. 兼容降级：仅对尚未建立单条 Hash 索引的旧订阅回退读取分片（避免新订阅误拉全量）
      for (const item of enabled) {
        const version = item.lastSuccessAt || item.lastSyncAt || 0;
        const manifest = await readManifest(item.id, version);
        if (manifest?.hasSourceIndex && db.hasGlobalHashSupport()) {
          continue;
        }
        try {
          const sources = await this.getSources(item.id, version);
          const hit = sources.find(
            (source) => source.id === sourceId && source.enabled !== false
          );
          if (hit) return hit;
        } catch {
          // 单个订阅异常不影响其余订阅查找
        }
      }

      return null;
    })()
      .then((source) => {
        if (singleSourceCache.size >= 256) {
          const oldest = singleSourceCache.keys().next().value;
          if (oldest) singleSourceCache.delete(oldest);
        }
        singleSourceCache.set(cacheKey, {
          source,
          expiresAt: Date.now() + SOURCES_CACHE_TTL_MS,
        });
        singleSourceLoadPromises.delete(cacheKey);
        return source;
      })
      .catch((error) => {
        singleSourceLoadPromises.delete(cacheKey);
        throw error;
      });

    singleSourceLoadPromises.set(cacheKey, promise);
    return promise;
  },

  async getSourcesForSubscriptions(subscriptions: LegadoSubscriptionMeta[] = []): Promise<BookSource[]> {
    const enabled = subscriptions.filter((item) => item.enabled !== false);
    const groups = await Promise.all(enabled.map((item) => this.getSources(item.id, item.lastSuccessAt || item.lastSyncAt)));
    return groups.flat().filter((source) => source.enabled !== false);
  },

  async delete(id: string): Promise<void> {
    this.clearCache(id);
    const manifest = await readManifest(id);
    if (manifest) {
      for (let index = 0; index < manifest.chunkCount; index += 1) {
        await db.deleteGlobalValue(chunkKey(id, index));
      }
    }
    if (db.hasGlobalHashSupport()) {
      await db.deleteGlobalHash(sourcesHashKey(id));
    }
    await db.deleteGlobalValue(manifestKey(id));
  },

  clearCache(id?: string): void {
    singleSourceLoadPromises.clear();
    singleSourceCache.clear();
    if (id) {
      for (const key of Array.from(sourcesLoadPromises.keys())) if (key.startsWith(`${id}|`)) sourcesLoadPromises.delete(key);
      for (const key of Array.from(sourcesCache.keys())) if (key.startsWith(`${id}|`)) sourcesCache.delete(key);
      for (const key of Array.from(manifestCache.keys())) if (key.startsWith(`${id}|`)) manifestCache.delete(key);
      return;
    }
    sourcesLoadPromises.clear();
    sourcesCache.clear();
    manifestCache.clear();
  },

  mergeMeta(config: AdminConfig, meta: LegadoSubscriptionMeta): AdminConfig {
    const opds = config.OPDSConfig || { Enabled: false, Sources: [], CacheTTL: 10 * 60 * 1000 };
    const list = opds.LegadoSubscriptions || [];
    const next = list.some((item) => item.id === meta.id)
      ? list.map((item) => item.id === meta.id ? { ...item, ...meta } : item)
      : [...list, meta];
    return { ...config, OPDSConfig: { ...opds, LegadoSubscriptions: next } };
  },
};
