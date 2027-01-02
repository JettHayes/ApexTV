import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { requireAdminOrOwner } from '@/app/api/admin/_owner';
import { recordDeviceSessionRevocation } from '@/lib/auth-revocation';
import { db, getStorage } from '@/lib/db';
import {
  getUserDevices,
  revokeRefreshToken,
} from '@/lib/refresh-token';

export const runtime = 'nodejs';

async function getTargetRole(username: string): Promise<'owner' | 'admin' | 'user' | null> {
  if (username === process.env.USERNAME) return 'owner';
  return (await db.getUserInfoV2(username, { bypassCache: true }))?.role ?? null;
}

export async function GET(request: NextRequest) {
  try {
    const operator = await requireAdminOrOwner(request, {
      localStorageError: '不支持本地存储进行用户设备查询',
      forbiddenStatus: 403,
    });
    if (operator instanceof NextResponse) return operator;

    const { searchParams } = new URL(request.url);
    const targetUsername = (searchParams.get('username') || '').trim();
    if (!targetUsername) {
      return NextResponse.json({ error: '缺少目标用户名' }, { status: 400 });
    }

    const targetRole = await getTargetRole(targetUsername);
    if (!targetRole) {
      return NextResponse.json({ error: '目标用户不存在' }, { status: 404 });
    }

    // 管理员仅可查看普通用户和自己的设备；站长可查看所有用户设备。
    if (
      operator.role === 'admin' &&
      targetUsername !== operator.username &&
      targetRole !== 'user'
    ) {
      return NextResponse.json({ error: '权限不足' }, { status: 403 });
    }

    const devices = await getUserDevices(targetUsername);
    const devicesWithCurrent = devices.map((device) => ({
      ...device,
      isCurrent:
        targetUsername === operator.username && device.tokenId === operator.tokenId,
    }));

    return NextResponse.json(
      { devices: devicesWithCurrent },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    reportAppError(error, "获取用户设备失败");
    return NextResponse.json(
      {...{ error: '获取用户设备失败', details: (error as Error).message }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const operator = await requireAdminOrOwner(request, {
      localStorageError: '不支持本地存储进行用户设备登出',
      forbiddenStatus: 403,
    });
    if (operator instanceof NextResponse) return operator;

    const { username: targetUsername, tokenId } = (await request.json()) as {
      username?: string;
      tokenId?: string;
    };

    if (typeof targetUsername !== 'string' || !targetUsername.trim() ||
        typeof tokenId !== 'string' || !tokenId.trim()) {
      return NextResponse.json(
        { error: '缺少目标用户名或设备 Token' },
        { status: 400 }
      );
    }

    const targetRole = await getTargetRole(targetUsername);
    if (!targetRole) {
      return NextResponse.json({ error: '目标用户不存在' }, { status: 404 });
    }

    // 管理员仅可登出普通用户和自己的设备；站长可登出所有用户设备。
    if (
      operator.role === 'admin' &&
      targetUsername !== operator.username &&
      targetRole !== 'user'
    ) {
      return NextResponse.json({ error: '权限不足' }, { status: 403 });
    }

    // 避免通过管理面板误登出当前会话；当前设备可在个人设备管理中处理。
    if (targetUsername === operator.username && tokenId === operator.tokenId) {
      return NextResponse.json(
        { error: '不能在此处登出当前设备' },
        { status: 400 }
      );
    }

    const devices = await getUserDevices(targetUsername);
    if (!devices.some((device) => device.tokenId === tokenId)) {
      return NextResponse.json({ error: '该用户没有此设备' }, { status: 404 });
    }
    await recordDeviceSessionRevocation(targetUsername, tokenId);
    await revokeRefreshToken(targetUsername, tokenId);
    const storage = getStorage();
    await storage.deletePushSubscriptionsByTokenId?.(targetUsername, tokenId);

    return NextResponse.json({ ok: true });
  } catch (error) {
    reportAppError(error, "登出用户设备失败");
    return NextResponse.json(
      {...{ error: '登出用户设备失败', details: (error as Error).message }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
