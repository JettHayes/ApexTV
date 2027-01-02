import { appErrorPayload } from '@/lib/app-error';
import { NextRequest, NextResponse } from 'next/server';

import { requireSiteOwner } from '@/app/api/admin/_owner';
import { getConfig } from '@/lib/config';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const owner = requireSiteOwner(request, {
    checkLocalStorageFirst: true,
    unauthorizedError: 'Unauthorized',
    forbiddenError: '权限不足，仅站长可用',
    forbiddenStatus: 403,
  });
  if (typeof owner !== 'string') return owner;

  try {
    const adminConfig = await getConfig();
    const embyConfig = adminConfig.EmbyConfig || {};

    const exportData = JSON.stringify(embyConfig, null, 2);

    return new NextResponse(exportData, {
      headers: {
        'Content-Type': 'application/json',
        'Content-Disposition': `attachment; filename="emby-config-${Date.now()}.json"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    return NextResponse.json(
      {...{ error: '导出失败: ' + (error as Error).message }, ...appErrorPayload(error, "后台配置服务", 500)},
      { status: 500 }
    );
  }
}
