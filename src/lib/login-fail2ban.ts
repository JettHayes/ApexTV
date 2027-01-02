import { isIP } from 'net';
import type { NextRequest } from 'next/server';

const WINDOW_MS = 10 * 60 * 1000;
const IP_MAX_FAILURES = 5;
const IP_BAN_DURATIONS_MS = [
  15 * 60 * 1000,
  60 * 60 * 1000,
  6 * 60 * 60 * 1000,
];
const USER_WINDOW_MS = 10 * 60 * 1000;
const USER_MAX_FAILURES = 8;
const USER_BAN_DURATIONS_MS = [
  15 * 60 * 1000,
  30 * 60 * 1000,
  60 * 60 * 1000,
];
const CLEANUP_INTERVAL_MS = 10 * 60 * 1000;
const RECORD_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_RECORDS = 2000;
const MAX_IP_LENGTH = 45;

interface BucketPolicy {
  windowMs: number;
  maxFailures: number;
  banDurationsMs: readonly number[];
}

const IP_BUCKET_POLICY: BucketPolicy = {
  windowMs: WINDOW_MS,
  maxFailures: IP_MAX_FAILURES,
  banDurationsMs: IP_BAN_DURATIONS_MS,
};

const USER_BUCKET_POLICY: BucketPolicy = {
  windowMs: USER_WINDOW_MS,
  maxFailures: USER_MAX_FAILURES,
  banDurationsMs: USER_BAN_DURATIONS_MS,
};

interface LoginFail2BanRecord {
  failures: number[];
  bannedUntil: number;
  banLevel: number;
  lastSeen: number;
}

interface LoginFail2BanStore {
  records: Map<string, LoginFail2BanRecord>;
  lastCleanup: number;
}

interface LoginFail2BanGlobal {
  __loginFail2BanStore?: LoginFail2BanStore;
}

export interface LoginBanStatus {
  banned: boolean;
  bannedUntil?: number;
  retryAfterSeconds?: number;
}

export interface LoginFailureResult extends LoginBanStatus {
  failureCount: number;
  banLevel: number;
}

function getStore(): LoginFail2BanStore {
  const globalStore = globalThis as typeof globalThis & LoginFail2BanGlobal;
  if (!globalStore.__loginFail2BanStore) {
    globalStore.__loginFail2BanStore = {
      records: new Map<string, LoginFail2BanRecord>(),
      lastCleanup: Date.now(),
    };
  }

  return globalStore.__loginFail2BanStore;
}

function cleanupExpiredRecords(now: number, force = false) {
  const store = getStore();
  if (!force && now - store.lastCleanup < CLEANUP_INTERVAL_MS) return;

  for (const [key, record] of Array.from(store.records.entries())) {
    const hasActiveBan = record.bannedUntil > now;
    const expiryAnchor = Math.max(record.lastSeen, record.bannedUntil);
    const recentlyActive = now - expiryAnchor < RECORD_TTL_MS;

    if (!hasActiveBan && !recentlyActive) {
      store.records.delete(key);
    }
  }

  store.lastCleanup = now;
}

function touchRecord(
  store: LoginFail2BanStore,
  key: string,
  record: LoginFail2BanRecord
) {
  store.records.delete(key);
  store.records.set(key, record);
}

function setRecord(
  store: LoginFail2BanStore,
  key: string,
  record: LoginFail2BanRecord,
  now: number
) {
  if (store.records.has(key)) {
    touchRecord(store, key, record);
    return;
  }

  if (store.records.size >= MAX_RECORDS) {
    cleanupExpiredRecords(now, true);
    while (store.records.size >= MAX_RECORDS) {
      const oldestKey = store.records.keys().next().value;
      if (oldestKey === undefined) break;
      store.records.delete(oldestKey);
    }
  }

  store.records.set(key, record);
}

function pruneFailures(
  record: LoginFail2BanRecord,
  now: number,
  windowMs: number
) {
  record.failures = record.failures.filter((time) => now - time <= windowMs);
}

function normalizeIp(ip: string): string | null {
  const normalized = ip.trim();
  if (!normalized || normalized.length > MAX_IP_LENGTH) return null;
  if (normalized.toLowerCase() === 'unknown') return null;
  if (isIP(normalized) === 0) return null;
  return normalized.toLowerCase();
}

function extractFirstValidIp(headerValue: string | null): string | null {
  if (!headerValue) return null;
  for (const part of headerValue.split(',')) {
    const candidate = normalizeIp(part);
    if (candidate) return candidate;
  }
  return null;
}

function extractForwardedIp(headerValue: string | null): string | null {
  if (!headerValue) return null;
  const match = headerValue.match(/for=(?:"?)([^;,"]+)/i);
  if (!match?.[1]) return null;

  let candidate = match[1].trim();
  if (candidate.startsWith('[')) {
    const closingBracket = candidate.indexOf(']');
    if (closingBracket > 1) {
      candidate = candidate.slice(1, closingBracket);
    }
  } else if (
    candidate.includes(':') &&
    candidate.indexOf(':') === candidate.lastIndexOf(':')
  ) {
    candidate = candidate.slice(0, candidate.indexOf(':'));
  }

  return normalizeIp(candidate);
}

function getIpBucketKey(ip: string | null): string | null {
  if (!ip) return null;
  const trimmed = ip.trim();
  if (!trimmed || trimmed.toLowerCase() === 'unknown') return null;
  return `ip:${trimmed.toLowerCase()}`;
}

function getUserBucketKey(username?: string | null): string | null {
  if (!username) return null;
  const normalized = username.trim().toLowerCase();
  if (!normalized) return null;
  return `user:${normalized}`;
}

function resolveUsernameAndNow(
  usernameOrNow?: string | number | null,
  nowArg?: number
): { username: string | null; now: number } {
  if (typeof usernameOrNow === 'number') {
    return { username: null, now: usernameOrNow };
  }
  return {
    username: typeof usernameOrNow === 'string' ? usernameOrNow : null,
    now: typeof nowArg === 'number' ? nowArg : Date.now(),
  };
}

function checkBucketBan(
  store: LoginFail2BanStore,
  key: string,
  policy: BucketPolicy,
  now: number
): LoginBanStatus {
  const record = store.records.get(key);
  if (!record) return { banned: false };

  record.lastSeen = now;
  touchRecord(store, key, record);

  if (record.bannedUntil > now) {
    return {
      banned: true,
      bannedUntil: record.bannedUntil,
      retryAfterSeconds: Math.ceil((record.bannedUntil - now) / 1000),
    };
  }

  pruneFailures(record, now, policy.windowMs);
  return { banned: false };
}

function recordBucketFailure(
  store: LoginFail2BanStore,
  key: string,
  policy: BucketPolicy,
  now: number
): LoginFailureResult {
  const record = store.records.get(key) || {
    failures: [],
    bannedUntil: 0,
    banLevel: 0,
    lastSeen: now,
  };

  record.lastSeen = now;
  if (record.bannedUntil <= now) {
    pruneFailures(record, now, policy.windowMs);
    record.failures.push(now);

    if (record.failures.length >= policy.maxFailures) {
      record.banLevel += 1;
      const durationIndex = Math.min(
        record.banLevel - 1,
        policy.banDurationsMs.length - 1
      );
      record.bannedUntil = now + policy.banDurationsMs[durationIndex];
      record.failures = [];
    }
  }

  setRecord(store, key, record, now);

  if (record.bannedUntil > now) {
    return {
      banned: true,
      bannedUntil: record.bannedUntil,
      retryAfterSeconds: Math.ceil((record.bannedUntil - now) / 1000),
      failureCount: record.failures.length,
      banLevel: record.banLevel,
    };
  }

  return {
    banned: false,
    failureCount: record.failures.length,
    banLevel: record.banLevel,
  };
}

function recordBucketSuccess(
  store: LoginFail2BanStore,
  key: string,
  now: number
) {
  const record = store.records.get(key);
  if (!record) return;

  record.failures = [];
  if (record.bannedUntil <= now) {
    record.banLevel = 0;
    record.bannedUntil = 0;
  }
  record.lastSeen = now;
  touchRecord(store, key, record);
}

export function getLoginClientIp(req: NextRequest): string | null {
  const trustCf =
    process.env.CF_PAGES === '1' ||
    process.env.TRUST_CF_CONNECTING_IP === 'true';
  const isVercel = process.env.VERCEL === '1';

  if (trustCf) {
    const cfConnectingIp = normalizeIp(req.headers.get('cf-connecting-ip') || '');
    if (cfConnectingIp) return cfConnectingIp;
  }

  if (isVercel) {
    const vercelForwardedFor = extractFirstValidIp(
      req.headers.get('x-vercel-forwarded-for')
    );
    if (vercelForwardedFor) return vercelForwardedFor;

    const xRealIp = normalizeIp(req.headers.get('x-real-ip') || '');
    if (xRealIp) return xRealIp;

    const xForwardedFor = extractFirstValidIp(req.headers.get('x-forwarded-for'));
    if (xForwardedFor) return xForwardedFor;

    return null;
  }

  const xRealIp = normalizeIp(req.headers.get('x-real-ip') || '');
  if (xRealIp) return xRealIp;

  const xForwardedFor = extractFirstValidIp(req.headers.get('x-forwarded-for'));
  if (xForwardedFor) return xForwardedFor;

  const forwardedIp = extractForwardedIp(req.headers.get('forwarded'));
  if (forwardedIp) return forwardedIp;

  return null;
}

export function checkLoginBan(
  ip: string | null,
  username?: string | null,
  now?: number
): LoginBanStatus;
export function checkLoginBan(ip: string | null, now?: number): LoginBanStatus;
export function checkLoginBan(
  ip: string | null,
  usernameOrNow?: string | number | null,
  nowArg?: number
): LoginBanStatus {
  const { username, now } = resolveUsernameAndNow(usernameOrNow, nowArg);
  const ipKey = getIpBucketKey(ip);
  const userKey = getUserBucketKey(username);
  if (!ipKey && !userKey) return { banned: false };

  cleanupExpiredRecords(now);
  const store = getStore();

  const statuses: LoginBanStatus[] = [];
  if (ipKey) {
    statuses.push(checkBucketBan(store, ipKey, IP_BUCKET_POLICY, now));
  }
  if (userKey) {
    statuses.push(checkBucketBan(store, userKey, USER_BUCKET_POLICY, now));
  }

  let maxBannedUntil = 0;
  for (const status of statuses) {
    if (status.banned && status.bannedUntil && status.bannedUntil > maxBannedUntil) {
      maxBannedUntil = status.bannedUntil;
    }
  }

  if (maxBannedUntil > now) {
    return {
      banned: true,
      bannedUntil: maxBannedUntil,
      retryAfterSeconds: Math.ceil((maxBannedUntil - now) / 1000),
    };
  }

  return { banned: false };
}

export function recordLoginFailure(
  ip: string | null,
  username?: string | null,
  now?: number
): LoginFailureResult;
export function recordLoginFailure(
  ip: string | null,
  now?: number
): LoginFailureResult;
export function recordLoginFailure(
  ip: string | null,
  usernameOrNow?: string | number | null,
  nowArg?: number
): LoginFailureResult {
  const { username, now } = resolveUsernameAndNow(usernameOrNow, nowArg);
  const ipKey = getIpBucketKey(ip);
  const userKey = getUserBucketKey(username);
  if (!ipKey && !userKey) {
    return { banned: false, failureCount: 0, banLevel: 0 };
  }

  cleanupExpiredRecords(now);
  const store = getStore();

  const results: LoginFailureResult[] = [];
  if (ipKey) {
    results.push(recordBucketFailure(store, ipKey, IP_BUCKET_POLICY, now));
  }
  if (userKey) {
    results.push(recordBucketFailure(store, userKey, USER_BUCKET_POLICY, now));
  }

  let maxBannedUntil = 0;
  let maxFailureCount = 0;
  let maxBanLevel = 0;

  for (const result of results) {
    if (result.banned && result.bannedUntil && result.bannedUntil > maxBannedUntil) {
      maxBannedUntil = result.bannedUntil;
    }
    if (result.failureCount > maxFailureCount) {
      maxFailureCount = result.failureCount;
    }
    if (result.banLevel > maxBanLevel) {
      maxBanLevel = result.banLevel;
    }
  }

  if (maxBannedUntil > now) {
    return {
      banned: true,
      bannedUntil: maxBannedUntil,
      retryAfterSeconds: Math.ceil((maxBannedUntil - now) / 1000),
      failureCount: maxFailureCount,
      banLevel: maxBanLevel,
    };
  }

  return {
    banned: false,
    failureCount: maxFailureCount,
    banLevel: maxBanLevel,
  };
}

export function recordLoginSuccess(
  ip: string | null,
  username?: string | null,
  now?: number
): void;
export function recordLoginSuccess(ip: string | null, now?: number): void;
export function recordLoginSuccess(
  ip: string | null,
  usernameOrNow?: string | number | null,
  nowArg?: number
) {
  const { username, now } = resolveUsernameAndNow(usernameOrNow, nowArg);
  const ipKey = getIpBucketKey(ip);
  const userKey = getUserBucketKey(username);
  if (!ipKey && !userKey) return;

  const store = getStore();
  if (ipKey) {
    recordBucketSuccess(store, ipKey, now);
  }
  if (userKey) {
    recordBucketSuccess(store, userKey, now);
  }
}
