import { appErrorPayload } from '@/lib/app-error';
/* eslint-disable no-console */

import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { resetConfig } from '@/lib/config';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const owner = requireSiteOwner(request, {
    checkLocalStorageFirst: true,
    unauthorizedError: 'Unauthorized',
    forbiddenError: '仅支持站长重置配置',
    forbiddenStatus: 401,
  });
  if (typeof owner !== 'string') return owner;

  try {
    await resetConfig();

    return NextResponse.json(
      { ok: true },
      {
        headers: {
          'Cache-Control': 'no-store', // 管理员配置不缓存
        },
      }
    );
  } catch (error) {
    return NextResponse.json(
      {...{
        error: '重置管理员配置失败',
        details: (error as Error).message,
      }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
