import { getConfig } from '@/lib/config';

import { listQuarkShareVideos } from './quark.client';
import type { QuarkPlayMode } from './quark.client';
import {
  createQuarkNetdiskSession,
  getQuarkNetdiskSession,
  parseQuarkNetdiskId,
  refreshQuarkNetdiskSession,
} from './quark-session-cache';
import { resolveOrRefreshNetdiskSession } from './session-cache-factory';

export async function resolveQuarkSession(id: string, ownerUsername?: string) {
  const config = await getConfig();
  const quarkConfig = config.NetDiskConfig?.Quark;
  if (!quarkConfig?.Enabled || !quarkConfig.Cookie) {
    throw new Error('夸克网盘未配置或未启用');
  }

  const session = await resolveOrRefreshNetdiskSession({
    id,
    ownerUsername,
    getSession: getQuarkNetdiskSession,
    refreshSession: refreshQuarkNetdiskSession,
    parseId: parseQuarkNetdiskId,
    restoreFailureMessage: '夸克网盘播放信息恢复失败',
    restoreSession: async (payload) => {
      const result = await listQuarkShareVideos(
        payload.shareUrl,
        quarkConfig.Cookie,
        payload.passcode || ''
      );
      return createQuarkNetdiskSession({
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

  const playMode: QuarkPlayMode =
    quarkConfig.PlayMode === 'direct_first' ? 'direct_first' : 'transcode_first';

  return {
    session,
    cookie: quarkConfig.Cookie,
    savePath: quarkConfig.SavePath || '/',
    playMode,
    multiThreadPlayback: Boolean(quarkConfig.MultiThreadPlayback),
  };
}
