import { getConfig } from '@/lib/config';

import { listPan115ShareVideos } from './pan115.client';
import {
  createPan115NetdiskSession,
  getPan115NetdiskSession,
  parsePan115NetdiskId,
  refreshPan115NetdiskSession,
} from './pan115-session-cache';
import { resolveOrRefreshNetdiskSession } from './session-cache-factory';

export async function resolvePan115Session(id: string, ownerUsername?: string) {
  const config = await getConfig();
  const pan115Config = config.NetDiskConfig?.Pan115;
  if (!pan115Config?.Enabled || !pan115Config.Cookie) {
    throw new Error('115网盘未配置或未启用');
  }

  const session = await resolveOrRefreshNetdiskSession({
    id,
    ownerUsername,
    getSession: getPan115NetdiskSession,
    refreshSession: refreshPan115NetdiskSession,
    parseId: parsePan115NetdiskId,
    restoreFailureMessage: '115网盘播放信息恢复失败',
    restoreSession: async (payload) => {
      const result = await listPan115ShareVideos(
        payload.shareUrl,
        payload.passcode || ''
      );
      return createPan115NetdiskSession({
        id,
        ownerUsername,
        title: result.title,
        shareUrl: payload.shareUrl,
        passcode: payload.passcode,
        files: result.files,
      });
    },
  });

  return { session, cookie: pan115Config.Cookie };
}
