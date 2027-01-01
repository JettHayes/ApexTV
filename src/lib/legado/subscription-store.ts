/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'crypto';

import type { AdminConfig } from '@/lib/admin.types';
import type { BookSource, LegadoBookSourceRule } from '@/lib/book.types';
import { BoundedCache } from '@/lib/bounded-cache';
import { decodeChunk, encodeChunk } from '@/lib/compressed-json';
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
  storageVersion?: string;
  needsSync?: boolean;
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

function positive(value: string | undefined, fallback: number, max: number) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? Math.min(n, max) : fallback;
}
const MB = 1024 * 1024;
const CHUNK_SIZE = Math.max(
  10,
  positive(process.env.LEGADO_SUBSCRIPTION_CHUNK_SIZE, 100, 200)
);
const TIMEOUT_MS = positive(
  process.env.LEGADO_SUBSCRIPTION_TIMEOUT_MS || process.env.LEGADO_TIMEOUT_MS,
  30000,
  120000
);
const MAX_BYTES = positive(
  process.env.LEGADO_SUBSCRIPTION_MAX_BYTES,
  20 * MB,
  32 * MB
);
const TTL = Math.max(
  60000,
  positive(process.env.LEGADO_SOURCES_CACHE_TTL_MS, 6 * 3600000, 24 * 3600000)
);
const MAX_RULES = 10000;
const MAX_NORMALIZED = 64 * MB;
const sourcesCache = new BoundedCache<BookSource[]>(16, 64 * MB);
const singleCache = new BoundedCache<BookSource | null>(256, 8 * MB);
const manifests = new BoundedCache<StoredManifest>(32);
const pendingLists = new Map<string, Promise<BookSource[]>>();
const pendingSingles = new Map<string, Promise<BookSource | null>>();
let epoch = 0;

async function shared<T>(
  pending: Map<string, Promise<T>>,
  key: string,
  load: () => Promise<T>
) {
  const existing = pending.get(key);
  if (existing) return existing;
  const task = load();
  pending.set(key, task);
  try {
    return await task;
  } finally {
    if (pending.get(key) === task) pending.delete(key);
  }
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

async function fetchTextWithRetry(
  url: string,
  retries = 2
): Promise<{ text: string; etag?: string; lastModified?: string }> {
  const safe = await validateProxyUrlServerSide(url);
  if (!safe) throw new Error('订阅地址未通过安全校验');

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      let target = url;
      let response: Response;
      for (let hop = 0; ; hop++) {
        response = await fetch(target, {
          redirect: 'manual',
          signal: controller.signal,
          cache: 'no-store',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36',
            Accept: 'application/json,text/plain,*/*',
          },
        });
        if (![301, 302, 303, 307, 308].includes(response.status)) break;
        await response.body?.cancel();
        const location = response.headers.get('location');
        if (hop >= 4 || !location) throw new Error('订阅重定向无效');
        target = new URL(location, target).href;
        if (!(await validateProxyUrlServerSide(target)))
          throw new Error('订阅重定向未通过安全校验');
      }
      if (!response.ok) throw new Error(`订阅请求失败: ${response.status}`);
      const contentLength = Number(
        response.headers.get('content-length') || '0'
      );
      if (contentLength > MAX_BYTES) throw new RangeError('订阅内容过大');
      const reader = response.body?.getReader();
      if (!reader) throw new Error('订阅内容为空');
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel();
          throw new RangeError('订阅内容过大');
        }
        chunks.push(value);
      }
      const text = Buffer.concat(chunks)
        .toString('utf8')
        .replace(/^\uFEFF/, '');
      return {
        text,
        etag: response.headers.get('etag') || undefined,
        lastModified: response.headers.get('last-modified') || undefined,
      };
    } catch (error) {
      if (error instanceof RangeError) throw error;
      lastError = error;
      if (attempt < retries) await wait(300 * (attempt + 1));
    } finally {
      clearTimeout(timeout);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('订阅请求失败');
}

function extractRuleList(input: any): LegadoBookSourceRule[] {
  if (Array.isArray(input))
    return input.filter((item) => item && typeof item === 'object');
  if (!input || typeof input !== 'object') return [];
  for (const key of ['data', 'sources', 'bookSources', 'items', 'list']) {
    if (Array.isArray(input[key]))
      return input[key].filter((item: any) => item && typeof item === 'object');
  }
  return [input];
}

function normalizeRule(
  rule: LegadoBookSourceRule,
  subId: string,
  index: number
): BookSource | null {
  const name = rule.bookSourceName || `Legado 书源 ${index + 1}`;
  const url = rule.bookSourceUrl || '';
  if (typeof url !== 'string' || !url.trim() || typeof name !== 'string')
    return null;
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

function namespace(item: LegadoSubscriptionMeta) {
  if (
    typeof item.id !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,128}$/.test(item.id) ||
    (item.storageVersion && !/^[a-f0-9-]{36}$/.test(item.storageVersion))
  )
    throw new Error('订阅标识无效');
  return item.storageVersion ? item.id + ':v:' + item.storageVersion : item.id;
}
function cacheKey(item: LegadoSubscriptionMeta) {
  return namespace(item) + '|' + (item.lastSuccessAt || item.lastSyncAt || 0);
}
function validateSources(
  value: unknown,
  expected?: number
): asserts value is BookSource[] {
  if (
    !Array.isArray(value) ||
    !value.length ||
    value.length > MAX_RULES ||
    (expected !== undefined && value.length !== expected) ||
    value.some(
      (s) =>
        !s ||
        typeof s.id !== 'string' ||
        !/^legado_[a-f0-9]{16}$/.test(s.id) ||
        s.type !== 'legado' ||
        typeof s.url !== 'string' ||
        !s.url ||
        s.legado?.bookSourceUrl !== s.url
    ) ||
    new Set(value.map((s) => s.id)).size !== value.length
  )
    throw new Error('订阅书源数据不完整或无效');
}

async function readManifest(item: LegadoSubscriptionMeta) {
  const key = cacheKey(item);
  const cached = manifests.get(key);
  if (cached) return cached;
  const start = epoch;
  const raw = await db.getGlobalValue(manifestKey(namespace(item)));
  if (!raw) throw new Error('订阅尚未同步或已失效');
  const m: StoredManifest = JSON.parse(raw);
  if (
    m.id !== item.id ||
    !Number.isSafeInteger(m.sourceCount) ||
    m.sourceCount < 1 ||
    m.sourceCount > MAX_RULES ||
    !Number.isSafeInteger(m.chunkCount) ||
    m.chunkCount < 1 ||
    m.chunkCount > m.sourceCount ||
    (item.storageVersion && (!m.hash || item.sourceCount !== m.sourceCount))
  )
    throw new Error('订阅清单无效');
  if (start === epoch) manifests.set(key, m, TTL);
  return m;
}

async function loadSources(item: LegadoSubscriptionMeta) {
  const key = cacheKey(item);
  const cached = sourcesCache.get(key);
  if (cached) return cached;
  return shared(pendingLists, key, async () => {
    const start = epoch;
    const m = await readManifest(item);
    const sources: BookSource[] = [];
    let size = 0;
    for (let index = 0; index < m.chunkCount; index++) {
      const raw = await db.getGlobalValue(chunkKey(namespace(item), index));
      if (!raw) throw new Error('订阅分片缺失，请重新同步');
      const chunk = await decodeChunk(raw, MAX_NORMALIZED);
      validateSources(chunk);
      size += Buffer.byteLength(JSON.stringify(chunk));
      if (
        size > MAX_NORMALIZED ||
        sources.length + chunk.length > m.sourceCount
      )
        throw new Error('订阅分片超限');
      sources.push(...chunk);
    }
    validateSources(sources, m.sourceCount);
    if (
      m.hash &&
      crypto
        .createHash('sha1')
        .update(JSON.stringify(sources))
        .digest('hex') !== m.hash
    )
      throw new Error('订阅分片校验失败');
    if (start === epoch) sourcesCache.set(key, sources, TTL, size);
    return sources;
  });
}

// 新分片和索引使用独立版本，清单写完后才允许配置指向它。
async function stage(
  item: LegadoSubscriptionMeta,
  sources: BookSource[],
  headers?: { etag?: string; lastModified?: string }
) {
  validateSources(sources);
  const serialized = JSON.stringify(sources);
  const size = Buffer.byteLength(serialized);
  if (size + sources.length > MAX_NORMALIZED)
    throw new Error('订阅规则总量过大');
  const meta = {
    ...item,
    sourceCount: sources.length,
    storageVersion: crypto.randomUUID(),
    needsSync: false,
  };
  const id = namespace(meta);
  const keys: string[] = [];
  const indexed = db.hasGlobalHashSupport();
  let count = 0;
  try {
    let chunk: BookSource[] = [];
    let bytes = 0;
    const flush = async () => {
      const key = chunkKey(id, count++);
      keys.push(key);
      await db.setGlobalValue(key, await encodeChunk(chunk, MAX_NORMALIZED));
      chunk = [];
      bytes = 0;
    };
    for (const source of sources) {
      const length = Buffer.byteLength(JSON.stringify(source));
      if (length > 4 * MB) throw new Error('单条书源超过 4 MiB');
      if (
        chunk.length &&
        (chunk.length >= CHUNK_SIZE || bytes + length > 4 * MB)
      )
        await flush();
      chunk.push(source);
      bytes += length;
    }
    if (chunk.length) await flush();
    if (indexed) {
      const key = sourcesHashKey(id);
      keys.push(key);
      let batch: Record<string, string> = {};
      let batchBytes = 0;
      for (const source of sources) {
        const field = await encodeChunk(source, 4 * MB);
        const cost =
          Buffer.byteLength(JSON.stringify(field)) + source.id.length + 8;
        if (
          batchBytes &&
          (Object.keys(batch).length >= 50 || batchBytes + cost > 6 * MB)
        ) {
          await db.setGlobalHashFields(key, batch);
          batch = {};
          batchBytes = 0;
        }
        batch[source.id] = field;
        batchBytes += cost;
      }
      if (batchBytes) await db.setGlobalHashFields(key, batch);
    }
    const m: StoredManifest = {
      id: item.id,
      url: item.url,
      name: item.name,
      hash: crypto.createHash('sha1').update(serialized).digest('hex'),
      sourceCount: sources.length,
      chunkCount: count,
      updatedAt: Date.now(),
      etag: headers?.etag,
      lastModified: headers?.lastModified,
      hasSourceIndex: indexed,
      compressed: true,
    };
    keys.push(manifestKey(id));
    await db.setGlobalValue(manifestKey(id), JSON.stringify(m));
    manifests.set(cacheKey(meta), m, TTL);
    sourcesCache.set(cacheKey(meta), sources, TTL, size);
    return meta;
  } catch (error) {
    for (const key of keys)
      await db.deleteGlobalValue(key).catch(() => undefined);
    throw error;
  }
}

async function retire(item: LegadoSubscriptionMeta, immediate = false) {
  if (item.needsSync) return;
  try {
    const m = await readManifest(item);
    const id = namespace(item);
    const keys = Array.from({ length: m.chunkCount }, (_, index) =>
      chunkKey(id, index)
    );
    if (m.hasSourceIndex) keys.push(sourcesHashKey(id));
    keys.push(manifestKey(id));
    for (const key of keys) {
      // 给尚持有旧配置的实例保留读取窗口。
      if (immediate || !(await db.expireGlobalValue(key, 3600)))
        await db.deleteGlobalValue(key);
    }
  } catch {
    console.warn('旧订阅分片回收未完成');
  }
}

async function findSource(sourceId: string, items: LegadoSubscriptionMeta[]) {
  let failure: unknown;
  for (const item of items) {
    try {
      let list = sourcesCache.get(cacheKey(item));
      if (!list && db.hasGlobalHashSupport()) {
        const raw = await db.getGlobalHashField(
          sourcesHashKey(namespace(item)),
          sourceId
        );
        if (raw) {
          const hit = await decodeChunk(raw, MAX_NORMALIZED);
          validateSources([hit]);
          const source = hit as BookSource;
          if (source.id !== sourceId) throw new Error('书源索引不匹配');
          if (source.enabled !== false) return source;
          continue;
        }
        if ((await readManifest(item)).hasSourceIndex) continue;
      }
      list ??= await loadSources(item);
      const hit = list.find((s) => s.id === sourceId && s.enabled !== false);
      if (hit) return hit;
    } catch (error) {
      failure = error;
    }
  }
  if (failure) throw failure;
  return null;
}

function subscriptions(config: AdminConfig) {
  return config.OPDSConfig?.LegadoSubscriptions || [];
}
type BackupEntry = { id: string; sources: BookSource[] };
function validateBackup(config: AdminConfig, entries: unknown) {
  const items = subscriptions(config);
  if (new Set(items.map((i) => i.id)).size !== items.length)
    throw new Error('重复的订阅');
  for (const item of items) namespace({ ...item, storageVersion: undefined });
  const result = new Map<string, BookSource[]>();
  if (entries === undefined) return result;
  if (!Array.isArray(entries)) throw new Error('订阅备份格式错误');
  for (const entry of entries) {
    const item = items.find((i) => i.id === entry?.id);
    if (!item || item.needsSync || result.has(item.id))
      throw new Error('订阅备份与配置不符');
    validateSources(entry.sources, item.sourceCount);
    if (
      Buffer.byteLength(JSON.stringify(entry.sources)) + entry.sources.length >
        MAX_NORMALIZED ||
      entry.sources.some(
        (s: BookSource) => Buffer.byteLength(JSON.stringify(s)) > 4 * MB
      )
    )
      throw new Error('订阅备份过大');
    result.set(item.id, entry.sources);
  }
  if (items.some((i) => !i.needsSync && !result.has(i.id)))
    throw new Error('订阅备份缺少书源');
  return result;
}

export const legadoSubscriptionStore = {
  makeId: subscriptionId,
  retire,
  validateBackup,
  async exportRules(config: AdminConfig) {
    const result: BackupEntry[] = [];
    for (const item of subscriptions(config)) {
      if (!item.needsSync)
        result.push({ id: item.id, sources: await loadSources(item) });
    }
    validateBackup(config, result);
    return result;
  },
  async restoreRules(config: AdminConfig, entries: unknown) {
    const data = validateBackup(config, entries);
    const staged: LegadoSubscriptionMeta[] = [];
    try {
      for (const item of subscriptions(config)) {
        const sources = data.get(item.id);
        if (!sources) {
          delete item.storageVersion;
          Object.assign(item, {
            sourceCount: 0,
            needsSync: true,
            lastError: '备份未包含书源，请重新同步',
          });
          continue;
        }
        const next = await stage(item, sources);
        staged.push(next);
        Object.assign(item, next);
      }
    } catch (error) {
      for (const item of staged) await retire(item, true);
      throw error;
    }
  },
  async sync(
    config: AdminConfig,
    input: { id?: string; name: string; url: string }
  ): Promise<LegadoSubscriptionMeta> {
    const url = input.url.trim();
    if (!url) throw new Error('订阅 URL 不能为空');
    const id = input.id || subscriptionId(url, input.name);
    const previous = subscriptions(config).find((i) => i.id === id);
    const response = await fetchTextWithRetry(url);
    let parsed: unknown;
    try {
      parsed = JSON.parse(response.text);
    } catch {
      throw new Error('订阅内容不是合法 JSON');
    }
    const rules = extractRuleList(parsed);
    if (rules.length > MAX_RULES) throw new Error('订阅最多支持 10000 条书源');
    const sources = rules
      .map((rule, i) => normalizeRule(rule, id, i))
      .filter((s): s is BookSource => !!s);
    const now = Date.now();
    const meta = await stage(
      {
        id,
        name: input.name,
        url,
        enabled: previous?.enabled !== false,
        lastSyncAt: now,
        lastSuccessAt: now,
        lastError: '',
      },
      sources,
      response
    );
    const conflict = new Error('订阅已变更，请刷新重试');
    try {
      await db.updateAdminConfig((latest) => {
        latest.OPDSConfig ??= { Enabled: false, Sources: [] };
        const opds = latest.OPDSConfig;
        const list = (opds.LegadoSubscriptions ??= []);
        const current = list.find((i) => i.id === id);
        if (
          current?.url !== previous?.url ||
          current?.storageVersion !== previous?.storageVersion ||
          current?.lastSuccessAt !== previous?.lastSuccessAt
        )
          throw conflict;
        if (current) {
          meta.enabled = current.enabled !== false;
          Object.assign(current, meta);
        } else list.push(meta);
      });
    } catch (error) {
      // 超时可能发生在提交之后，只有确定未发布的版本才能立即删除。
      if (error === conflict) await retire(meta, true);
      throw error;
    }
    if (previous) await retire(previous);
    return meta;
  },
  async getSourceById(
    sourceId: string,
    subscriptions: LegadoSubscriptionMeta[] = []
  ) {
    if (!/^legado_[0-9a-f]{16}$/.test(sourceId)) return null;
    const items = subscriptions.filter(
      (i) => i.enabled !== false && !i.needsSync
    );
    if (!items.length) return null;
    const key = sourceId + '|' + items.map(cacheKey).join(',');
    const cached = singleCache.get(key);
    if (cached !== undefined) return cached;
    return shared(pendingSingles, key, async () => {
      const start = epoch;
      const hit = await findSource(sourceId, items);
      if (start === epoch)
        singleCache.set(
          key,
          hit,
          hit ? TTL : 30000,
          Buffer.byteLength(JSON.stringify(hit)) + key.length
        );
      return hit;
    });
  },
  async getSourcesForSubscriptions(items: LegadoSubscriptionMeta[] = []) {
    const sources: BookSource[] = [];
    for (const item of items)
      if (item.enabled !== false && !item.needsSync)
        sources.push(...(await loadSources(item)));
    return sources.filter((s) => s.enabled !== false);
  },
  clearCache() {
    epoch++;
    pendingLists.clear();
    pendingSingles.clear();
    manifests.clear();
    sourcesCache.clear();
    singleCache.clear();
  },
};
