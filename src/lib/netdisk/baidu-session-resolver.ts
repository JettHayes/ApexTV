import { getConfig } from '@/lib/config';

import { listBaiduShareVideos } from './baidu.client';
import {
  createBaiduNetdiskSession,
  getBaiduNetdiskSession,
  parseBaiduNetdiskId,
  refreshBaiduNetdiskSession,
} from './baidu-session-cache';
import { resolveOrRefreshNetdiskSession } from './session-cache-factory';

export async function resolveBaiduSession(id: string, ownerUsername?: string) {
  const config = await getConfig();
  const baiduConfig = config.NetDiskConfig?.Baidu;
  if (!baiduConfig?.Enabled || !baiduConfig.Cookie) {
    throw new Error('百度网盘未配置或未启用');
  }

  const session = await resolveOrRefreshNetdiskSession({
    id,
    ownerUsername,
    getSession: getBaiduNetdiskSession,
    refreshSession: refreshBaiduNetdiskSession,
    parseId: parseBaiduNetdiskId,
    restoreFailureMessage: '百度网盘播放信息恢复失败',
    restoreSession: async (payload) => {
      const result = await listBaiduShareVideos(
        payload.shareUrl,
        baiduConfig.Cookie,
        payload.passcode || ''
      );
      return createBaiduNetdiskSession({
        id,
        ownerUsername,
        title: result.title,
        shareUrl: payload.shareUrl,
        passcode: payload.passcode,
        files: result.files,
        meta: result.meta,
        cookie: result.cookie,
      });
    },
  });

  return { session, cookie: session.cookie || baiduConfig.Cookie };
}
