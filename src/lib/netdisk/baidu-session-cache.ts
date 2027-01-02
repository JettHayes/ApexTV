import { createNetdiskSessionCache } from './session-cache-factory';

export interface BaiduNetdiskSessionFile {
  fid: string;
  name: string;
  size?: number;
  path?: string;
}

export interface BaiduNetdiskSessionMeta {
  uk: string;
  shareid: string;
  randsk: string;
  shareId: string;
}

export interface BaiduNetdiskSession {
  id: string;
  provider: 'baidu';
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  files: BaiduNetdiskSessionFile[];
  meta: BaiduNetdiskSessionMeta;
  cookie: string;
  createdAt: number;
  expiresAt: number;
}

interface CreateBaiduNetdiskSessionInput {
  id?: string;
  ownerUsername?: string;
  title: string;
  shareUrl: string;
  passcode?: string;
  files: BaiduNetdiskSessionFile[];
  meta: BaiduNetdiskSessionMeta;
  cookie: string;
}

const baiduSessionCache = createNetdiskSessionCache<
  'baidu',
  BaiduNetdiskSessionFile,
  BaiduNetdiskSession,
  CreateBaiduNetdiskSessionInput
>({
  provider: 'baidu',
  invalidIdMessage: '无效的百度网盘播放 ID',
  buildExtra: (input) => ({
    meta: input.meta,
    cookie: input.cookie,
  }),
});

export const buildBaiduNetdiskId = baiduSessionCache.buildId;
export const parseBaiduNetdiskId = baiduSessionCache.parseId;
export const createBaiduNetdiskSession = baiduSessionCache.create;
export const getBaiduNetdiskSession = baiduSessionCache.get;
export const refreshBaiduNetdiskSession = baiduSessionCache.refresh;
