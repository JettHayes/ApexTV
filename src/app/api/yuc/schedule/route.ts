import { NextResponse } from 'next/server';

import { appErrorPayload, reportAppError } from '@/lib/app-error';
import type { BangumiScheduleData } from '@/lib/bangumi.client';
import { fetchYucSchedule } from '@/lib/yuc-schedule.server';

export const dynamic = 'force-dynamic';
let cached: { expiresAt: number; data: BangumiScheduleData } | undefined;

export async function GET() {
  try {
    if (cached && cached.expiresAt > Date.now()) return NextResponse.json(cached.data);
    const data = await fetchYucSchedule();
    cached = { data, expiresAt: Date.now() + 5 * 60 * 1000 };
    return NextResponse.json(data, { headers: { 'Cache-Control': 'private, max-age=300' } });
  } catch (error) {
    reportAppError(error, '获取 YUC 时刻表');
    return NextResponse.json(appErrorPayload(error, '获取 YUC 时刻表', 502), { status: 502 });
  }
}
