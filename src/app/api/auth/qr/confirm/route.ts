import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import {
  type AuthStorageType,
  generateAuthCookieValue,
  generateAuthSignature,
} from '@/lib/auth-cookie';
import { isSessionRevoked } from '@/lib/auth-revocation';
import { verifySameOriginCsrf } from '@/lib/csrf';
import { db } from '@/lib/db';
import { getQrLoginSession, saveQrLoginSession } from '@/lib/qr-login/store';
import { TOKEN_CONFIG } from '@/lib/token-config';

export const runtime = 'nodejs';

const STORAGE_TYPE: AuthStorageType =
  (process.env.NEXT_PUBLIC_STORAGE_TYPE as AuthStorageType | undefined) ||
  'localstorage';

function isSignatureEqual(actual: string, expected: string): boolean {
  const actualBuf = Buffer.from(actual, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export async function POST(request: NextRequest) {
  const csrfError = verifySameOriginCsrf(request);
  if (csrfError) {
    return csrfError;
  }

  let token: string | undefined;
  try {
    const body = await request.json();
    token = typeof body?.token === 'string' ? body.token : undefined;
  } catch {
    return NextResponse.json({ error: '请求格式错误' }, { status: 400 });
  }

  const session = await getQrLoginSession(token);
  if (!session || session.status === 'expired') {
    return NextResponse.json({ error: '二维码已过期' }, { status: 410 });
  }
  if (session.status === 'cancelled' || session.status === 'used') {
    return NextResponse.json({ error: '二维码不可用' }, { status: 400 });
  }

  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo) {
    return NextResponse.json({ error: '请先在手机端登录后再确认' }, { status: 401 });
  }

  const secret = process.env.PASSWORD || '';
  let tvAuthToken: string;

  if (STORAGE_TYPE === 'localstorage') {
    if (!secret || !authInfo.password || authInfo.password !== secret) {
      return NextResponse.json({ error: '登录状态无效，请重新登录' }, { status: 401 });
    }

    if (authInfo.username && authInfo.role && authInfo.timestamp && authInfo.signature) {
      const expectedSignature = await generateAuthSignature(
        JSON.stringify({
          username: authInfo.username,
          role: authInfo.role,
          timestamp: authInfo.timestamp,
        }),
        secret
      );
      if (!isSignatureEqual(authInfo.signature, expectedSignature)) {
        return NextResponse.json({ error: '登录凭证签名无效' }, { status: 401 });
      }
    }

    tvAuthToken = await generateAuthCookieValue({
      username: authInfo.username || process.env.USERNAME || 'default',
      password: secret,
      role: 'owner',
      includePassword: true,
      deviceInfo: 'TV (QR Login)',
      swallowRefreshTokenError: true,
    });
  } else {
    if (!secret) {
      return NextResponse.json({ error: '服务器未配置密码' }, { status: 500 });
    }

    if (
      !authInfo.username ||
      !authInfo.role ||
      !authInfo.timestamp ||
      !authInfo.signature ||
      !authInfo.tokenId ||
      !authInfo.refreshToken ||
      !authInfo.refreshExpires
    ) {
      return NextResponse.json({ error: '登录状态无效，请重新登录' }, { status: 401 });
    }

    const now = Date.now();
    if (now >= authInfo.refreshExpires) {
      return NextResponse.json({ error: 'Refresh token expired' }, { status: 401 });
    }
    if (now - authInfo.timestamp > TOKEN_CONFIG.ACCESS_TOKEN_AGE) {
      return NextResponse.json({ error: 'Access token expired' }, { status: 401 });
    }

    const expectedSignature = await generateAuthSignature(
      JSON.stringify({
        username: authInfo.username,
        role: authInfo.role,
        timestamp: authInfo.timestamp,
      }),
      secret
    );
    if (!isSignatureEqual(authInfo.signature, expectedSignature)) {
      return NextResponse.json({ error: '登录凭证签名无效' }, { status: 401 });
    }

    if (await isSessionRevoked(authInfo)) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let confirmedRole: 'owner' | 'admin' | 'user' = authInfo.role;
    if (authInfo.username === process.env.USERNAME) {
      if (authInfo.role !== 'owner') {
        return NextResponse.json({ error: '权限状态已变更，请重新登录' }, { status: 401 });
      }
      confirmedRole = 'owner';
    } else {
      const userInfo = await db.getUserInfoV2(authInfo.username, { bypassCache: true });
      if (!userInfo) {
        return NextResponse.json({ error: '账号不存在' }, { status: 401 });
      }
      if (userInfo.banned) {
        return NextResponse.json({ error: '账号已被封禁' }, { status: 403 });
      }
      confirmedRole = userInfo.role;
    }

    // 为 TV 端签发独立设备的 tokenId 与 refreshToken，不复用手机端原始 Cookie
    tvAuthToken = await generateAuthCookieValue({
      username: authInfo.username,
      role: confirmedRole,
      includePassword: false,
      deviceInfo: 'TV (QR Login)',
      forceRefreshToken: true,
    });
  }

  session.status = 'confirmed';
  session.authToken = tvAuthToken;
  session.userAgent = request.headers.get('user-agent') || '';
  await saveQrLoginSession(session);
  return NextResponse.json({ ok: true, status: 'confirmed' });
}
