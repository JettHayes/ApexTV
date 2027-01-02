import { createNetdiskSessionCache } from './session-cache-factory';

export interface TianyiNetdiskSessionFile {
  name: string;
  fileId: string;
  shareId: string;
  size?: number;
}

export interface TianyiNetdiskSession {
  id: string;
  provider: 'tianyi';
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  shareId: string;
  shareMode: string;
  isFolder: string | number | boolean;
  accessCode: string;
  files: TianyiNetdiskSessionFile[];
  createdAt: number;
  expiresAt: number;
}

interface CreateTianyiNetdiskSessionInput {
  id?: string;
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  shareId: string;
  shareMode: string;
  isFolder: string | number | boolean;
  accessCode: string;
  files: TianyiNetdiskSessionFile[];
}

const tianyiSessionCache = createNetdiskSessionCache<
  'tianyi',
  TianyiNetdiskSessionFile,
  TianyiNetdiskSession,
  CreateTianyiNetdiskSessionInput
>({
  provider: 'tianyi',
  invalidIdMessage: '无效的天翼云盘播放 ID',
  buildExtra: (input) => ({
    shareId: input.shareId,
    shareMode: input.shareMode,
    isFolder: input.isFolder,
    accessCode: input.accessCode,
  }),
});

export const buildTianyiNetdiskId = tianyiSessionCache.buildId;
export const parseTianyiNetdiskId = tianyiSessionCache.parseId;
export const createTianyiNetdiskSession = tianyiSessionCache.create;
export const getTianyiNetdiskSession = tianyiSessionCache.get;
export const refreshTianyiNetdiskSession = tianyiSessionCache.refresh;
