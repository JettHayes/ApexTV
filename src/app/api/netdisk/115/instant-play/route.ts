import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { listPan115ShareVideos } from '@/lib/netdisk/pan115.client';
import { createPan115NetdiskSession } from '@/lib/netdisk/pan115-session-cache';
import { requireNetdiskTempPlayUser } from '@/lib/netdisk/session-cache-factory';
import { NETDISK_115_SOURCE } from '@/lib/netdisk/source';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const username = await requireNetdiskTempPlayUser(request);
    if (username instanceof NextResponse) return username;

    const { shareUrl, passcode, title } = await request.json();
    if (!shareUrl) {
      return NextResponse.json({ error: '分享链接不能为空' }, { status: 400 });
    }

    const config = await getConfig();
    const pan115Config = config.NetDiskConfig?.Pan115;
    if (!pan115Config?.Enabled || !pan115Config.Cookie) {
      return NextResponse.json({ error: '115网盘未配置或未启用' }, { status: 400 });
    }

    const result = await listPan115ShareVideos(shareUrl, passcode || '');
    const session = createPan115NetdiskSession({
      ownerUsername: username,
      title: title || result.title,
      shareUrl,
      passcode,
      files: result.files,
    });

    return NextResponse.json({
      success: true,
      source: NETDISK_115_SOURCE,
      id: session.id,
      title: title || result.title,
      fileCount: result.files.length,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '立即播放失败' },
      { status: 500 }
    );
  }
}
