import { appErrorPayload, reportAppError } from '@/lib/app-error';
/* eslint-disable no-console,@typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';

import { getAuthInfoFromCookie } from '@/lib/auth';
import { db } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  if (storageType === 'localstorage') {
    return NextResponse.json(
      {
        error: '不支持本地存储进行用户列表查询',
      },
      { status: 400 }
    );
  }

  try {
    const authInfo = getAuthInfoFromCookie(request);
    if (!authInfo || !authInfo.username) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (authInfo.username !== process.env.USERNAME) {
      const operator = await db.getUserInfoV2(authInfo.username, { bypassCache: true });
      if (!operator || operator.banned || operator.role !== 'admin') {
        return NextResponse.json({ error: '权限不足' }, { status: 403 });
      }
    }

    // 获取分页参数
    const { searchParams } = new URL(request.url);
    const group = searchParams.get('group');
    if (group) {
      const names = await db.getUsersByTag(group);
      const members: { username: string; role: 'owner' | 'admin' | 'user' }[] =
        [];
      for (const username of new Set(names)) {
        const info = await db.getUserInfoV2(username);
        if (!info?.tags?.includes(group)) continue;
        if (
          username === process.env.USERNAME ||
          info.role === 'owner' ||
          (authInfo.username !== process.env.USERNAME && info.role !== 'user')
        ) {
          return NextResponse.json(
            { error: '该用户组含受保护账号，请先由站长处理成员关系' },
            { status: 403 }
          );
        }
        members.push({ username, role: info.role });
      }
      return NextResponse.json(
        { users: members, total: members.length },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = parseInt(searchParams.get('limit') || '10', 10);
    const search = (searchParams.get('search') || '').trim();
    const offset = (page - 1) * limit;

    // 获取用户列表（优先使用新版本）
    const result = await db.getUserListV2(
      offset,
      limit,
      process.env.USERNAME,
      search
    );

    if (result.users.length > 0) {
      // 使用新版本数据
      return NextResponse.json(
        {
          users: result.users,
          total: result.total,
          page,
          limit,
          totalPages: Math.ceil(result.total / limit),
        },
        {
          headers: {
            'Cache-Control': 'no-store',
          },
        }
      );
    }

    return NextResponse.json(
      {
        users: [],
        total: 0,
        page,
        limit,
        totalPages: 0,
      },
      {
        headers: {
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error) {
    reportAppError(error, '获取用户列表失败');
    return NextResponse.json(
      {
        ...{
          error: '获取用户列表失败',
          details: (error as Error).message,
        },
        ...appErrorPayload(error, '后台配置服务', 500),
      },
      { status: 500 }
    );
  }
}
