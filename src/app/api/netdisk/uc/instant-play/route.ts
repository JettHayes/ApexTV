import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { requireNetdiskTempPlayUser } from '@/lib/netdisk/session-cache-factory';
import { NETDISK_UC_SOURCE } from '@/lib/netdisk/source';
import { listUCShareVideos } from '@/lib/netdisk/uc.client';
import { createUCNetdiskSession } from '@/lib/netdisk/uc-session-cache';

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
    const ucConfig = config.NetDiskConfig?.UC;
    if (!ucConfig?.Enabled || !ucConfig.Cookie) {
      return NextResponse.json({ error: 'UC网盘未配置或未启用' }, { status: 400 });
    }

    const result = await listUCShareVideos(shareUrl, ucConfig.Cookie, passcode || '');
    const session = createUCNetdiskSession({
      ownerUsername: username,
      title: title || result.title,
      shareUrl,
      passcode,
      shareId: result.shareId,
      shareToken: result.shareToken,
      files: result.files,
    });

    return NextResponse.json({
      success: true,
      source: NETDISK_UC_SOURCE,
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
