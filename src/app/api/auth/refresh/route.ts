/* eslint-disable no-console */
import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import {
  type AuthStorageType,
  buildAuthCookieResponse,
  clearAuthCookies,
  getDefaultAuthCookieExpires,
} from '@/lib/auth-cookie';
import { isSessionRevoked } from '@/lib/auth-revocation';
import { verifySameOriginCsrf } from '@/lib/csrf';
import { db } from '@/lib/db';
import { refreshAccessToken } from '@/lib/middleware-auth';

export const runtime = 'nodejs';

const STORAGE_TYPE: AuthStorageType =
  (process.env.NEXT_PUBLIC_STORAGE_TYPE as AuthStorageType | undefined) ||
  'localstorage';

function buildFailureResponse(
  request: NextRequest,
  error: string,
  status: number,
  clearCookies = false
): NextResponse {
  const response = NextResponse.json({ error }, { status });
  response.headers.set('Cache-Control', 'private, no-store');
  if (clearCookies) {
    clearAuthCookies(response, request);
  }
  return response;
}

export async function POST(request: NextRequest) {
  const csrfError = verifySameOriginCsrf(request);
  if (csrfError) {
    return csrfError;
  }

  const authInfo = getAuthInfoFromCookie(request);

  if (!authInfo) {
    return buildFailureResponse(request, 'Unauthorized', 401);
  }

  if (STORAGE_TYPE === 'localstorage') {
    if (!authInfo.password || authInfo.password !== process.env.PASSWORD) {
      return buildFailureResponse(request, 'Unauthorized', 401, true);
    }

    const authCookie = request.cookies.get('auth');
    if (!authCookie?.value) {
      return buildFailureResponse(request, 'Unauthorized', 401);
    }

    return buildAuthCookieResponse(authCookie.value, {
      expires: getDefaultAuthCookieExpires(60),
      request,
    });
  }

  if (
    !authInfo.username ||
    !authInfo.role ||
    !authInfo.timestamp ||
    !authInfo.tokenId ||
    !authInfo.refreshToken ||
    !authInfo.refreshExpires
  ) {
    return buildFailureResponse(request, 'Unauthorized', 401, true);
  }

  if (await isSessionRevoked(authInfo)) {
    return buildFailureResponse(request, 'Unauthorized', 401, true);
  }

  const now = Date.now();

  if (authInfo.username === process.env.USERNAME) {
    if (authInfo.role !== 'owner') {
      return buildFailureResponse(request, 'Role changed', 401, true);
    }
  } else {
    const userInfo = await db.getUserInfoV2(authInfo.username, { bypassCache: true });

    if (!userInfo) {
      return buildFailureResponse(request, 'User not found', 401, true);
    }

    if (userInfo.banned) {
      return buildFailureResponse(request, 'User banned', 403, true);
    }

    if (userInfo.role !== authInfo.role) {
      return buildFailureResponse(request, 'Role changed', 401, true);
    }
  }

  // 只检查 Refresh Token 是否过期
  if (now >= authInfo.refreshExpires) {
    return buildFailureResponse(request, 'Refresh token expired', 401, true);
  }

  // 只要 Refresh Token 有效，就允许刷新（即使 Access Token 已过期）

  const newAuthData = await refreshAccessToken(
    authInfo.username,
    authInfo.role,
    authInfo.tokenId,
    authInfo.refreshToken,
    authInfo.refreshExpires
  );

  if (!newAuthData) {
    return buildFailureResponse(request, 'Unauthorized', 401, true);
  }

  return buildAuthCookieResponse(newAuthData, {
    expires: new Date(authInfo.refreshExpires),
    request,
  });
}
