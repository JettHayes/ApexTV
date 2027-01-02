import { NextRequest, NextResponse } from 'next/server';

import { getNetdiskCheckCooldownRemainingMs, getNetdiskCheckTask } from '@/lib/netdisk-check-task';
import { requireActiveFeatureUser } from '@/lib/user-api-auth';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const username = await requireActiveFeatureUser(
      request,
      'netdisk_search',
      '无权限使用网盘有效性检测'
    );
    if (username instanceof NextResponse) return username;

    const taskId = request.nextUrl.searchParams.get('id') || '';
    if (!taskId) {
      return NextResponse.json({ error: '缺少任务ID' }, { status: 400 });
    }
    const task = getNetdiskCheckTask(taskId, username);
    if (!task) {
      return NextResponse.json({ error: '任务不存在' }, { status: 404 });
    }
    return NextResponse.json({
      task,
      cooldownRemainingMs: getNetdiskCheckCooldownRemainingMs(),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '获取检测任务失败' },
      { status: 500 }
    );
  }
}
