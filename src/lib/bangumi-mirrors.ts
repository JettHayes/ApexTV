export const BANGUMI_MIRRORS_PATH = '/api/bangumi/mirrors';
export const BANGUMI_OFFICIAL_API_BASE_URL = 'https://api.bgm.tv';
export const BANGUMI_OFFICIAL_IMAGE_BASE_URL = 'https://lain.bgm.tv';
export const BANGUMI_OFFICIAL_SITE_URL = 'https://bgm.tv';

export interface BangumiMirror {
  apiUrl: string;
  lainUrl: string;
  siteUrl?: string;
}

export const BANGUMI_FALLBACK_MIRROR = {
  apiUrl: 'https://api.agm.lat',
  lainUrl: 'https://lain.agm.lat',
  siteUrl: 'https://agm.lat',
} satisfies BangumiMirror;

export interface BangumiMirrorDirectory {
  mirrors: BangumiMirror[];
  expiresAt: number;
}

const BANGUMI_IMAGE_HOSTS = new Set([
  'lain.bgm.tv',
  'r.bgm.tv',
  'lain.bangumi.tv',
  'r.bangumi.tv',
  'bgm.lat',
  'lain.bgm.lat',
  'lain.agm.lat',
]);

function isSafePublicHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (!lower || !lower.includes('.')) return false;
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return false;
  }
  // Reject IPv4 / IPv6 literals
  if (/^\d+(?:\.\d+){3}$/.test(lower) || lower.includes(':')) {
    return false;
  }
  return true;
}

export function resolveDefaultBangumiServerProxyMode(
  apiBaseUrl?: string,
  imageBaseUrl?: string
): 'direct' | 'custom-baseurl' {
  const normalizedImage = (imageBaseUrl || '').trim().replace(/\/+$/, '');
  if (normalizedImage) return 'custom-baseurl';
  const normalizedApi = (apiBaseUrl || '').trim().replace(/\/+$/, '');
  if (normalizedApi && normalizedApi !== BANGUMI_OFFICIAL_API_BASE_URL) {
    return 'custom-baseurl';
  }
  return 'direct';
}

export function normalizeBangumiMirrorUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  try {
    const url = new URL(value);
    if (
      url.protocol === 'https:' &&
      isSafePublicHostname(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    ) {
      return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
    }
  } catch {
    return undefined;
  }
}

export function getBangumiImagePath(imageUrl: string): string | null {
  try {
    const { protocol, hostname, pathname, search } = new URL(imageUrl);
    const lowerHost = hostname.toLowerCase();
    if (
      (protocol === 'https:' || protocol === 'http:') &&
      (BANGUMI_IMAGE_HOSTS.has(lowerHost) ||
        (lowerHost.startsWith('lain.') && pathname.startsWith('/pic/')))
    ) {
      return `${pathname}${search}`;
    }
  } catch {
    return null;
  }
  return null;
}

type BangumiImageMap = Partial<
  Record<'large' | 'common' | 'medium' | 'small' | 'grid', string>
>;

export function normalizeMirrorImages(
  item: { images?: BangumiImageMap | null },
  lainBase: URL
): void {
  const { images } = item;
  if (!images) return;

  const basePath = lainBase.pathname.replace(/\/+$/, '');
  for (const size of ['large', 'common', 'medium', 'small', 'grid'] as const) {
    const image = images[size];
    if (!image) continue;

    try {
      const url = new URL(image, lainBase);
      if (url.host !== lainBase.host) continue;
      const path =
        basePath && url.pathname.startsWith(`${basePath}/`)
          ? url.pathname.slice(basePath.length)
          : url.pathname;
      images[size] = `${BANGUMI_OFFICIAL_IMAGE_BASE_URL}${path}${url.search}`;
    } catch {
      continue;
    }
  }
}

export function normalizeBangumiMirrorPayload(
  data: unknown,
  lainUrl: string
): void {
  let lainBase: URL;
  try {
    lainBase = new URL(lainUrl);
  } catch {
    return;
  }

  if (Array.isArray(data)) {
    for (const entry of data) {
      if (!entry || typeof entry !== 'object') continue;
      if ('images' in entry) {
        normalizeMirrorImages(entry as { images?: BangumiImageMap | null }, lainBase);
      }
      const items = (entry as { items?: unknown }).items;
      if (Array.isArray(items)) {
        for (const item of items) {
          if (item && typeof item === 'object' && 'images' in item) {
            normalizeMirrorImages(
              item as { images?: BangumiImageMap | null },
              lainBase
            );
          }
        }
      }
    }
    return;
  }

  if (data && typeof data === 'object' && 'images' in data) {
    normalizeMirrorImages(data as { images?: BangumiImageMap | null }, lainBase);
  }
}
