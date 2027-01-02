import { createNetdiskSessionCache } from './session-cache-factory';

export interface QuarkNetdiskSessionFile {
  fid: string;
  name: string;
  size?: number;
  shareFidToken?: string;
  pdirFid?: string;
}

export interface QuarkPlayUrlCacheItem {
  name: string;
  url: string;
  priority: number;
}

export interface QuarkNetdiskSession {
  id: string;
  provider: 'quark';
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  shareId: string;
  shareToken: string;
  files: QuarkNetdiskSessionFile[];
  savedFileIds: Record<string, string>;
  playUrlCaches: Record<
    string,
    { urls: QuarkPlayUrlCacheItem[]; expiresAt: number }
  >;
  playFolderFid?: string;
  playFolderPath?: string;
  createdAt: number;
  expiresAt: number;
}

interface CreateQuarkNetdiskSessionInput {
  id?: string;
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  shareId: string;
  shareToken: string;
  files: QuarkNetdiskSessionFile[];
}

const quarkSessionCache = createNetdiskSessionCache<
  'quark',
  QuarkNetdiskSessionFile,
  QuarkNetdiskSession,
  CreateQuarkNetdiskSessionInput
>({
  provider: 'quark',
  invalidIdMessage: '无效的夸克网盘播放 ID',
  buildExtra: (input) => ({
    shareId: input.shareId,
    shareToken: input.shareToken,
    savedFileIds: {},
    playUrlCaches: {},
  }),
});

export const buildQuarkNetdiskId = quarkSessionCache.buildId;
export const parseQuarkNetdiskId = quarkSessionCache.parseId;
export const createQuarkNetdiskSession = quarkSessionCache.create;
export const getQuarkNetdiskSession = quarkSessionCache.get;
export const refreshQuarkNetdiskSession = quarkSessionCache.refresh;
