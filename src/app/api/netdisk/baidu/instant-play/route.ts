import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import { listBaiduShareVideos } from '@/lib/netdisk/baidu.client';
import { createBaiduNetdiskSession } from '@/lib/netdisk/baidu-session-cache';
import { requireNetdiskTempPlayUser } from '@/lib/netdisk/session-cache-factory';
import { NETDISK_BAIDU_SOURCE } from '@/lib/netdisk/source';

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
    const baiduConfig = config.NetDiskConfig?.Baidu;
    if (!baiduConfig?.Enabled || !baiduConfig.Cookie) {
      return NextResponse.json({ error: '百度网盘未配置或未启用' }, { status: 400 });
    }

    const result = await listBaiduShareVideos(shareUrl, baiduConfig.Cookie, passcode || '');
    const session = createBaiduNetdiskSession({
      ownerUsername: username,
      title: title || result.title,
      shareUrl,
      passcode,
      files: result.files,
      meta: result.meta,
      cookie: result.cookie,
    });

    return NextResponse.json({
      success: true,
      source: NETDISK_BAIDU_SOURCE,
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
