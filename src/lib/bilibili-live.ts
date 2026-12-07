import type { WebLiveVariant } from './web-live';

interface BilibiliCodec {
  codec_name?: string;
  current_qn?: number;
  accept_qn?: number[];
  base_url?: string;
  url_info?: { host?: string; extra?: string }[];
}

export interface BilibiliPlayurl {
  g_qn_desc?: {
    qn: number;
    desc?: string;
    media_base_desc?: { brief_desc?: { desc?: string } };
  }[];
  stream?: {
    protocol_name?: string;
    format?: { format_name?: string; codec?: BilibiliCodec[] }[];
  }[];
}

const formatOrder = { fmp4: 0, ts: 1, hls: 2, flv: 3 };

/** 清晰度名称表不代表当前访客实际拿到了对应媒体地址。 */
export function bilibiliQualityRequests(playurl?: BilibiliPlayurl): number[] {
  const accepted = new Set<number>();
  let current = 0;
  for (const stream of playurl?.stream || []) {
    for (const format of stream.format || []) {
      for (const codec of format.codec || []) {
        if (codec.codec_name !== 'avc') continue;
        current = Math.max(current, Number(codec.current_qn) || 0);
        for (const value of codec.accept_qn || []) {
          const qn = Number(value);
          if (Number.isInteger(qn) && qn > 0) accepted.add(qn);
        }
      }
    }
  }
  return Array.from(accepted).filter(qn => qn < current).sort((a, b) => b - a).slice(0, 3);
}

/** 只收集 API 实际返回的 AVC 地址，不拼造清晰度或 CDN。 */
export function collectBilibiliVariants(playurls: BilibiliPlayurl[]): WebLiveVariant[] {
  const variants: WebLiveVariant[] = [];
  const seen = new Set<string>();
  for (const playurl of playurls) {
    for (const stream of playurl.stream || []) {
      for (const entry of stream.format || []) {
        const format = entry.format_name;
        if (format !== 'ts' && format !== 'fmp4' && format !== 'flv') continue;
        if (stream.protocol_name !== (format === 'flv' ? 'http_stream' : 'http_hls')) continue;
        for (const codec of entry.codec || []) {
          const quality = Number(codec.current_qn);
          if (codec.codec_name !== 'avc' || !Number.isInteger(quality) || quality <= 0 || !codec.base_url) continue;
          const description = playurl.g_qn_desc?.find(q => Number(q.qn) === quality);
          const qualityLabel = description?.desc || `画质 ${quality}`;
          const resolution = description?.media_base_desc?.brief_desc?.desc;
          for (const info of codec.url_info || []) {
            if (!info.host) continue;
            let target: URL;
            try { target = new URL(info.host + codec.base_url + (info.extra || '')); }
            catch { continue; }
            if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) continue;
            const cdn = target.hostname;
            const id = `${format}-avc-${quality}-${cdn}`;
            if (seen.has(id)) continue;
            seen.add(id);
            variants.push({
              id, url: target.href, type: format === 'flv' ? 'flv' : 'hls',
              format, cdn, quality, qualityLabel,
              resolution: resolution && /^\d{3,4}P$/i.test(resolution) ? resolution : undefined,
              label: `${qualityLabel} · ${format === 'flv' ? 'FLV' : 'HLS'}`,
            });
          }
        }
      }
    }
  }
  return variants.sort((a, b) =>
    (b.quality || 0) - (a.quality || 0) || formatOrder[a.format!] - formatOrder[b.format!]
  );
}
