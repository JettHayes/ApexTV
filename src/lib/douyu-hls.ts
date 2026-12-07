import { fetchPublicMedia, platformReferer } from './web-live-server';

/** 同签名 HLS 候选必须通过清单及首个媒体响应校验，失败不会影响 FLV。 */
export async function verifiedDouyuHls(flvUrl: string, signal?: AbortSignal): Promise<string | null> {
  let candidate: URL;
  try { candidate = new URL(flvUrl); } catch { return null; }
  if (!['http:', 'https:'].includes(candidate.protocol) || candidate.username || candidate.password) return null;
  if (!/\.flv$/i.test(candidate.pathname)) return null;
  candidate.pathname = candidate.pathname.replace(/\.flv$/i, '.m3u8');
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) return null;
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 4000);
  let target = candidate.href;
  try {
    for (let depth = 0; depth < 3; depth++) {
      const { response, dispose } = await fetchPublicMedia(target, {
        signal: controller.signal, headers: { Referer: platformReferer('douyu') },
      });
      try {
        if (!response.ok) return null;
        const type = response.headers.get('content-type') || '';
        const finalUrl = response.url || target;
        if (/\.m3u8$/i.test(new URL(finalUrl).pathname) || /mpegurl/i.test(type)) {
          const text = (await response.text()).trimStart();
          if (!text.startsWith('#EXTM3U')) return null;
          const items = text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
          // 滑动直播窗口的最旧分片可能已经过期；主清单选首路，媒体清单检查直播边缘。
          const media = items[text.includes('#EXT-X-STREAM-INF') ? 0 : Math.max(0, items.length - 2)];
          if (!media) return null;
          target = new URL(media, finalUrl).href;
        } else {
          if (depth === 0 || !/^(?:video\/|audio\/|application\/octet-stream|binary\/)/i.test(type) || !response.body) return null;
          const first = await response.body[Symbol.asyncIterator]().next();
          return !controller.signal.aborted && !first.done && first.value?.length > 0 ? candidate.href : null;
        }
      } finally { response.body?.destroy(); dispose(); }
    }
    return null;
  } catch { return null; }
  finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
    controller.abort();
  }
}
