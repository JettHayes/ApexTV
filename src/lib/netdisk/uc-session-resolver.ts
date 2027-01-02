import { getConfig } from '@/lib/config';

import { resolveOrRefreshNetdiskSession } from './session-cache-factory';
import { listUCShareVideos } from './uc.client';
import {
  createUCNetdiskSession,
  getUCNetdiskSession,
  parseUCNetdiskId,
  refreshUCNetdiskSession,
} from './uc-session-cache';

export async function resolveUCSession(id: string, ownerUsername?: string) {
  const config = await getConfig();
  const ucConfig = config.NetDiskConfig?.UC;
  if (!ucConfig?.Enabled || !ucConfig.Cookie) {
    throw new Error('UC网盘未配置或未启用');
  }

  const session = await resolveOrRefreshNetdiskSession({
    id,
    ownerUsername,
    getSession: getUCNetdiskSession,
    refreshSession: refreshUCNetdiskSession,
    parseId: parseUCNetdiskId,
    restoreFailureMessage: 'UC网盘播放信息恢复失败',
    restoreSession: async (payload) => {
      const result = await listUCShareVideos(
        payload.shareUrl,
        ucConfig.Cookie,
        payload.passcode || ''
      );
      return createUCNetdiskSession({
        id,
        ownerUsername,
        title: result.title,
        shareUrl: payload.shareUrl,
        passcode: payload.passcode,
        shareId: result.shareId,
        shareToken: result.shareToken,
        files: result.files,
      });
    },
  });

  return {
    session,
    cookie: ucConfig.Cookie,
    token: ucConfig.Token || '',
    savePath: ucConfig.SavePath || '/',
  };
}
