import { NextRequest } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { getConfig } from '@/lib/config';
import { hasFeaturePermission } from '@/lib/permissions';

/**
 * 获取 Emby 客户端
 */
export async function getEmbyClient(embyKey?: string) {
  const config = await getConfig();

  if (!config.EmbyConfig?.Sources || config.EmbyConfig.Sources.length === 0) {
    throw new Error('Emby 未配置或未启用');
  }

  const { embyManager } = await import('@/lib/emby-manager');
  return await embyManager.getClient(embyKey);
}

/**
 * 校验 Emby 代理访问权限：TVBox Token（全局或用户）或用户登录（满足其一即可）
 * 固定 'proxy' token 跳过 token 校验，依赖登录 Cookie 与 emby 权限校验
 */
export async function validateEmbyProxyAccess(
  request: NextRequest,
  requestToken: string
): Promise<boolean> {
  const globalToken = process.env.TVBOX_SUBSCRIBE_TOKEN;
  const authInfo = getAuthInfoFromCookie(request);

  let hasValidToken = false;
  if (requestToken === 'proxy') {
    // 固定 proxy token 仅用于同源登录态访问，仍需下面的 cookie 权限校验
    hasValidToken = false;
  } else if (globalToken && requestToken === globalToken) {
    hasValidToken = true;
  } else {
    const { db } = await import('@/lib/db');
    const username = await db.getUsernameByTvboxToken(requestToken);
    if (username) {
      const userInfo = await db.getUserInfoV2(username);
      const allowed = await hasFeaturePermission(username, 'emby');
      if (userInfo && !userInfo.banned && allowed) {
        hasValidToken = true;
      }
    }
  }

  const hasValidAuth = !!(
    authInfo?.username &&
    (await hasFeaturePermission(authInfo.username, 'emby'))
  );

  return hasValidToken || hasValidAuth;
}
