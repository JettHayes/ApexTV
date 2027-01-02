/* eslint-disable no-console,@typescript-eslint/no-explicit-any */

import { type NextRequest, NextResponse } from 'next/server';

import { parseAuthInfo } from './auth';
import {
  generateRefreshToken,
  generateTokenId,
  storeRefreshToken,
  TOKEN_CONFIG,
} from './refresh-token';

export const AUTH_USER_COOKIE_NAME = 'auth_user';

export interface PublicAuthInfo {
  username?: string;
  role?: 'owner' | 'admin' | 'user';
  timestamp?: number;
  refreshExpires?: number;
}

const NATIVE_CLIENT_VALUES = new Set(['native', 'app', 'moontvplus', 'oriontv']);

export type AuthStorageType =
  | 'localstorage'
  | 'redis'
  | 'upstash'
  | 'kvrocks'
  | 'd1'
  | 'postgres';

const STORAGE_TYPE: AuthStorageType =
  (process.env.NEXT_PUBLIC_STORAGE_TYPE as AuthStorageType | undefined) ||
  'localstorage';

export async function generateAuthSignature(
  data: string,
  secret: string
): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(secret);
  const messageData = encoder.encode(data);

  const key = await crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign('HMAC', key, messageData);

  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export type DeviceInfoFormat = 'simple' | 'browser-os' | 'platform';

export function getDeviceInfoFromUserAgent(
  userAgent: string,
  format: DeviceInfoFormat = 'simple'
): string {
  const ua = userAgent.toLowerCase();

  if (ua.includes('moontvplus')) return 'MoonTVPlus APP';
  if (ua.includes('oriontv')) return 'OrionTV';

  if (format === 'browser-os') {
    let browser = 'Unknown Browser';
    let os = 'Unknown OS';

    if (userAgent.includes('Chrome')) browser = 'Chrome';
    else if (userAgent.includes('Firefox')) browser = 'Firefox';
    else if (userAgent.includes('Safari')) browser = 'Safari';
    else if (userAgent.includes('Edge')) browser = 'Edge';

    if (userAgent.includes('Windows')) os = 'Windows';
    else if (userAgent.includes('Mac')) os = 'macOS';
    else if (userAgent.includes('Linux')) os = 'Linux';
    else if (userAgent.includes('Android')) os = 'Android';
    else if (userAgent.includes('iOS')) os = 'iOS';

    return `${browser} on ${os}`;
  }

  if (format === 'platform') {
    if (ua.includes('mobile') || ua.includes('android') || ua.includes('iphone')) {
      if (ua.includes('android')) return 'Android Mobile';
      if (ua.includes('iphone')) return 'iPhone';
      return 'Mobile Device';
    }

    if (ua.includes('tablet') || ua.includes('ipad')) {
      return 'Tablet';
    }

    if (ua.includes('windows')) return 'Windows PC';
    if (ua.includes('mac')) return 'Mac';
    if (ua.includes('linux')) return 'Linux';

    return 'Unknown Device';
  }

  if (ua.includes('chrome')) return 'Chrome';
  if (ua.includes('firefox')) return 'Firefox';
  if (ua.includes('safari')) return 'Safari';
  if (ua.includes('edge')) return 'Edge';
  if (ua.includes('android')) return 'Android';
  if (ua.includes('iphone') || ua.includes('ios')) return 'iOS';
  if (ua.includes('windows')) return 'Windows';
  if (ua.includes('mac')) return 'macOS';
  if (ua.includes('linux')) return 'Linux';

  return 'Unknown Device';
}

export async function generateAuthCookieValue(input: {
  username?: string;
  password?: string;
  role?: 'owner' | 'admin' | 'user';
  includePassword?: boolean;
  deviceInfo?: string;
  /** 吞掉 storeRefreshToken 异常，防止 Redis 短暂异常导致登录 500 */
  swallowRefreshTokenError?: boolean;
  /** 强制签发 Refresh Token（用于 OIDC 等始终走数据库模式的路径） */
  forceRefreshToken?: boolean;
}): Promise<string> {
  const now = Date.now();
  const authData: any = { role: input.role || 'user' };

  if (input.includePassword && input.password) {
    authData.password = input.password;
  }

  if (input.username && process.env.PASSWORD) {
    authData.username = input.username;
    authData.timestamp = now;

    if (
      !input.includePassword &&
      (input.forceRefreshToken || STORAGE_TYPE !== 'localstorage')
    ) {
      const tokenId = generateTokenId();
      const refreshToken = generateRefreshToken();
      const refreshExpires = now + TOKEN_CONFIG.REFRESH_TOKEN_AGE;

      authData.tokenId = tokenId;
      authData.refreshToken = refreshToken;
      authData.refreshExpires = refreshExpires;

      const persistRefreshToken = () =>
        storeRefreshToken(input.username!, tokenId, {
          token: refreshToken,
          deviceInfo: input.deviceInfo || 'Unknown Device',
          createdAt: now,
          expiresAt: refreshExpires,
          lastUsed: now,
        });

      if (input.swallowRefreshTokenError) {
        try {
          await persistRefreshToken();
        } catch (error) {
          console.error('Failed to store refresh token:', error);
        }
      } else {
        await persistRefreshToken();
      }
    }

    const dataToSign = JSON.stringify({
      username: authData.username,
      role: authData.role,
      timestamp: authData.timestamp,
    });
    authData.signature = await generateAuthSignature(
      dataToSign,
      process.env.PASSWORD
    );
  }

  return encodeURIComponent(JSON.stringify(authData));
}

export function getDefaultAuthCookieExpires(days = 60): Date {
  const expires = new Date();
  expires.setDate(expires.getDate() + days);
  return expires;
}

export function shouldUseSecureCookie(request?: NextRequest): boolean {
  if (request) {
    if (request.nextUrl?.protocol === 'https:') {
      return true;
    }

    const forwardedProto = request.headers
      .get('x-forwarded-proto')
      ?.split(',')[0]
      ?.trim()
      .toLowerCase();
    if (forwardedProto === 'https') {
      return true;
    }

    if (!request.nextUrl?.protocol && typeof request.url === 'string') {
      return request.url.startsWith('https://');
    }

    return false;
  }

  return process.env.NODE_ENV === 'production' && process.env.VERCEL === '1';
}

export function isNativeAuthClient(
  request?: NextRequest,
  body?: Record<string, unknown> | null
): boolean {
  if (body && typeof body === 'object') {
    if (body.includeToken === true || body.returnToken === true) {
      return true;
    }
    if (
      typeof body.client === 'string' &&
      NATIVE_CLIENT_VALUES.has(body.client.trim().toLowerCase())
    ) {
      return true;
    }
  }

  if (!request) {
    return false;
  }

  const ua = (request.headers.get('user-agent') || '').toLowerCase();
  if (ua.includes('moontvplus') || ua.includes('oriontv')) {
    return true;
  }

  if (
    request.headers.get('x-apextv-client') ||
    request.headers.get('x-moontv-client') ||
    request.headers.get('authorization')
  ) {
    return true;
  }

  let searchParams: URLSearchParams | null = request.nextUrl?.searchParams ?? null;
  if (!searchParams && typeof request.url === 'string') {
    try {
      searchParams = new URL(request.url).searchParams;
    } catch {
      searchParams = null;
    }
  }

  if (searchParams) {
    const includeToken = searchParams.get('includeToken')?.trim().toLowerCase();
    const returnToken = searchParams.get('returnToken')?.trim().toLowerCase();
    const client = searchParams.get('client')?.trim().toLowerCase();
    if (
      includeToken === '1' ||
      includeToken === 'true' ||
      returnToken === '1' ||
      returnToken === 'true' ||
      (client && NATIVE_CLIENT_VALUES.has(client))
    ) {
      return true;
    }
  }

  return false;
}

function extractPublicAuthInfo(authToken: string): PublicAuthInfo | null {
  const authInfo = parseAuthInfo(authToken);
  if (!authInfo) {
    return null;
  }

  const publicInfo: PublicAuthInfo = {};
  if (typeof authInfo.username === 'string' && authInfo.username) {
    publicInfo.username = authInfo.username;
  }
  if (
    authInfo.role === 'owner' ||
    authInfo.role === 'admin' ||
    authInfo.role === 'user'
  ) {
    publicInfo.role = authInfo.role;
  }
  if (
    typeof authInfo.timestamp === 'number' &&
    Number.isFinite(authInfo.timestamp)
  ) {
    publicInfo.timestamp = authInfo.timestamp;
  }
  if (
    typeof authInfo.refreshExpires === 'number' &&
    Number.isFinite(authInfo.refreshExpires)
  ) {
    publicInfo.refreshExpires = authInfo.refreshExpires;
  }

  if (Object.keys(publicInfo).length === 0) {
    return null;
  }

  return publicInfo;
}

export function buildPublicAuthCookieValue(authToken: string): string | null {
  const publicInfo = extractPublicAuthInfo(authToken);
  if (!publicInfo) {
    return null;
  }
  return encodeURIComponent(JSON.stringify(publicInfo));
}

export function setAuthCookies(
  response: NextResponse,
  authToken: string,
  options?: {
    request?: NextRequest;
    expires?: Date;
    secure?: boolean;
  }
): void {
  const secure = options?.secure ?? shouldUseSecureCookie(options?.request);
  const expires = options?.expires ?? getDefaultAuthCookieExpires(60);

  response.cookies.set('auth', authToken, {
    path: '/',
    expires,
    sameSite: 'lax',
    httpOnly: true,
    secure,
  });

  const publicCookieValue = buildPublicAuthCookieValue(authToken);
  if (publicCookieValue) {
    response.cookies.set(AUTH_USER_COOKIE_NAME, publicCookieValue, {
      path: '/',
      expires,
      sameSite: 'lax',
      httpOnly: false,
      secure,
    });
  }
}

export function clearAuthCookies(
  response: NextResponse,
  request?: NextRequest,
  options?: {
    secure?: boolean;
  }
): void {
  const secure = options?.secure ?? shouldUseSecureCookie(request);
  const expiredAt = new Date(0);

  response.cookies.set('auth', '', {
    path: '/',
    expires: expiredAt,
    sameSite: 'lax',
    httpOnly: true,
    secure,
  });

  response.cookies.set(AUTH_USER_COOKIE_NAME, '', {
    path: '/',
    expires: expiredAt,
    sameSite: 'lax',
    httpOnly: false,
    secure,
  });
}

export function buildAuthCookieResponse(
  authToken?: string | null,
  options?: {
    expires?: Date;
    clearCookie?: boolean;
    secure?: boolean;
    request?: NextRequest;
    includeCredentialsInBody?: boolean;
  }
): NextResponse {
  const body: Record<string, unknown> = { ok: true };
  const shouldIncludeCredentials =
    options?.includeCredentialsInBody ?? isNativeAuthClient(options?.request);

  if (authToken) {
    const publicUser = extractPublicAuthInfo(authToken);
    if (publicUser) {
      body.user = publicUser;
    }

    if (shouldIncludeCredentials) {
      body.token = authToken;
      const authInfo = parseAuthInfo(authToken);
      if (authInfo) {
        const { password, ...rest } = authInfo;
        void password;
        body.auth = rest;
      }
    }
  }

  const response = NextResponse.json(body);
  response.headers.set('Cache-Control', 'private, no-store');

  if (options?.clearCookie) {
    clearAuthCookies(response, options.request, { secure: options.secure });
  } else if (authToken && options?.expires) {
    setAuthCookies(response, authToken, {
      request: options.request,
      expires: options.expires,
      secure: options.secure,
    });
  }

  return response;
}
