/* eslint-disable @typescript-eslint/no-explicit-any */
import type { WebLiveVariant } from './web-live';

const qualityKeys = ['ORIGIN', 'FULL_HD1', 'HD1', 'SD1', 'SD2'];
const names: Record<string, string> = { ORIGIN: '原画', FULL_HD1: '超清', HD1: '高清', SD1: '标清', SD2: '流畅' };

/** 只使用平台返回的媒体 URL；相同画质、格式与主机不会重复列作线路。 */
export function collectDouyinVariants(stream: any): WebLiveVariant[] {
  const variants: WebLiveVariant[] = [];
  const seen = new Set<string>();
  const add = (value: unknown, type: 'hls' | 'flv', qualityLabel: string, quality: number) => {
    if (typeof value !== 'string' || !value) return;
    let url: URL;
    try { url = new URL(value); } catch { return; }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
    const id = `${type}-${qualityLabel}-${url.hostname}`;
    if (seen.has(id)) return;
    seen.add(id);
    variants.push({ id, url: url.href, type, format: type, cdn: url.hostname, quality, qualityLabel, label: `${qualityLabel} · ${type.toUpperCase()}` });
  };
  for (const type of ['flv', 'hls'] as const) {
    const map = type === 'hls' ? stream?.hls_pull_url_map : stream?.flv_pull_url;
    if (!map || typeof map !== 'object') continue;
    const ordered = [...qualityKeys, ...Object.keys(map).filter(key => !qualityKeys.includes(key))];
    for (const key of ordered) {
      const index = qualityKeys.indexOf(key);
      add(map[key], type, names[key] || key, index < 0 ? 0 : qualityKeys.length - index);
    }
  }
  const pull = stream?.live_core_sdk_data?.pull_data;
  let sdk: any;
  try { sdk = typeof pull?.stream_data === 'string' ? JSON.parse(pull.stream_data) : pull?.stream_data; }
  catch { return variants; }
  const qualities = Array.isArray(pull?.options?.qualities) ? pull.options.qualities : [];
  for (const [key, value] of Object.entries(sdk?.data || {})) {
    const data = value as any;
    const definition = qualities.find((item: any) => item.sdk_key === key);
    const qualityLabel = typeof definition?.name === 'string' && definition.name.trim()
      ? definition.name : names[key.toUpperCase()] || key;
    const index = qualityKeys.indexOf(key.toUpperCase());
    const quality = index < 0 ? 0 : qualityKeys.length - index;
    const backups = Array.isArray(data?.backup) ? data.backup : [data?.backup];
    for (const entry of [data?.main, ...backups]) {
      if (!entry || typeof entry !== 'object') continue;
      let params: any;
      try { params = typeof entry.sdk_params === 'string' ? JSON.parse(entry.sdk_params) : entry.sdk_params; } catch { /* 无编码说明时以实际地址为准。 */ }
      if (/hevc|h265/i.test(String(params?.VCodec || ''))) continue;
      add(entry.flv, 'flv', qualityLabel, quality);
      add(entry.hls, 'hls', qualityLabel, quality);
    }
  }
  return variants.sort((a, b) => (b.quality || 0) - (a.quality || 0));
}
