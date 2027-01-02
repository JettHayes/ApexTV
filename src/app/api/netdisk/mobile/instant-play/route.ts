import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { listMobileShareVideos } from '@/lib/netdisk/mobile.client';
import { createMobileNetdiskSession } from '@/lib/netdisk/mobile-session-cache';
import { requireNetdiskTempPlayUser } from '@/lib/netdisk/session-cache-factory';
import { NETDISK_MOBILE_SOURCE } from '@/lib/netdisk/source';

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
    const mobileConfig = config.NetDiskConfig?.Mobile;
    if (!mobileConfig?.Enabled || !mobileConfig.Authorization) {
      return NextResponse.json({ error: '移动云盘未配置或未启用' }, { status: 400 });
    }

    const result = await listMobileShareVideos(shareUrl, mobileConfig.Authorization);
    const session = createMobileNetdiskSession({
      ownerUsername: username,
      title: title || result.title,
      shareUrl,
      passcode,
      files: result.files,
    });

    return NextResponse.json({
      success: true,
      source: NETDISK_MOBILE_SOURCE,
      id: session.id,
      title: title || result.title,
      totalFiles: result.files.length,
      expiresAt: session.expiresAt,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '立即播放失败' },
      { status: 500 }
    );
  }
}
