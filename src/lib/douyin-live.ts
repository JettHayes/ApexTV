/* eslint-disable @typescript-eslint/no-explicit-any */
import type { WebLiveVariant } from './web-live';

const aliases: Record<string, string> = { origion: 'origin', full_hd1: 'uhd', hd1: 'hd', sd2: 'sd', sd1: 'ld' };
const tiers: Record<string, { name: string; rank: number }> = {
  origin: { name: '原画', rank: 6 }, uhd: { name: '蓝光', rank: 5 }, hd: { name: '超清', rank: 4 },
  sd: { name: '高清', rank: 3 }, ld: { name: '标清', rank: 2 }, md: { name: '流畅', rank: 1 },
};
const canonicalKey = (key: string) => aliases[key.trim().toLowerCase()] || key.trim().toLowerCase();
const object = (value: any): Record<string, any> => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
const decode = (value: any): Record<string, any> => {
  try { return object(typeof value === 'string' ? JSON.parse(value) : value); } catch { return {}; }
};
const lookup = (map: Record<string, any>, key: string): any => map[Object.keys(map).find(item => item.toLowerCase() === key.toLowerCase()) || ''];

function resolutionName(value: unknown): string | undefined {
  if (typeof value !== 'string') return;
  const dimensions = value.match(/^(\d{2,5})\s*[x×]\s*(\d{2,5})$/i);
  if (dimensions) {
    const side = Math.min(Number(dimensions[1]), Number(dimensions[2]));
    return side > 0 ? `${side}P` : undefined;
  }
  return /^\d{3,4}p$/i.test(value) ? value.toUpperCase() : undefined;
}

/** 按 SDK 档位合并新旧键；纯音频不进入视频画质菜单。 */
export function collectDouyinVariants(stream: any): WebLiveVariant[] {
  const pull = stream?.live_core_sdk_data?.pull_data;
  const sdk = object(decode(pull?.stream_data).data);
  const flvMap = object(stream?.flv_pull_url);
  const hlsMap = object(stream?.hls_pull_url_map);
  const descriptions = object(stream?.resolution_name);
  const definitions: any[] = Array.isArray(pull?.options?.qualities) ? pull.options.qualities : [];
  const keys = Array.from(new Set([
    ...Object.keys(sdk), ...definitions.map(item => item?.sdk_key).filter((key): key is string => typeof key === 'string'),
    ...Object.keys(flvMap), ...Object.keys(hlsMap),
  ]));
  interface Group { key: string; name: string; rank: number; resolution?: string; urls: { url: string; type: 'hls' | 'flv'; cdn: string }[] }
  const groups = new Map<string, Group>();
  for (const key of keys) {
    const identity = canonicalKey(key);
    if (['ao', 'audio', 'audio_only', 'audioonly'].includes(identity)) continue;
    const definition = definitions.find(item => typeof item?.sdk_key === 'string' && canonicalKey(item.sdk_key) === identity);
    const data = object(lookup(sdk, key));
    const mainParams = decode(data.main?.sdk_params);
    const rawName = typeof definition?.name === 'string' ? definition.name.trim() : lookup(descriptions, key);
    const resolution = resolutionName(definition?.resolution) || resolutionName(mainParams.resolution);
    let group = groups.get(identity);
    if (!group) {
      group = { key: identity, name: tiers[identity]?.name || (typeof rawName === 'string' && /[\u4e00-\u9fff]/.test(rawName) ? rawName.slice(0,32) : resolution || '其他画质'),
        rank: tiers[identity]?.rank || 0, resolution, urls: [] };
      groups.set(identity, group);
    } else if (!group.resolution && resolution) group.resolution = resolution;
    const add = (value: unknown, type: 'hls' | 'flv') => {
      if (typeof value !== 'string' || !value) return;
      let url: URL;
      try { url = new URL(value); } catch { return; }
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return;
      if (type === 'hls' && /\.flv$/i.test(url.pathname) || type === 'flv' && /\.m3u8$/i.test(url.pathname)) return;
      group!.urls.push({ url: url.href, type, cdn: url.hostname });
    };
    const audioOnly = (entry: any) => {
      const params = decode(entry?.sdk_params);
      return entry?.only_audio === true || entry?.only_audio === 1 || params.only_audio === true || params.only_audio === 1
        || /^(?:none|audio|audio_only)$/i.test(String(params.VCodec || ''));
    };
    const backups = Array.isArray(data.backup) ? data.backup : [data.backup];
    for (const entry of [data.main, ...backups]) {
      if (!entry || typeof entry !== 'object' || audioOnly(entry)) continue;
      const params = decode(entry.sdk_params);
      if (/hevc|h265/i.test(String(params.VCodec || ''))) continue;
      add(entry.flv, 'flv'); add(entry.hls, 'hls');
    }
    if (!audioOnly(data.main)) { add(lookup(flvMap, key), 'flv'); add(lookup(hlsMap, key), 'hls'); }
  }
  const variants: WebLiveVariant[] = [];
  const seenUrls = new Set<string>();
  const seenRoutes = new Set<string>();
  const usedNames = new Set<string>();
  let otherIndex = 0;
  for (const group of Array.from(groups.values()).sort((a, b) => b.rank - a.rank)) {
    const candidates = group.urls.filter(item => !seenUrls.has(item.url));
    if (!candidates.length) continue;
    let name = group.name;
    if (name === '其他画质' || usedNames.has(name)) name = `${name}（档位 ${++otherIndex}）`;
    usedNames.add(name);
    for (const item of candidates) {
      const id = `${item.type}-${group.key}-${item.cdn}`;
      if (seenUrls.has(item.url) || seenRoutes.has(id)) continue;
      seenUrls.add(item.url); seenRoutes.add(id);
      variants.push({ id, url: item.url, type: item.type, format: item.type, cdn: item.cdn, quality: group.rank,
        qualityLabel: name, resolution: group.resolution, label: `${name} · ${item.type.toUpperCase()}` });
    }
  }
  return variants;
}
