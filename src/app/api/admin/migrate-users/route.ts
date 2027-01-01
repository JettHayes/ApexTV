import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable no-console,@typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { pendingUsers } from '@/lib/admin-user-migration';
import { db } from '@/lib/db';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return NextResponse.json(
      {
        error: '不支持本地存储进行数据迁移',
      },
      { status: 400 }
    );
  }

  try {
    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // 只有站长可以执行迁移
    if (authInfo.username !== process.env.USERNAME) {
      return NextResponse.json({ error: '权限不足' }, { status: 401 });
    }

    const original = await db.getAdminConfig();
    if (!original || !pendingUsers(original).length) {
      return NextResponse.json(
        { error: '没有需要迁移的用户' },
        { status: 400 }
      );
    }
    const result = await db.migrateUsersFromConfig(original);
    const remaining = pendingUsers(await db.getAdminConfig()).length;
    const ok = !remaining && !result.failures.length;
    const message =
      '已核验 ' + result.verified + ' 个账号，待处理 ' + remaining + ' 个';
    return NextResponse.json(
      { ...result, remaining, ok, message, error: ok ? undefined : message },
      { status: ok ? 200 : 409, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    reportAppError(error, '用户数据迁移失败');
    return NextResponse.json(
      {
        ...{
          error: '用户数据迁移失败',
        },
        ...appErrorPayload(error, '后台配置服务', 500),
      },
      { status: 500 }
    );
  }
}
