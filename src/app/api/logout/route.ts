import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { clearAuthCookies } from '@/lib/auth-cookie';
import { recordDeviceSessionRevocation } from '@/lib/auth-revocation';
import { verifySameOriginCsrf } from '@/lib/csrf';
import { getStorage } from '@/lib/db';
import { revokeRefreshToken } from '@/lib/refresh-token';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const csrfError = verifySameOriginCsrf(request);
  if (csrfError) {
    return csrfError;
  }

  const authInfo = getAuthInfoFromCookie(request);

  // 撤销当前设备的 Refresh Token 并写入跨实例撤权
  if (authInfo && authInfo.username && authInfo.tokenId) {
    try {
      await recordDeviceSessionRevocation(authInfo.username, authInfo.tokenId);
      await revokeRefreshToken(authInfo.username, authInfo.tokenId);
      const storage = getStorage();
      await storage.deletePushSubscriptionsByTokenId?.(authInfo.username, authInfo.tokenId);
    } catch (error) {
      console.error('Failed to revoke refresh token:', error);
    }
  }

  const response = NextResponse.json({ ok: true });
  response.headers.set('Cache-Control', 'private, no-store');

  // 清除双认证 cookie
  clearAuthCookies(response, request);

  return response;
}
