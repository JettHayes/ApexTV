import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { isSessionRevoked } from '@/lib/auth-revocation';
import { db } from '@/lib/db';
import { type FeaturePermissionKey } from '@/lib/feature-permissions';
import { hasFeaturePermission } from '@/lib/permissions';

export type ActiveUserInfoV2 = NonNullable<
  Awaited<ReturnType<typeof db.getUserInfoV2>>
>;

export interface ActiveApiUser {
  username: string;
  isOwner: boolean;
  userInfo?: ActiveUserInfoV2;
  tokenId?: string;
}

export interface RequireActiveApiUserOptions {
  /**
   * 自定义“用户不存在或已被封禁”统一提示；不传时分别返回“用户不存在”/“用户已被封禁”。
   * 两种情况均严格返回 HTTP 401。
   */
  inactiveUserError?: string;
  /**
   * 是否绕过用户信息内存缓存直接读取最新状态（用于敏感账户写操作）。
   */
  bypassCache?: boolean;
}

/**
 * 解析请求 Cookie 中的登录态，并对非站长用户校验 V2 存储中的存在与封禁状态。
 * 未登录、会话已撤销、用户不存在、用户被封禁均严格返回 HTTP 401。
 */
export async function requireActiveApiUser(
  request: NextRequest,
  options?: RequireActiveApiUserOptions
): Promise<ActiveApiUser | NextResponse> {
  const authInfo = getAuthInfoFromCookie(request);
  if (!authInfo || !authInfo.username) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (await isSessionRevoked(authInfo)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const username = authInfo.username;
  if (username === process.env.USERNAME) {
    return { username, isOwner: true, tokenId: authInfo.tokenId };
  }

  const userInfoV2 = await db.getUserInfoV2(
    username,
    options?.bypassCache ? { bypassCache: true } : undefined
  );
  if (options?.inactiveUserError) {
    if (!userInfoV2 || userInfoV2.banned) {
      return NextResponse.json(
        { error: options.inactiveUserError },
        { status: 401 }
      );
    }
  } else {
    if (!userInfoV2) {
      return NextResponse.json({ error: '用户不存在' }, { status: 401 });
    }
    if (userInfoV2.banned) {
      return NextResponse.json({ error: '用户已被封禁' }, { status: 401 });
    }
  }

  return {
    username,
    isOwner: false,
    userInfo: userInfoV2,
    tokenId: authInfo.tokenId,
  };
}

/**
 * 校验登录态、用户封禁/存在状态（401）以及指定功能权限（403）。
 */
export async function requireActiveFeatureUser(
  request: NextRequest,
  permission: FeaturePermissionKey,
  forbiddenError: string,
  options?: RequireActiveApiUserOptions
): Promise<string | NextResponse> {
  const activeUser = await requireActiveApiUser(request, options);
  if (activeUser instanceof NextResponse) return activeUser;

  const allowed = await hasFeaturePermission(activeUser.username, permission);
  if (!allowed) {
    return NextResponse.json({ error: forbiddenError }, { status: 403 });
  }

  return activeUser.username;
}

export type ParsedBatchDeleteRequest =
  | { mode: 'single'; key: string; source: string; id: string }
  | { mode: 'batch'; keys: string[]; pairs: Array<[string, string]> }
  | { mode: 'all' };

/**
 * 解析 favorites / playrecords DELETE 请求：
 * - 带 query `key=source+id` -> 删除单条
 * - 带 JSON body `{ keys: string[] }` -> 批量删除
 * - 均未提供 -> 清空全部
 */
export async function parseBatchDeleteRequest(
  request: NextRequest
): Promise<ParsedBatchDeleteRequest | NextResponse> {
  const { searchParams } = new URL(request.url);
  const key = searchParams.get('key');
  let keys: string[] | undefined;

  try {
    const text = await request.text();
    if (text) {
      const body = JSON.parse(text);
      if (Array.isArray(body?.keys)) {
        keys = Array.from(
          new Set(body.keys.filter((item: unknown) => typeof item === 'string'))
        );
      }
    }
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (key) {
    const [source, id] = key.split('+');
    if (!source || !id) {
      return NextResponse.json(
        { error: 'Invalid key format' },
        { status: 400 }
      );
    }
    return { mode: 'single', key, source, id };
  }

  if (keys && keys.length > 0) {
    const pairs: Array<[string, string]> = [];
    for (const item of keys) {
      const [source, id] = item.split('+');
      if (!source || !id) {
        return NextResponse.json(
          { error: 'Invalid key format' },
          { status: 400 }
        );
      }
      pairs.push([source, id]);
    }
    return { mode: 'batch', keys, pairs };
  }

  return { mode: 'all' };
}
