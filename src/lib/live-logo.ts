/**
 * 生成直播频道台标代理地址；已走 /api/proxy/logo 代理的地址直接返回，避免二次代理。
 */
export function getLiveLogoUrl(logo?: string, source?: string): string {
  if (!logo) return '';
  if (logo.startsWith('/api/proxy/logo')) return logo;
  const sourceParam = source ? `&source=${encodeURIComponent(source)}` : '';
  return `/api/proxy/logo?url=${encodeURIComponent(logo)}${sourceParam}`;
}
