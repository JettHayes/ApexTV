import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

import { requireActiveFeatureUser } from '@/lib/user-api-auth';
import { base58Decode, base58Encode } from '@/lib/utils';

export const DEFAULT_NETDISK_SESSION_TTL_MS = 30 * 60 * 1000;
export const MAX_NETDISK_SESSIONS = 200;

const NETDISK_HANDLE_PREFIX = 'nd2_';
const NETDISK_HANDLE_IV_LENGTH = 12;
const NETDISK_HANDLE_AUTH_TAG_LENGTH = 16;
const LEGACY_OWNER_KEY = '__legacy__';

export interface NetdiskShareIdPayload {
  shareUrl: string;
  passcode?: string;
}

export interface NetdiskBaseSession<TProvider extends string, TFile> {
  id: string;
  provider: TProvider;
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  files: TFile[];
  createdAt: number;
  expiresAt: number;
}

export interface NetdiskBaseSessionInput<TFile> {
  id?: string;
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  files: TFile[];
}

export interface NetdiskSessionCache<TSession, TCreateInput> {
  buildId: (input: NetdiskShareIdPayload, ownerUsername?: string) => string;
  parseId: (id: string, ownerUsername?: string) => NetdiskShareIdPayload;
  create: (input: TCreateInput) => TSession;
  get: (id: string, ownerUsername?: string) => TSession | null;
  refresh: (id: string, ownerUsername?: string) => TSession | null;
}

export interface CreateNetdiskSessionCacheOptions<
  TProvider extends string,
  TFile,
  TSession extends NetdiskBaseSession<TProvider, TFile>,
  TCreateInput extends NetdiskBaseSessionInput<TFile>,
> {
  provider: TProvider;
  invalidIdMessage: string;
  ttlMs?: number;
  maxSessions?: number;
  buildExtra?: (
    input: TCreateInput
  ) => Omit<TSession, keyof NetdiskBaseSession<TProvider, TFile>>;
}

function getNetdiskHandleKey(): Buffer {
  const secret =
    process.env.NETDISK_ID_SECRET ||
    process.env.PASSWORD ||
    'apextv-netdisk-default';
  return crypto
    .createHash('sha256')
    .update('apextv:netdisk:id:v2:' + secret)
    .digest();
}

export function encodeNetdiskHandle(
  provider: string,
  ownerUsername: string,
  payload: NetdiskShareIdPayload
): string {
  if (!ownerUsername) {
    throw new Error('ownerUsername is required to encode netdisk handle');
  }

  const key = getNetdiskHandleKey();
  const iv = crypto.randomBytes(NETDISK_HANDLE_IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(`${provider}\0${ownerUsername}`, 'utf8'));

  const plaintext = JSON.stringify({
    u: payload.shareUrl,
    p: payload.passcode || '',
  });
  const ciphertext = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return `${NETDISK_HANDLE_PREFIX}${Buffer.concat([
    iv,
    authTag,
    ciphertext,
  ]).toString('base64url')}`;
}

export function decodeNetdiskHandle(
  id: string,
  provider: string,
  ownerUsername?: string
): NetdiskShareIdPayload {
  if (id.startsWith(NETDISK_HANDLE_PREFIX)) {
    if (!ownerUsername) {
      throw new Error(`missing ownerUsername for ${provider} netdisk handle`);
    }

    const encoded = id.slice(NETDISK_HANDLE_PREFIX.length);
    if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) {
      throw new Error(`invalid ${provider} netdisk handle format`);
    }

    const raw = Buffer.from(encoded, 'base64url');
    const minLength =
      NETDISK_HANDLE_IV_LENGTH + NETDISK_HANDLE_AUTH_TAG_LENGTH + 1;
    if (raw.length < minLength) {
      throw new Error(`truncated ${provider} netdisk handle`);
    }

    const iv = raw.subarray(0, NETDISK_HANDLE_IV_LENGTH);
    const authTag = raw.subarray(
      NETDISK_HANDLE_IV_LENGTH,
      NETDISK_HANDLE_IV_LENGTH + NETDISK_HANDLE_AUTH_TAG_LENGTH
    );
    const ciphertext = raw.subarray(
      NETDISK_HANDLE_IV_LENGTH + NETDISK_HANDLE_AUTH_TAG_LENGTH
    );

    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getNetdiskHandleKey(),
      iv
    );
    decipher.setAAD(Buffer.from(`${provider}\0${ownerUsername}`, 'utf8'));
    decipher.setAuthTag(authTag);

    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString('utf8');
    const parsed = JSON.parse(plaintext);
    if (!parsed?.u || typeof parsed.u !== 'string') {
      throw new Error(`invalid ${provider} netdisk handle payload`);
    }

    return {
      shareUrl: parsed.u,
      passcode: typeof parsed.p === 'string' ? parsed.p : '',
    };
  }

  // 旧 Base58 收藏/历史向后兼容分支
  const decoded = base58Decode(id);
  const parsed = JSON.parse(decoded);
  if (!parsed?.shareUrl || typeof parsed.shareUrl !== 'string') {
    throw new Error(`invalid ${provider} netdisk id`);
  }
  return {
    shareUrl: parsed.shareUrl,
    passcode: typeof parsed.passcode === 'string' ? parsed.passcode : '',
  };
}

export function requireNetdiskTempPlayUser(
  request: NextRequest
): Promise<string | NextResponse> {
  return requireActiveFeatureUser(
    request,
    'netdisk_temp_play',
    '无权限使用网盘即点即播'
  );
}

export function createNetdiskSessionCache<
  TProvider extends string,
  TFile,
  TSession extends NetdiskBaseSession<TProvider, TFile> = NetdiskBaseSession<
    TProvider,
    TFile
  >,
  TCreateInput extends NetdiskBaseSessionInput<TFile> = NetdiskBaseSessionInput<TFile>,
>(
  options: CreateNetdiskSessionCacheOptions<
    TProvider,
    TFile,
    TSession,
    TCreateInput
  >
): NetdiskSessionCache<TSession, TCreateInput> {
  const ttlMs = options.ttlMs ?? DEFAULT_NETDISK_SESSION_TTL_MS;
  const maxSessions = options.maxSessions ?? MAX_NETDISK_SESSIONS;
  const sessionStore = new Map<string, TSession>();

  function buildCacheKey(id: string, ownerUsername?: string): string {
    return `${options.provider}:${ownerUsername || LEGACY_OWNER_KEY}:${id}`;
  }

  function buildId(
    input: NetdiskShareIdPayload,
    ownerUsername?: string
  ): string {
    if (ownerUsername) {
      return encodeNetdiskHandle(options.provider, ownerUsername, input);
    }
    return base58Encode(
      JSON.stringify({
        shareUrl: input.shareUrl,
        passcode: input.passcode || '',
      })
    );
  }

  function parseId(id: string, ownerUsername?: string): NetdiskShareIdPayload {
    try {
      return decodeNetdiskHandle(id, options.provider, ownerUsername);
    } catch {
      throw new Error(options.invalidIdMessage);
    }
  }

  function pruneExpiredSessions() {
    const now = Date.now();
    for (const [key, value] of Array.from(sessionStore.entries())) {
      if (value.expiresAt <= now) {
        sessionStore.delete(key);
      }
    }
  }

  function create(input: TCreateInput): TSession {
    pruneExpiredSessions();
    const now = Date.now();
    const ownerUsername = input.ownerUsername;
    const id =
      input.id ||
      buildId(
        {
          shareUrl: input.shareUrl,
          passcode: input.passcode,
        },
        ownerUsername
      );
    const cacheKey = buildCacheKey(id, ownerUsername);

    if (sessionStore.has(cacheKey)) {
      sessionStore.delete(cacheKey);
    }
    while (sessionStore.size >= maxSessions) {
      const oldestKey = sessionStore.keys().next().value;
      if (oldestKey === undefined) break;
      sessionStore.delete(oldestKey);
    }

    const extra = options.buildExtra
      ? options.buildExtra(input)
      : ({} as Omit<TSession, keyof NetdiskBaseSession<TProvider, TFile>>);
    const session = {
      id,
      provider: options.provider,
      ownerUsername,
      title: input.title,
      shareUrl: input.shareUrl,
      passcode: input.passcode,
      files: input.files,
      ...extra,
      createdAt: now,
      expiresAt: now + ttlMs,
    } as TSession;
    sessionStore.set(cacheKey, session);
    return session;
  }

  function get(id: string, ownerUsername?: string): TSession | null {
    pruneExpiredSessions();
    const cacheKey = buildCacheKey(id, ownerUsername);
    const session = sessionStore.get(cacheKey);
    if (!session) return null;
    if (session.expiresAt <= Date.now()) {
      sessionStore.delete(cacheKey);
      return null;
    }
    if (
      ownerUsername &&
      session.ownerUsername &&
      session.ownerUsername !== ownerUsername
    ) {
      return null;
    }
    // 刷新 LRU 顺序
    sessionStore.delete(cacheKey);
    sessionStore.set(cacheKey, session);
    return session;
  }

  function refresh(id: string, ownerUsername?: string): TSession | null {
    const session = get(id, ownerUsername);
    if (!session) return null;
    session.expiresAt = Date.now() + ttlMs;
    const cacheKey = buildCacheKey(id, ownerUsername);
    sessionStore.delete(cacheKey);
    sessionStore.set(cacheKey, session);
    return session;
  }

  return {
    buildId,
    parseId,
    create,
    get,
    refresh,
  };
}

export async function resolveOrRefreshNetdiskSession<TSession>(options: {
  id: string;
  ownerUsername?: string;
  getSession: (id: string, ownerUsername?: string) => TSession | null;
  refreshSession: (id: string, ownerUsername?: string) => TSession | null;
  parseId: (id: string, ownerUsername?: string) => NetdiskShareIdPayload;
  restoreSession: (payload: NetdiskShareIdPayload) => Promise<TSession>;
  restoreFailureMessage: string;
}): Promise<TSession> {
  let session =
    options.refreshSession(options.id, options.ownerUsername) ||
    options.getSession(options.id, options.ownerUsername);
  if (!session) {
    const payload = options.parseId(options.id, options.ownerUsername);
    session = await options.restoreSession(payload);
  }
  if (!session) {
    throw new Error(options.restoreFailureMessage);
  }
  return session;
}
