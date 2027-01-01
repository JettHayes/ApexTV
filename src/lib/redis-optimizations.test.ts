/** @jest-environment node */

import { updateStoredAdminConfig } from './admin-config-update';
import type { AdminConfig } from './admin.types';
import { BoundedCache } from './bounded-cache';
import {
  decodeChunk,
  decodeCompressedJson,
  encodeChunk,
  encodeCompressedJson,
} from './compressed-json';
import { db } from './db';
import { legadoSubscriptionStore as store } from './legado/subscription-store';

jest.mock('./db', () => ({
  db: {
    hasGlobalHashSupport: () => true,
    getGlobalHashField: jest.fn(),
    getGlobalValue: jest.fn(),
    setGlobalValue: jest.fn(),
    deleteGlobalValue: jest.fn(),
    setGlobalHashFields: jest.fn(),
    updateAdminConfig: jest.fn(),
  },
}));
jest.mock('./server/ssrf', () => ({
  validateProxyUrlServerSide: async () => true,
}));

it('uses UTF-8 bytes, preserves legacy JSON and bounds expansion on both read paths', async () => {
  const value = { text: '源'.repeat(220) };
  const raw = encodeCompressedJson(value);
  expect(raw.startsWith('gz1:')).toBe(true);
  expect(decodeCompressedJson(raw)).toEqual(value);
  expect(decodeCompressedJson(JSON.stringify(value))).toEqual(value);
  expect(await decodeChunk(await encodeChunk(value, 1024), 1024)).toEqual(
    value
  );
  expect(() => decodeCompressedJson(raw, 512)).toThrow();
  await expect(decodeChunk(raw, 512)).rejects.toThrow();
  expect(() => decodeCompressedJson('gz1:bad')).toThrow();
  expect(encodeCompressedJson(42)).toBe('42');
});

it('retries CAS against the exact stored bytes and preserves a concurrent edit', async () => {
  let raw = '  {"ConfigFile":"old"}  ';
  let attempts = 0;
  const saved = await updateStoredAdminConfig(
    async () => raw,
    async (expected, next) => {
      expect(expected).toBe(raw);
      if (++attempts === 1) {
        raw = encodeCompressedJson({
          ConfigFile: 'other',
          extra: '源'.repeat(900),
        });
        return false;
      }
      raw = next;
      return true;
    },
    (cfg) => {
      cfg.ConfigFile += '!';
    },
    {
      parse: (value) => decodeCompressedJson<AdminConfig>(value),
      serialize: (value) => encodeCompressedJson(value),
    }
  );
  expect(attempts).toBe(2);
  expect(saved.ConfigFile).toBe('other!');
  expect(decodeCompressedJson(raw)).toEqual(saved);
});

it('bounds negative entries and evicts by recency and total size', () => {
  const cache = new BoundedCache<number | null>(2, 4);
  cache.set('a', null, 10000, 2);
  cache.set('b', 1, 10000, 2);
  expect(cache.get('a')).toBeNull();
  cache.set('c', 2, 10000, 2);
  expect(cache.get('b')).toBeUndefined();
  cache.set('large', 3, 10000, 5);
  expect(cache.get('large')).toBeUndefined();
  cache.set('a', 0, 0);
  expect(cache.get('a')).toBeUndefined();
});

const item = {
  id: 'legado_sub_a',
  name: '测试',
  url: 'https://example.invalid/sub',
  sourceCount: 1,
};
const source = {
  id: 'legado_1234567890abcdef',
  name: '书',
  type: 'legado',
  url: item.url,
  legado: { bookSourceUrl: item.url },
};
beforeEach(() => {
  jest.clearAllMocks();
  store.clearCache();
});

it('coalesces single lookups and does not cache transient HGET failures as misses', async () => {
  const get = jest.mocked(db.getGlobalHashField);
  get
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(JSON.stringify(source));
  await expect(store.getSourceById(source.id, [item])).rejects.toThrow(
    'offline'
  );
  const results = await Promise.all(
    Array.from({ length: 50 }, () => store.getSourceById(source.id, [item]))
  );
  expect(results[0]).toEqual(source);
  expect(get).toHaveBeenCalledTimes(2);
  expect(db.getGlobalValue).not.toHaveBeenCalled();
});

it('does not publish a partially staged index', async () => {
  const original = global.fetch;
  try {
    global.fetch = async () => Response.json([source.legado]);
    jest.mocked(db.setGlobalValue).mockResolvedValue(undefined);
    jest.mocked(db.deleteGlobalValue).mockResolvedValue(undefined);
    jest
      .mocked(db.setGlobalHashFields)
      .mockRejectedValueOnce(new Error('interrupted'));
    await expect(store.sync({} as AdminConfig, item)).rejects.toThrow(
      'interrupted'
    );
    expect(db.updateAdminConfig).not.toHaveBeenCalled();
    expect(db.deleteGlobalValue).toHaveBeenCalledTimes(2);
  } finally {
    global.fetch = original;
  }
});

it('rejects incomplete new backups and marks metadata-only backups for re-sync', async () => {
  const config = {
    OPDSConfig: { Enabled: true, LegadoSubscriptions: [{ ...item }] },
  } as AdminConfig;
  expect(() => store.validateBackup(config, [])).toThrow();
  await store.restoreRules(config, undefined);
  expect(config.OPDSConfig?.LegadoSubscriptions?.[0].needsSync).toBe(true);
  expect(
    await store.getSourceById(source.id, config.OPDSConfig?.LegadoSubscriptions)
  ).toBeNull();
  expect(db.getGlobalHashField).not.toHaveBeenCalled();
});
