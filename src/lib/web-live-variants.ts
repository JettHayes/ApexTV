import type { WebLiveVariant } from './web-live';

export interface WebLivePreference {
  quality: string;
  cdn?: string;
  type: 'hls' | 'flv';
  format?: WebLiveVariant['format'];
}

export const qualityName = (item: WebLiveVariant): string =>
  (item as WebLiveVariant & { qualityLabel?: string }).qualityLabel || item.label.split(/\s*·\s*/)[0];

export const qualityOptions = (items: WebLiveVariant[]): string[] =>
  Array.from(new Set(items.map(qualityName)));

export const qualityDisplayName = (item: WebLiveVariant): string =>
  item.resolution ? `${qualityName(item)} · ${item.resolution}` : qualityName(item);

export const formatName = (format: WebLiveVariant['format']): string =>
  format === 'fmp4' ? 'HLS · fMP4（推荐）' : format === 'flv' ? 'FLV' : format === 'ts' ? 'HLS · TS（备用）' : 'HLS';

export const variantFormat = (item: WebLiveVariant): NonNullable<WebLiveVariant['format']> => item.format || item.type;

export function chooseVariant(items: WebLiveVariant[], quality: string, cdn?: string, type?: 'hls' | 'flv', format?: WebLiveVariant['format']): WebLiveVariant | undefined {
  const matchingQuality = items.filter((item) => qualityName(item) === quality);
  const qualityCandidates = matchingQuality.length ? matchingQuality : items;
  const matchingFormat = format ? qualityCandidates.filter(item => item.format === format) : [];
  const candidates = matchingFormat.length ? matchingFormat : qualityCandidates;
  return candidates.find((item) => item.cdn === cdn && item.type === type)
    || candidates.find((item) => item.cdn === cdn && item.type === 'hls')
    || candidates.find((item) => item.type === type)
    || candidates.find((item) => item.type === 'hls')
    || candidates[0];
}

export function resolveVariant(items: WebLiveVariant[], preference: WebLivePreference | null, preferredType: 'hls' | 'flv' = 'hls') {
  const initial = items.find(item => item.format === 'fmp4') || items.find(item => item.type === preferredType) || items[0];
  const selected = preference
    ? chooseVariant(items, preference.quality, preference.cdn, preference.type, preference.format)
    : chooseVariant(items, initial ? qualityName(initial) : '', undefined, initial?.type || preferredType, initial?.format);
  const fallback = !!(preference && selected && (
    qualityName(selected) !== preference.quality || selected.cdn !== preference.cdn || selected.type !== preference.type || selected.format !== preference.format
  ));
  return { selected, fallback };
}

/** 播放失败后优先换同画质线路，再尝试较低画质；不自动切到另一种协议。 */
export function recoveryVariant(items: WebLiveVariant[], preference: WebLivePreference | null, failed: ReadonlySet<string>): WebLiveVariant | undefined {
  if (!preference) return undefined;
  const available = items.filter((item) => item.type === preference.type && !failed.has(item.id));
  const sameQuality = available.find((item) => qualityName(item) === preference.quality);
  if (sameQuality) return sameQuality;
  const qualities = qualityOptions(items);
  const previousIndex = qualities.indexOf(preference.quality);
  if (previousIndex < 0) return undefined;
  return available.find((item) => qualities.indexOf(qualityName(item)) > previousIndex);
}
