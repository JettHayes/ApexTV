import { createNetdiskSessionCache } from './session-cache-factory';

export interface UCNetdiskSessionFile {
  fid: string;
  name: string;
  size?: number;
  shareFidToken?: string;
  pdirFid?: string;
}

export interface UCNetdiskSession {
  id: string;
  provider: 'uc';
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  shareId: string;
  shareToken: string;
  files: UCNetdiskSessionFile[];
  savedFileIds: Record<string, string>;
  playFolderFid?: string;
  playFolderPath?: string;
  createdAt: number;
  expiresAt: number;
}

interface CreateUCNetdiskSessionInput {
  id?: string;
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  shareId: string;
  shareToken: string;
  files: UCNetdiskSessionFile[];
}

const ucSessionCache = createNetdiskSessionCache<
  'uc',
  UCNetdiskSessionFile,
  UCNetdiskSession,
  CreateUCNetdiskSessionInput
>({
  provider: 'uc',
  invalidIdMessage: '无效的UC网盘播放 ID',
  buildExtra: (input) => ({
    shareId: input.shareId,
    shareToken: input.shareToken,
    savedFileIds: {},
  }),
});

export const buildUCNetdiskId = ucSessionCache.buildId;
export const parseUCNetdiskId = ucSessionCache.parseId;
export const createUCNetdiskSession = ucSessionCache.create;
export const getUCNetdiskSession = ucSessionCache.get;
export const refreshUCNetdiskSession = ucSessionCache.refresh;
