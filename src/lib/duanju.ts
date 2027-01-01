/* eslint-disable @typescript-eslint/no-explicit-any,no-console */

import { createHash } from 'crypto';

import { API_CONFIG, getAvailableApiSites, getCacheTime } from '@/lib/config';
import { db } from '@/lib/db';
import { parseJsonLosslessIntegers } from '@/lib/json';
import { isDuanjuTypeName } from '@/lib/duanju.client';

export { isDuanjuTypeName };

interface CmsClassResponse {
  class?: Array<{
    type_id: string | number;
    type_name: string;
  }>;
}

export interface DuanjuSource {
  key: string;
  name: string;
  api: string;
  typeId?: string;
  typeName?: string;
}

const parsedDuanjuCacheSeconds = Number(process.env.DUANJU_CACHE_SECONDS);
const DUANJU_CACHE_TTL_MS =
  process.env.DUANJU_CACHE_SECONDS !== undefined &&
  process.env.DUANJU_CACHE_SECONDS.trim() !== '' &&
  Number.isFinite(parsedDuanjuCacheSeconds) &&
  parsedDuanjuCacheSeconds >= 0
    ? parsedDuanjuCacheSeconds * 1000
    : 30 * 60 * 1000;

interface Snapshot {
  version: string;
  expiresAt: number;
  data: DuanjuSource[];
}
const KEY = 'duanju:v2';
let epoch = 0;
let cached: Snapshot | undefined;
let pending: { version: string; task: Promise<DuanjuSource[]> } | undefined;

export function invalidateDuanjuSourcesCache() {
  epoch++;
  cached = undefined;
  pending = undefined;
}

export async function clearStoredDuanjuSources() {
  invalidateDuanjuSourcesCache();
  await Promise.all([
    db.deleteGlobalValue(KEY),
    db.deleteGlobalValue('duanju'),
  ]);
}

export async function getDuanjuCacheTime() {
  const remaining = cached ? Math.max(0, cached.expiresAt - Date.now()) : 0;
  return Math.max(
    0,
    Math.min(await getCacheTime(), 300, Math.floor(remaining / 1000))
  );
}

type Sites = Awaited<ReturnType<typeof getAvailableApiSites>>;
export async function getDuanjuSources(): Promise<DuanjuSource[]> {
  const start = epoch;
  const sites = await getAvailableApiSites();
  if (start !== epoch) return getDuanjuSources();
  const version = createHash('sha256')
    .update(JSON.stringify(sites.map((s) => [s.key, s.name, s.api])))
    .digest('hex');
  if (cached?.version === version && cached.expiresAt > Date.now())
    return cached.data;
  if (pending?.version === version) return pending.task;
  const task = loadSources(sites, version, ++epoch);
  pending = { version, task };
  try {
    return await task;
  } finally {
    if (pending?.task === task) pending = undefined;
  }
}

async function loadSources(sites: Sites, version: string, start: number) {
  const ttl = Math.min(DUANJU_CACHE_TTL_MS, 86400000);
  if (ttl > 0) {
    try {
      const raw = await db.getGlobalValue(KEY);
      const snapshot: Snapshot | undefined = raw ? JSON.parse(raw) : undefined;
      if (
        snapshot?.version === version &&
        snapshot.expiresAt > Date.now() &&
        snapshot.expiresAt <= Date.now() + ttl &&
        Array.isArray(snapshot.data) &&
        snapshot.data.every(
          (s) =>
            s?.typeId &&
            sites.some((site) => site.key === s.key && site.api === s.api)
        )
      ) {
        if (start === epoch) cached = snapshot;
        return snapshot.data;
      }
    } catch {
      console.warn('短剧缓存读取失败，重新筛选');
    }
  }
  let successes = 0;
  const results = await Promise.all(
    sites.map(async (source) => {
      try {
        const response = await fetch(source.api + '?ac=list', {
          headers: API_CONFIG.search.headers,
          signal: AbortSignal.timeout(5000),
          cache: 'no-store',
        });
        if (!response.ok) return;
        const data = parseJsonLosslessIntegers<CmsClassResponse>(
          await response.text()
        );
        if (!Array.isArray(data.class)) return;
        const type = data.class.find(
          (item) =>
            item.type_id != null && isDuanjuTypeName(item.type_name || '')
        );
        successes++;
        if (type)
          return {
            key: source.key,
            name: source.name,
            api: source.api,
            typeId: String(type.type_id),
            typeName: type.type_name,
          };
      } catch {
        return;
      }
    })
  );
  const data: DuanjuSource[] = results.flatMap((s) => (s ? [s] : []));
  if (start !== epoch || !ttl) return data;
  if (!successes && sites.length) {
    // 上游全部异常时只在本实例短暂退避，不能污染共享缓存。
    const fallback = cached?.version === version ? cached.data : [];
    cached = { version, expiresAt: Date.now() + 30000, data: fallback };
    return fallback;
  }
  const lifetime =
    successes < sites.length && data.length === 0 ? Math.min(ttl, 60000) : ttl;
  const snapshot = { version, expiresAt: Date.now() + lifetime, data };
  cached = snapshot;
  try {
    await db.setGlobalValue(KEY, JSON.stringify(snapshot));
  } catch {
    console.warn('短剧缓存写入失败');
  }
  return data;
}
