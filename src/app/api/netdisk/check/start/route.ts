import { NextRequest, NextResponse } from 'next/server';

import {
  assertNetdiskCheckPlatform,
  getNetdiskCheckCooldownRemainingMs,
  startNetdiskCheckTask,
} from '@/lib/netdisk-check-task';
import { requireActiveFeatureUser } from '@/lib/user-api-auth';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const username = await requireActiveFeatureUser(
      request,
      'netdisk_search',
      '无权限使用网盘有效性检测'
    );
    if (username instanceof NextResponse) return username;

    const body = await request.json();
    const platform = assertNetdiskCheckPlatform(String(body?.platform || ''));
    const links = Array.isArray(body?.links)
      ? body.links.map((item: unknown) => String(item || ''))
      : [];
    const task = startNetdiskCheckTask({
      platform,
      links,
      ownerUsername: username,
    });
    return NextResponse.json({
      taskId: task.id,
      task,
      cooldownRemainingMs: getNetdiskCheckCooldownRemainingMs(),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '启动检测任务失败' },
      { status: 400 }
    );
  }
}
