import type { Pan115ShareVideoFile } from './pan115.client';
import { createNetdiskSessionCache } from './session-cache-factory';

export interface Pan115NetdiskSession {
  id: string;
  provider: '115';
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  files: Pan115ShareVideoFile[];
  createdAt: number;
  expiresAt: number;
}

const pan115SessionCache = createNetdiskSessionCache<
  '115',
  Pan115ShareVideoFile,
  Pan115NetdiskSession
>({
  provider: '115',
  invalidIdMessage: '无效的115网盘播放 ID',
});

export const buildPan115NetdiskId = pan115SessionCache.buildId;
export const parsePan115NetdiskId = pan115SessionCache.parseId;
export const createPan115NetdiskSession = pan115SessionCache.create;
export const getPan115NetdiskSession = pan115SessionCache.get;
export const refreshPan115NetdiskSession = pan115SessionCache.refresh;
