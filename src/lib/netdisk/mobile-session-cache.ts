import { createNetdiskSessionCache } from './session-cache-factory';

export interface MobileNetdiskSessionFile {
  name: string;
  contentId: string;
  linkID: string;
  size?: number;
}

export interface MobileNetdiskSession {
  id: string;
  provider: 'mobile';
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  files: MobileNetdiskSessionFile[];
  createdAt: number;
  expiresAt: number;
}

const mobileSessionCache = createNetdiskSessionCache<
  'mobile',
  MobileNetdiskSessionFile,
  MobileNetdiskSession
>({
  provider: 'mobile',
  invalidIdMessage: '无效的移动云盘播放 ID',
});

export const buildMobileNetdiskId = mobileSessionCache.buildId;
export const parseMobileNetdiskId = mobileSessionCache.parseId;
export const createMobileNetdiskSession = mobileSessionCache.create;
export const getMobileNetdiskSession = mobileSessionCache.get;
export const refreshMobileNetdiskSession = mobileSessionCache.refresh;
