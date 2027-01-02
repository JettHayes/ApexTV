import { NextRequest, NextResponse } from 'next/server';

import {
  getQuarkNetdiskSession,
  parseQuarkNetdiskId,
  refreshQuarkNetdiskSession,
} from '@/lib/netdisk/quark-session-cache';
import { requireNetdiskTempPlayUser } from '@/lib/netdisk/session-cache-factory';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const username = await requireNetdiskTempPlayUser(request);
    if (username instanceof NextResponse) return username;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const episodeIndexRaw = searchParams.get('episodeIndex');
    const format = searchParams.get('format');
    if (!id || episodeIndexRaw == null) {
      return NextResponse.json({ error: '缺少参数' }, { status: 400 });
    }

    const episodeIndex = Number.parseInt(episodeIndexRaw, 10);
    if (!Number.isInteger(episodeIndex) || episodeIndex < 0) {
      return NextResponse.json({ error: '无效的 episodeIndex' }, { status: 400 });
    }

    if (
      !refreshQuarkNetdiskSession(id, username) &&
      !getQuarkNetdiskSession(id, username)
    ) {
      parseQuarkNetdiskId(id, username);
    }

    const proxyUrl = `/api/netdisk/quark/proxy?id=${encodeURIComponent(id)}&episodeIndex=${episodeIndex}`;

    if (format === 'json') {
      return NextResponse.json({ url: proxyUrl, headers: {} });
    }

    return NextResponse.redirect(new URL(proxyUrl, request.url));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '获取播放地址失败' },
      { status: 500 }
    );
  }
}
