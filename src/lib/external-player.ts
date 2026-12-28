export type ExternalPlayerId =
  | 'potplayer'
  | 'vlc'
  | 'mpv'
  | 'mxplayer'
  | 'nplayer'
  | 'iina';

export interface ExternalPlayerItem {
  id: ExternalPlayerId;
  name: string;
  icon: string;
  platformHint: string;
}

export interface ClientPlatformInfo {
  isIOS: boolean;
  isAndroid: boolean;
  isMac: boolean;
  isWindows: boolean;
}

export interface ExternalLaunchResult {
  ok: boolean;
  status: 'success' | 'info' | 'error';
  title: string;
  description?: string;
  href?: string;
}

export const EXTERNAL_PLAYERS: readonly ExternalPlayerItem[] = [
  {
    id: 'potplayer',
    name: 'PotPlayer',
    icon: '/players/potplayer.png',
    platformHint: 'Windows',
  },
  {
    id: 'vlc',
    name: 'VLC',
    icon: '/players/vlc.png',
    platformHint: '跨平台',
  },
  {
    id: 'mpv',
    name: 'MPV',
    icon: '/players/mpv.png',
    platformHint: '跨平台',
  },
  {
    id: 'mxplayer',
    name: 'MX Player',
    icon: '/players/mxplayer.png',
    platformHint: 'Android',
  },
  {
    id: 'nplayer',
    name: 'nPlayer',
    icon: '/players/nplayer.png',
    platformHint: 'iOS / Android / macOS',
  },
  {
    id: 'iina',
    name: 'IINA',
    icon: '/players/iina.png',
    platformHint: 'macOS',
  },
] as const;

const PLAYER_MAP: Record<ExternalPlayerId, ExternalPlayerItem> = {
  potplayer: EXTERNAL_PLAYERS[0],
  vlc: EXTERNAL_PLAYERS[1],
  mpv: EXTERNAL_PLAYERS[2],
  mxplayer: EXTERNAL_PLAYERS[3],
  nplayer: EXTERNAL_PLAYERS[4],
  iina: EXTERNAL_PLAYERS[5],
};

const DIRECT_FILE_PATH_RE = /\.(mp4|mkv|webm|mov|avi|flv|ts|m4v|wmv)$/i;

/** 无广告私人影库/网盘源，绝不走 /api/proxy-m3u8 去广告代理 */
const AD_FREE_PRIVATE_SOURCES = new Set([
  'openlist',
  'emby',
  'xiaoya',
  'netdisk',
  'quark',
  'uc',
  'baidu',
  '115',
  '123',
  'tianyi',
  'yd',
  'directplay',
]);

/** 强绑定客户端 IP/Referer 的网盘预览或直链域名，不能绕道服务端反代 */
const DIRECT_ONLY_HOST_RE =
  /(?:aliyundrive\.com|alipan\.com|quark\.cn|115\.com|115cdn\.|baidupcs\.com|ctfile\.|123pan\.|189\.cn|uc\.cn)$/i;

export function detectClientPlatform(): ClientPlatformInfo {
  if (typeof navigator === 'undefined') {
    return { isIOS: false, isAndroid: false, isMac: false, isWindows: false };
  }
  const ua = navigator.userAgent || '';
  const platform = navigator.platform || '';
  const touchPoints = navigator.maxTouchPoints || 0;
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (platform === 'MacIntel' && touchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isWindows = /Windows/i.test(ua);
  const isMac = !isIOS && (/Macintosh|Mac OS X/i.test(ua) || /Mac/i.test(platform));
  return { isIOS, isAndroid, isMac, isWindows };
}

export function normalizeExternalPlaybackUrl(
  rawUrl: string
): { ok: true; url: string } | { ok: false; reason: string } {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { ok: false, reason: '暂无可用的播放地址' };
  }
  if (/^(blob|data):/i.test(trimmed)) {
    return {
      ok: false,
      reason: '当前为本地缓存流，无法交给外部播放器打开',
    };
  }
  try {
    const base =
      typeof window !== 'undefined' ? window.location.origin : undefined;
    const parsed = new URL(trimmed, base);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        ok: false,
        reason: '当前播放地址不是标准 HTTP/HTTPS 流，无法交给外部播放器打开',
      };
    }
    return { ok: true, url: parsed.href };
  } catch {
    return { ok: false, reason: '播放地址格式无效，无法交给外部播放器打开' };
  }
}

/**
 * 判断原始地址是否适合走 /api/proxy-m3u8 去广告代理。
 * 私人影库/网盘源、站内相对代理路径（/api/...）、blob/data 缓存流、网盘直链域名，
 * 以及明确的 mp4/mkv/flv 等单文件直链不走 m3u8 代理。
 */
export function shouldUseM3u8AdBlockProxy(
  rawUrl: string,
  source?: string
): boolean {
  const normalizedSource = (source || '').trim().toLowerCase();
  if (normalizedSource && AD_FREE_PRIVATE_SOURCES.has(normalizedSource)) {
    return false;
  }
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    if (
      typeof window !== 'undefined' &&
      parsed.origin === window.location.origin &&
      parsed.pathname.startsWith('/api/')
    ) {
      return false;
    }
    if (DIRECT_ONLY_HOST_RE.test(parsed.hostname)) {
      return false;
    }
    if (DIRECT_FILE_PATH_RE.test(parsed.pathname)) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function buildAndroidIntentUrl(
  normalizedUrl: string,
  packageName: string,
  title?: string
): string {
  const parsed = new URL(normalizedUrl);
  const scheme = parsed.protocol.replace(':', '');
  const hostAndPath = normalizedUrl.replace(/^https?:\/\//i, '');
  const titlePart = title?.trim()
    ? `S.title=${encodeURIComponent(title.trim())};`
    : '';
  return `intent://${hostAndPath}#Intent;action=android.intent.action.VIEW;scheme=${scheme};type=video/*;package=${packageName};${titlePart}end`;
}

export function buildExternalPlayerHref(
  playerId: ExternalPlayerId,
  normalizedUrl: string,
  options?: {
    title?: string;
    platform?: ClientPlatformInfo;
  }
): string {
  const platform = options?.platform ?? detectClientPlatform();
  const title = options?.title?.trim() || '视频播放';

  switch (playerId) {
    case 'potplayer':
      return `potplayer://${normalizedUrl}`;
    case 'vlc':
      if (platform.isIOS) {
        return `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(
          normalizedUrl
        )}`;
      }
      if (platform.isAndroid) {
        return buildAndroidIntentUrl(normalizedUrl, 'org.videolan.vlc', title);
      }
      return `vlc://${normalizedUrl}`;
    case 'mpv':
      if (platform.isAndroid) {
        return buildAndroidIntentUrl(normalizedUrl, 'is.xyz.mpv', title);
      }
      return `mpv://${normalizedUrl}`;
    case 'mxplayer':
      return buildAndroidIntentUrl(
        normalizedUrl,
        'com.mxtech.videoplayer.ad',
        title
      );
    case 'nplayer':
      return `nplayer-${normalizedUrl}`;
    case 'iina':
      return `iina://weblink?url=${encodeURIComponent(normalizedUrl)}`;
  }
}

function getPlatformMismatchHint(
  playerId: ExternalPlayerId,
  platform: ClientPlatformInfo
): string | null {
  if (playerId === 'potplayer' && (platform.isIOS || platform.isAndroid || platform.isMac)) {
    return 'PotPlayer 仅支持 Windows，请确认当前设备已安装对应客户端。';
  }
  if (playerId === 'iina' && (platform.isWindows || platform.isAndroid || platform.isIOS)) {
    return 'IINA 仅支持 macOS，请确认当前设备为 Mac 并已安装 IINA。';
  }
  if (playerId === 'mxplayer' && (platform.isWindows || platform.isMac || platform.isIOS)) {
    return 'MX Player 仅支持 Android 设备（含安卓平板）。';
  }
  if (playerId === 'nplayer' && platform.isWindows) {
    return 'nPlayer 主要支持 iOS / Android / macOS。';
  }
  return null;
}

function triggerProtocolLink(href: string): void {
  if (typeof document === 'undefined') return;
  const link = document.createElement('a');
  link.href = href;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function launchExternalPlayer(
  playerId: ExternalPlayerId,
  rawUrl: string,
  options?: {
    title?: string;
  }
): ExternalLaunchResult {
  const player = PLAYER_MAP[playerId];
  const normalized = normalizeExternalPlaybackUrl(rawUrl);
  if (!normalized.ok) {
    return {
      ok: false,
      status: 'error',
      title: `无法使用 ${player.name} 打开`,
      description: normalized.reason,
    };
  }

  const platform = detectClientPlatform();
  const href = buildExternalPlayerHref(playerId, normalized.url, {
    title: options?.title,
    platform,
  });

  triggerProtocolLink(href);

  const mismatchHint = getPlatformMismatchHint(playerId, platform);
  if (mismatchHint) {
    return {
      ok: true,
      status: 'info',
      title: `已尝试唤起 ${player.name}`,
      description: mismatchHint,
      href,
    };
  }

  return {
    ok: true,
    status: 'success',
    title: `已交给 ${player.name} 打开`,
    description: '需要本机已安装该软件并允许浏览器唤起外部应用，否则页面不会切换。',
    href,
  };
}
