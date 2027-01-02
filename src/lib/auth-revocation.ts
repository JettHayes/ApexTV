/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

import {
  invalidateDeviceAccessToken,
  invalidateUserAccessTokens,
  isAccessTokenInvalidated,
} from './access-token-invalidation';
import type { AuthInfo } from './auth';
import { TOKEN_CONFIG } from './token-config';

const USER_REVOKED_HASH_KEY = 'auth_revoked:users';
const DEVICE_REVOKED_HASH_KEY = 'auth_revoked:devices';

let getStorageFn: (() => any) | null = null;

async function loadStorageAdapter(): Promise<any | null> {
  try {
    if (!getStorageFn) {
      const dbMod = await import('./db');
      getStorageFn = dbMod.getStorage;
    }
    const storage = getStorageFn();
    const adapter = storage?.adapter;
    if (
      adapter &&
      typeof adapter.hSet === 'function' &&
      typeof adapter.hGet === 'function'
    ) {
      return adapter;
    }
  } catch {
    // 忽略局部不可用，降级到进程内撤权表
  }
  return null;
}

/**
 * 标记用户的既有 Access Token 在所有实例上失效（用于封禁、降级、删号、改密等）。
 */
export async function recordUserSessionRevocation(
  username: string,
  revokedAt = Date.now()
): Promise<void> {
  if (!username) return;
  invalidateUserAccessTokens(username, revokedAt);

  const adapter = await loadStorageAdapter();
  if (!adapter) return;
  try {
    await adapter.hSet(USER_REVOKED_HASH_KEY, username, String(revokedAt));
  } catch (error) {
    console.warn('[auth-revocation] 写入用户撤权时间戳失败:', (error as Error)?.message);
  }
}

/**
 * 标记单个设备的 Access Token 在所有实例上失效（用于登出、单设备下线等）。
 */
export async function recordDeviceSessionRevocation(
  username: string,
  tokenId: string,
  revokedAt = Date.now()
): Promise<void> {
  if (!username || !tokenId) return;
  invalidateDeviceAccessToken(username, tokenId, revokedAt);

  const adapter = await loadStorageAdapter();
  if (!adapter) return;
  try {
    await adapter.hSet(
      DEVICE_REVOKED_HASH_KEY,
      `${username}:${tokenId}`,
      String(revokedAt)
    );
  } catch (error) {
    console.warn('[auth-revocation] 写入设备撤权时间戳失败:', (error as Error)?.message);
  }
}

/**
 * 检查会话是否已被跨实例撤销（优先命中进程内表，未命中再查共享存储）。
 * 仅在管理后台与敏感写/账户接口调用，不影响静态资源与媒体分片。
 */
export async function isSessionRevoked(authInfo: AuthInfo | null): Promise<boolean> {
  if (!authInfo?.username || !authInfo.timestamp) {
    return false;
  }

  if (isAccessTokenInvalidated(authInfo)) {
    return true;
  }

  const adapter = await loadStorageAdapter();
  if (!adapter) return false;

  const now = Date.now();
  const expiryWindow = TOKEN_CONFIG.ACCESS_TOKEN_AGE + 60 * 1000;

  try {
    const userRaw = await adapter.hGet(USER_REVOKED_HASH_KEY, authInfo.username);
    if (userRaw) {
      const revokedAt = Number(userRaw);
      if (Number.isFinite(revokedAt)) {
        if (now - revokedAt <= expiryWindow) {
          invalidateUserAccessTokens(authInfo.username, revokedAt);
          if (authInfo.timestamp <= revokedAt) {
            return true;
          }
        } else if (typeof adapter.hDel === 'function') {
          void adapter.hDel(USER_REVOKED_HASH_KEY, authInfo.username).catch(() => {});
        }
      }
    }

    if (authInfo.tokenId) {
      const deviceField = `${authInfo.username}:${authInfo.tokenId}`;
      const deviceRaw = await adapter.hGet(DEVICE_REVOKED_HASH_KEY, deviceField);
      if (deviceRaw) {
        const revokedAt = Number(deviceRaw);
        if (Number.isFinite(revokedAt)) {
          if (now - revokedAt <= expiryWindow) {
            invalidateDeviceAccessToken(authInfo.username, authInfo.tokenId, revokedAt);
            if (authInfo.timestamp <= revokedAt) {
              return true;
            }
          } else if (typeof adapter.hDel === 'function') {
            void adapter.hDel(DEVICE_REVOKED_HASH_KEY, deviceField).catch(() => {});
          }
        }
      }
    }
  } catch (error) {
    console.warn('[auth-revocation] 读取撤权状态失败:', (error as Error)?.message);
  }

  return false;
}
