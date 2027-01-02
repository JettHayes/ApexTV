import type { Pan123ShareVideoFile } from './pan123.client';
import { createNetdiskSessionCache } from './session-cache-factory';

export interface Pan123NetdiskSession {
  id: string;
  provider: 'pan123';
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  files: Pan123ShareVideoFile[];
  createdAt: number;
  expiresAt: number;
}

const pan123SessionCache = createNetdiskSessionCache<
  'pan123',
  Pan123ShareVideoFile,
  Pan123NetdiskSession
>({
  provider: 'pan123',
  invalidIdMessage: '无效的123网盘播放 ID',
});

export const buildPan123NetdiskId = pan123SessionCache.buildId;
export const parsePan123NetdiskId = pan123SessionCache.parseId;
export const createPan123NetdiskSession = pan123SessionCache.create;
export const getPan123NetdiskSession = pan123SessionCache.get;
export const refreshPan123NetdiskSession = pan123SessionCache.refresh;
