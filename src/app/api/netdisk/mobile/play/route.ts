import { NextRequest, NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';
import {
  getMobileShareDownloadUrl,
  getMobileSharePlayUrl,
  listMobileShareVideos,
} from '@/lib/netdisk/mobile.client';
import {
  createMobileNetdiskSession,
  getMobileNetdiskSession,
  parseMobileNetdiskId,
  refreshMobileNetdiskSession,
} from '@/lib/netdisk/mobile-session-cache';
import { requireNetdiskTempPlayUser } from '@/lib/netdisk/session-cache-factory';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  try {
    const username = await requireNetdiskTempPlayUser(request);
    if (username instanceof NextResponse) return username;

    const { searchParams } = new URL(request.url);
    const sessionId = searchParams.get('id') || searchParams.get('session');
    const episodeIndexRaw = searchParams.get('episodeIndex');
    const format = searchParams.get('format');

    if (!sessionId || episodeIndexRaw == null) {
      return NextResponse.json({ error: '缺少参数' }, { status: 400 });
    }

    const episodeIndex = Number.parseInt(episodeIndexRaw, 10);
    if (!Number.isInteger(episodeIndex) || episodeIndex < 0) {
      return NextResponse.json({ error: '无效的 episodeIndex' }, { status: 400 });
    }

    const config = await getConfig();
    const mobileConfig = config.NetDiskConfig?.Mobile;
    if (!mobileConfig?.Enabled || !mobileConfig.Authorization) {
      return NextResponse.json({ error: '移动云盘未配置或未启用' }, { status: 400 });
    }

    let session =
      refreshMobileNetdiskSession(sessionId, username) ||
      getMobileNetdiskSession(sessionId, username);
    if (!session) {
      const payload = parseMobileNetdiskId(sessionId, username);
      const result = await listMobileShareVideos(payload.shareUrl, mobileConfig.Authorization);
      session = createMobileNetdiskSession({
        id: sessionId,
        ownerUsername: username,
        title: result.title,
        shareUrl: payload.shareUrl,
        passcode: payload.passcode,
        files: result.files,
      });
    }

    const file = session.files[episodeIndex];
    if (!file) {
      return NextResponse.json({ error: '播放文件不存在' }, { status: 404 });
    }

    let url = '';
    try {
      url = await getMobileSharePlayUrl(
        file.contentId,
        file.linkID,
        mobileConfig.Authorization
      );
    } catch {
      url = await getMobileShareDownloadUrl(
        file.contentId,
        file.linkID,
        mobileConfig.Authorization
      );
    }
    refreshMobileNetdiskSession(sessionId, username);

    if (format === 'json') {
      return NextResponse.json({ url, headers: {} });
    }

    return NextResponse.redirect(url);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : '获取播放地址失败' },
      { status: 500 }
    );
  }
}
