/* eslint-disable no-console*/

import { NextRequest, NextResponse } from 'next/server';

import { recordDeviceSessionRevocation } from '@/lib/auth-revocation';
import { db, getStorage } from '@/lib/db';
import { getUserDevices, revokeRefreshToken } from '@/lib/refresh-token';
import { requireActiveApiUser } from '@/lib/user-api-auth';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';

  // 不支持 localstorage 模式
  if (storageType === 'localstorage') {
    return NextResponse.json(
      {
        error: '不支持本地存储模式修改密码',
      },
      { status: 400 }
    );
  }

  try {
    // 校验活跃会话与账号状态（强制绕过缓存防已封禁/已撤销会话改密）
    const activeUser = await requireActiveApiUser(request, {
      bypassCache: true,
    });
    if (activeUser instanceof NextResponse) return activeUser;

    const { username, isOwner, tokenId: currentTokenId } = activeUser;

    // 不允许站长修改密码（站长用户名等于 process.env.USERNAME）
    if (isOwner || username === process.env.USERNAME) {
      return NextResponse.json(
        { error: '站长不能通过此接口修改密码' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { newPassword, oldPassword, currentPassword } = body as {
      newPassword?: unknown;
      oldPassword?: unknown;
      currentPassword?: unknown;
    };

    // 验证新密码
    if (!newPassword || typeof newPassword !== 'string') {
      return NextResponse.json({ error: '新密码不得为空' }, { status: 400 });
    }

    // 若调用方传入了旧密码则校验，保持未传旧密码的现有前端兼容
    const suppliedOldPassword = oldPassword ?? currentPassword;
    if (suppliedOldPassword !== undefined) {
      if (
        typeof suppliedOldPassword !== 'string' ||
        !suppliedOldPassword ||
        !(await db.verifyUserV2(username, suppliedOldPassword))
      ) {
        return NextResponse.json({ error: '原密码错误' }, { status: 400 });
      }
    }

    // 修改密码（只更新V2存储）
    await db.changePasswordV2(username, newPassword);

    // 撤销除当前设备外的所有设备会话（含跨实例撤权记录与 Refresh Token）
    try {
      const devices = await getUserDevices(username);
      const storage = getStorage();
      let revokedCount = 0;

      // 撤销所有非当前设备的 token，保留当前设备登录态避免中断改密后的退出流程
      for (const device of devices) {
        if (device.tokenId !== currentTokenId) {
          await recordDeviceSessionRevocation(username, device.tokenId);
          await revokeRefreshToken(username, device.tokenId);
          await storage.deletePushSubscriptionsByTokenId?.(username, device.tokenId);
          revokedCount++;
          console.log(`Revoked token ${device.tokenId} for ${username} after password change`);
        }
      }

      console.log(`Password changed for ${username}, revoked ${revokedCount} other devices`);
    } catch (error) {
      console.error('Failed to revoke other devices after password change:', error);
      // 不影响密码修改的成功，只记录错误
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('修改密码失败:', error);
    return NextResponse.json(
      {
        error: '修改密码失败',
        details: (error as Error).message,
      },
      { status: 500 }
    );
  }
}
