import { type NextRequest, NextResponse } from 'next/server';

import { isAccessTokenInvalidated } from '@/lib/access-token-invalidation';
import { getAuthInfoFromCookie } from '@/lib/auth';
import { isSessionRevoked } from '@/lib/auth-revocation';
import { db } from '@/lib/db';

export interface RequireSiteOwnerOptions {
  allowLocalStorage?: boolean;
  localStorageError?: string;
  checkLocalStorageFirst?: boolean;
  unauthorizedError?: string;
  forbiddenError?: string;
  forbiddenStatus?: 401 | 403;
  responseType?: 'json' | 'text';
}

export interface AdminOperator {
  username: string;
  role: 'owner' | 'admin';
  tokenId?: string;
}

export interface RequireAdminOrOwnerOptions {
  allowLocalStorage?: boolean;
  localStorageError?: string;
  unauthorizedError?: string;
  forbiddenError?: string;
  forbiddenStatus?: 401 | 403;
}

function isLocalStorageMode(): boolean {
  return (process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage') === 'localstorage';
}

function createGuardResponse(
  message: string,
  status: number,
  responseType: 'json' | 'text' = 'json'
): NextResponse {
  if (responseType === 'text') {
    return new NextResponse(message, { status });
  }
  return NextResponse.json({ error: message }, { status });
}

// middleware 验证会话后，按部署时指定的账号判断站长身份。
export function requireSiteOwner(
  request: NextRequest,
  options?: RequireSiteOwnerOptions
): string | NextResponse {
  const allowLocalStorage = options?.allowLocalStorage ?? false;
  const localStorageError =
    options?.localStorageError ?? '不支持本地存储进行管理员配置';
  const unauthorizedError = options?.unauthorizedError ?? '请先登录';
  const forbiddenError = options?.forbiddenError ?? '仅站长可用';
  const forbiddenStatus = options?.forbiddenStatus ?? 403;
  const responseType = options?.responseType ?? 'json';

  if (!allowLocalStorage && options?.checkLocalStorageFirst && isLocalStorageMode()) {
    return createGuardResponse(localStorageError, 400, responseType);
  }

  const authInfo = getAuthInfoFromCookie(request);
  const username = authInfo?.username;
  if (!username || isAccessTokenInvalidated(authInfo)) {
    return createGuardResponse(unauthorizedError, 401, responseType);
  }
  if (username !== process.env.USERNAME) {
    return createGuardResponse(forbiddenError, forbiddenStatus, responseType);
  }

  // 本地存储模式只使用共享密码，不支持独立的站长账号。
  if (!allowLocalStorage && !options?.checkLocalStorageFirst && isLocalStorageMode()) {
    return createGuardResponse(localStorageError, 400, responseType);
  }
  return username;
}

// 验证站长或管理员身份，非站长强制绕过缓存读取 V2 用户信息防封禁/降权绕过。
export async function requireAdminOrOwner(
  request: NextRequest,
  options?: RequireAdminOrOwnerOptions
): Promise<AdminOperator | NextResponse> {
  const allowLocalStorage = options?.allowLocalStorage ?? false;
  const localStorageError =
    options?.localStorageError ?? '不支持本地存储进行管理员配置';
  const unauthorizedError = options?.unauthorizedError ?? 'Unauthorized';
  const forbiddenError = options?.forbiddenError ?? '权限不足';
  const forbiddenStatus = options?.forbiddenStatus ?? 403;

  if (!allowLocalStorage && isLocalStorageMode()) {
    return NextResponse.json({ error: localStorageError }, { status: 400 });
  }

  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo?.username || (await isSessionRevoked(authInfo))) {
    return NextResponse.json({ error: unauthorizedError }, { status: 401 });
  }

  const username = authInfo.username;
  if (username === process.env.USERNAME) {
    return { username, role: 'owner', tokenId: authInfo.tokenId };
  }

  const userInfo = await db.getUserInfoV2(username, { bypassCache: true });
  if (!userInfo || userInfo.role !== 'admin' || userInfo.banned) {
    return NextResponse.json(
      { error: forbiddenError },
      { status: forbiddenStatus }
    );
  }

  return { username, role: 'admin', tokenId: authInfo.tokenId };
}
