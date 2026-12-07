import crypto from 'crypto';

import type { WebLivePlayback, WebLiveVariant } from '@/lib/web-live';
import { bilibiliQualityRequests, collectBilibiliVariants } from '@/lib/bilibili-live';
import { collectDouyinVariants } from '@/lib/douyin-live';
import { verifiedDouyuHls } from '@/lib/douyu-hls';
import { WebLiveResolveError } from '@/lib/web-live-errors';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const md5 = (value: string) =>
  crypto.createHash('md5').update(value).digest('hex');

async function request(
  url: string,
  signal?: AbortSignal,
  init: RequestInit = {}
) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 12000);
  timer.unref?.();
  try {
    const response = await fetch(url, {
      ...init,
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      if ([403, 412, 429].includes(response.status))
        throw new WebLiveResolveError(
          'PLATFORM_RESTRICTED',
          '平台限制了当前访客访问，请稍后手动重试',
          false
        );
      throw new WebLiveResolveError(
        'NETWORK_ERROR',
        '平台连接暂时失败，请稍后重试'
      );
    }
    return { headers: response.headers, text: await response.text() };
  } catch (error) {
    if (error instanceof WebLiveResolveError || signal?.aborted) throw error;
    throw new WebLiveResolveError(
      'NETWORK_ERROR',
      '平台连接暂时失败，请稍后重试'
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

async function json(
  url: string,
  signal?: AbortSignal,
  init: RequestInit = {}
): Promise<any> {
  const text = (await request(url, signal, init)).text;
  try {
    return JSON.parse(text);
  } catch {
    if (/<html|captcha|verify|验证/i.test(text))
      throw new WebLiveResolveError(
        'PLATFORM_RESTRICTED',
        '平台返回了验证页面，请稍后手动重试',
        false
      );
    throw new WebLiveResolveError('UNAVAILABLE', '平台暂未返回有效数据');
  }
}

function result(
  variants: WebLiveVariant[],
  info: Partial<WebLivePlayback>
): WebLivePlayback {
  if (!variants.length)
    throw new WebLiveResolveError('UNAVAILABLE', '平台暂未返回可用播放地址');
  return {
    ...info,
    kind: 'stream',
    url: variants[0].url,
    type: variants[0].type,
    variants,
  };
}

function roomState(
  info: Partial<WebLivePlayback>,
  liveStatus: 'live' | 'offline' | 'unknown'
): WebLivePlayback {
  return { ...info, kind: 'stream', url: '', liveStatus };
}

function assignedObject(html: string, name: string): any {
  const match = new RegExp(name + '\\s*=\\s*').exec(html);
  if (!match) return null;
  const start = match.index + match[0].length;
  if (html[start] !== '{') return null;
  const value = balancedObject(html, start);
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function headers(referer: string) {
  return { 'User-Agent': UA, Referer: referer };
}
function image(value: any): string | undefined {
  if (typeof value === 'string') return value || undefined;
  if (!value || typeof value !== 'object') return undefined;
  for (const candidate of [
    value.url_list?.[0],
    value.urlList?.[0],
    value.big,
    value.middle,
    value.small,
    value.url,
  ]) {
    if (typeof candidate === 'string' && candidate) return candidate;
  }
  return undefined;
}

function balancedObject(source: string, start: number): string | undefined {
  let depth = 0,
    inString = false,
    escaped = false;
  for (let i = start; i < source.length; i++) {
    const c = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  return undefined;
}

function huyaAntiCode(raw: string, name: string, rate: number): string {
  const input = new URLSearchParams(raw.replace(/&amp;/g, '&'));
  const fm = input.get('fm');
  if (!fm) {
    input.set('ratio', String(rate));
    return input.toString();
  }
  const uid = 12340000 + crypto.randomInt(10000);
  const converted = ((uid << 8) | (uid >>> 24)) >>> 0;
  const time = Date.now(),
    seq = uid + time;
  const ctype = input.get('ctype') || 'huya_live';
  const wsTime =
    input.get('wsTime') || Math.floor(time / 1000 + 3600).toString(16);
  const prefix = Buffer.from(fm, 'base64').toString('utf8').split('_')[0];
  return new URLSearchParams({
    wsSecret: md5(
      `${prefix}_${converted}_${name}_${md5(`${seq}|${ctype}|100`)}_${wsTime}`
    ),
    wsTime,
    ctype,
    fs: input.get('fs') || '',
    seqid: String(seq),
    u: String(converted),
    sdk_sid: String(time),
    ratio: String(rate),
    t: '100',
    ver: '1',
    sv: '2401090219',
    codec: '264',
  }).toString();
}

async function huya(
  roomId: string,
  signal?: AbortSignal,
  statusOnly = false
): Promise<WebLivePlayback> {
  const page = (
    await request(
      `https://www.huya.com/${encodeURIComponent(roomId)}`,
      signal,
      { headers: headers('https://www.huya.com/') }
    )
  ).text;
  const room = assignedObject(page, 'TT_ROOM_DATA');
  const profile = assignedObject(page, 'TT_PROFILE_INFO') || {};
  const infoOnly = {
    roomId,
    name: profile.nick,
    title: room?.introduction,
    avatar: image(profile.avatar180) || image(profile.avatar),
    cover: image(room?.screenshot),
    category: room?.gameFullName,
    anchorId: profile.uid != null ? String(profile.uid) : undefined,
  };
  if (
    Number(room?.isPayRoom) > 0 ||
    room?.isSecret === true ||
    Number(room?.isSecret) > 0
  )
    throw new WebLiveResolveError(
      'PLATFORM_RESTRICTED',
      '该虎牙直播间限制了访客访问',
      false
    );
  const isOffline =
    room?.isReplay === true || room?.isOff === true || room?.state === 'OFF';
  if (isOffline) return roomState(infoOnly, 'offline');
  const status =
    room?.isOn === true || room?.state === 'ON' ? 'live' : 'unknown';
  if (statusOnly) return roomState(infoOnly, status);
  const marker = /["']?stream["']?\s*:\s*/g;
  let data: any;
  let match: RegExpExecArray | null;
  while ((match = marker.exec(page))) {
    const offset = marker.lastIndex;
    try {
      if (page[offset] === '"') {
        const encoded = page.slice(offset + 1).match(/^([^"\\]+)"/);
        if (encoded)
          data = JSON.parse(Buffer.from(encoded[1], 'base64').toString('utf8'));
      } else if (page[offset] === '{') {
        const object = balancedObject(page, offset);
        if (object) data = JSON.parse(object);
      }
    } catch {
      /* Try the next stream field. */
    }
    if (data?.data?.[0]?.gameStreamInfoList) break;
  }
  const entry = data?.data?.[0],
    info = entry?.gameLiveInfo || {};
  const streams = Array.isArray(entry?.gameStreamInfoList)
    ? entry.gameStreamInfoList.slice(0, 3)
    : [];
  const rates: any[] =
    Array.isArray(data?.vMultiStreamInfo) && data.vMultiStreamInfo.length
      ? data.vMultiStreamInfo.slice()
      : [{ iBitRate: 0, sDisplayName: '原画' }];
  const recommendedRate = Number(data?.iWebDefaultBitRate);
  rates.sort((a, b) => {
    if (Number.isFinite(recommendedRate) && recommendedRate >= 0) {
      const preferredA = Number(a.iBitRate) === recommendedRate;
      const preferredB = Number(b.iBitRate) === recommendedRate;
      if (preferredA !== preferredB) return preferredA ? -1 : 1;
    }
    return (Number(b.iBitRate) || 1000000) - (Number(a.iBitRate) || 1000000);
  });
  const variants: WebLiveVariant[] = [];
  const seenVariants = new Set<string>();
  for (const rate of rates.slice(0, 5))
    for (const type of ['flv', 'hls'] as const)
      for (const stream of streams) {
        const base = type === 'hls' ? stream.sHlsUrl : stream.sFlvUrl;
        const suffix =
          type === 'hls' ? stream.sHlsUrlSuffix : stream.sFlvUrlSuffix;
        const anti = type === 'hls' ? stream.sHlsAntiCode : stream.sFlvAntiCode;
        if (!base || !suffix || !anti || !stream.sStreamName) continue;
        const cdn = String(stream.sCdnType || new URL(base).hostname);
        const quality = Number(rate.iBitRate) || 0;
        const url = `${base}/${stream.sStreamName}.${suffix}?${huyaAntiCode(
          anti,
          stream.sStreamName,
          quality
        )}`;
        if (!/^https?:\/\//i.test(url)) continue;
        const id = `${type}-${cdn}-${quality}`;
        if (seenVariants.has(id)) continue;
        seenVariants.add(id);
        variants.push({
          id,
          label: `${
            rate.sDisplayName || (quality ? `${quality}K` : '原画')
          } · ${cdn} · ${type.toUpperCase()}`,
          url,
          type,
          format: type,
          qualityLabel: rate.sDisplayName || (quality ? `${quality}K` : '原画'),
          quality,
          cdn,
        });
      }
  const anchorId = info.uid ?? info.lUid;
  return result(variants, {
    name: info.nick,
    title: info.introduction || info.roomName,
    avatar: image(info.avatar180) || image(info.avatar),
    cover: image(info.screenshot),
    category: info.gameFullName,
    roomId,
    anchorId: anchorId != null ? String(anchorId) : infoOnly.anchorId,
    liveStatus: status,
    qualityNote: '按平台公开返回的档位列出；个别线路可能暂不可用，可切换线路或降低清晰度，无需刷新页面。',
  });
}

async function bilibili(
  roomId: string,
  signal?: AbortSignal,
  statusOnly = false
): Promise<WebLivePlayback> {
  const h = { headers: headers('https://live.bilibili.com/') };
  const init = await json(
    `https://api.live.bilibili.com/room/v1/Room/room_init?id=${encodeURIComponent(
      roomId
    )}`,
    signal,
    h
  );
  if ([-412, -403, -352].includes(Number(init.code)))
    throw new WebLiveResolveError(
      'PLATFORM_RESTRICTED',
      'B 站限制了当前访客访问，请稍后手动重试',
      false
    );
  if (init.code !== 0 || !init.data)
    throw new WebLiveResolveError('UNAVAILABLE', '暂时无法读取 B 站房间信息');
  const room = init.data,
    rid = String(room.room_id),
    uid = String(room.uid);
  if (room.live_status == null || ![0, 1, 2].includes(Number(room.live_status)))
    throw new WebLiveResolveError('UNAVAILABLE', 'B 站未返回有效的开播状态');
  const state = roomState(
    { roomId: rid, anchorId: uid },
    Number(room.live_status) === 1 ? 'live' : 'offline'
  );
  if (state.liveStatus === 'offline' || statusOnly) return state;
  const [play, owner, detail] = await Promise.all([
    json(
      `https://api.live.bilibili.com/xlive/web-room/v2/index/getRoomPlayInfo?room_id=${encodeURIComponent(
        rid
      )}&protocol=0,1&format=0,1,2&codec=0&qn=10000&platform=web&ptype=8`,
      signal,
      h
    ),
    json(
      `https://api.live.bilibili.com/live_user/v1/Master/info?uid=${encodeURIComponent(
        uid
      )}`,
      signal,
      h
    ).catch(() => null),
    json(
      `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${encodeURIComponent(
        rid
      )}`,
      signal,
      h
    ).catch(() => null),
  ]);
  if ([-412, -403, -352].includes(Number(play.code)))
    throw new WebLiveResolveError('PLATFORM_RESTRICTED', 'B 站限制了当前访客访问，请稍后手动重试', false);
  if (play.code !== 0) throw new WebLiveResolveError('UNAVAILABLE', 'B 站未返回有效的播放信息');
  const data = play.data?.playurl_info?.playurl;
  const requested = bilibiliQualityRequests(data);
  const lower = await Promise.all(
    requested.map(async (qn) => {
      try {
        const value = await json(
          `https://api.live.bilibili.com/xlive/web-room/v2/index/getRoomPlayInfo?room_id=${encodeURIComponent(
            rid
          )}&protocol=0,1&format=0,1,2&codec=0&qn=${qn}&platform=web&ptype=8`,
          signal,
          h
        );
        return value.code === 0
          ? { qn, data: value.data?.playurl_info?.playurl }
          : null;
      } catch {
        return null;
      }
    })
  );
  const variants = collectBilibiliVariants([data, ...lower.map(item => item?.data)].filter(Boolean));
  if (!variants.length) throw new WebLiveResolveError('UNAVAILABLE', 'B 站当前未返回兼容播放地址，请稍后重试。', false);
  return result(variants, {
    name: owner?.code === 0 ? owner.data?.info?.uname : undefined,
    avatar: owner?.code === 0 ? owner.data?.info?.face : undefined,
    title: detail?.code === 0 ? detail.data?.title : undefined,
    cover:
      detail?.code === 0
        ? detail.data?.user_cover || detail.data?.keyframe
        : undefined,
    category: detail?.code === 0 ? detail.data?.area_name : undefined,
    roomId: rid,
    anchorId: uid,
    liveStatus: 'live',
    qualityNote: '仅显示 B 站实际返回的访客画质；未返回的清晰度不会加入列表。',
  });
}

async function douyin(
  roomId: string,
  signal?: AbortSignal,
  statusOnly = false
): Promise<WebLivePlayback> {
  const h = headers('https://live.douyin.com/');
  const page = await request('https://live.douyin.com/', signal, {
    headers: h,
  });
  const setCookie = page.headers.get('set-cookie') || '';
  let visitor = setCookie.match(/(?:^|,\s*)ttwid=([^;,]+)/)?.[1];
  if (!visitor) {
    const registration = await request(
      'https://ttwid.bytedance.com/ttwid/union/register/',
      signal,
      {
        method: 'POST',
        headers: { ...h, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          region: 'cn',
          aid: 6383,
          need_t: 1,
          service: 'www.douyin.com',
          domain: '.douyin.com',
        }),
      }
    );
    visitor = (registration.headers.get('set-cookie') || '').match(
      /(?:^|,\s*)ttwid=([^;,]+)/
    )?.[1];
  }
  if (!visitor)
    throw new WebLiveResolveError(
      'PLATFORM_RESTRICTED',
      '抖音未提供访客会话，可能需要平台验证',
      false
    );
  const params = new URLSearchParams({
    aid: '6383',
    app_name: 'douyin_web',
    live_id: '1',
    device_platform: 'web',
    language: 'zh-CN',
    browser_language: 'zh-CN',
    browser_platform: 'Win32',
    browser_name: 'Chrome',
    browser_version: '120.0.0.0',
    web_rid: roomId,
  });
  const data = await json(
    `https://live.douyin.com/webcast/room/web/enter/?${params}`,
    signal,
    { headers: { ...h, ...(visitor ? { Cookie: `ttwid=${visitor}` } : {}) } }
  );
  if (data.status_code != null && data.status_code !== 0)
    throw new WebLiveResolveError(
      'PLATFORM_RESTRICTED',
      '抖音访客请求被平台拒绝，请稍后手动重试',
      false
    );
  const room = data.data?.data?.[0],
    user = data.data?.user || room?.owner || {};
  if (!room)
    throw new WebLiveResolveError(
      'PLATFORM_RESTRICTED',
      '抖音未返回直播间信息，可能需要平台验证',
      false
    );
  if (room.status == null)
    throw new WebLiveResolveError('UNAVAILABLE', '抖音未返回有效的开播状态');
  const state = roomState(
    {
      roomId,
      name: user.nickname,
      title: room.title,
      avatar: image(user.avatar_thumb),
      cover: image(room.cover),
      anchorId:
        String(user.id_str || user.id || room.owner_user_id_str || '') ||
        undefined,
    },
    Number(room.status) === 2 ? 'live' : 'offline'
  );
  if (state.liveStatus === 'offline' || statusOnly) return state;
  const variants = collectDouyinVariants(room.stream_url);
  return result(variants, {
    name: user.nickname,
    title: room.title,
    avatar: image(user.avatar_thumb) || image(user.avatar_medium),
    cover: image(room.cover) || image(room.dynamic_cover),
    roomId,
    anchorId:
      String(user.id_str || user.id || room.owner_user_id_str || '') ||
      undefined,
    liveStatus: 'live',
    qualityNote: '画质以平台返回的访客权限为准',
  });
}

async function douyu(
  roomId: string,
  signal?: AbortSignal,
  statusOnly = false
): Promise<WebLivePlayback> {
  const h = headers('https://www.douyu.com/');
  let lookupId = roomId;
  let metadataText = (
    await request(
      `https://www.douyu.com/betard/${encodeURIComponent(lookupId)}`,
      signal,
      { headers: h }
    )
  ).text;
  let metadata: any;
  try {
    metadata = JSON.parse(metadataText);
  } catch {
    /* The vanity-room endpoint may return HTML. */
  }
  if (!metadata?.room) {
    // Short vanity room numbers are not accepted by betard or the playback API.
    const page = (
      await request(
        `https://www.douyu.com/${encodeURIComponent(roomId)}`,
        signal,
        { headers: h }
      )
    ).text;
    const canonical = page.match(/\broomID\s*:\s*(\d+)/i)?.[1];
    if (!canonical || canonical === lookupId)
      throw new Error('斗鱼未返回房间信息，请确认房间可访问');
    lookupId = canonical;
    metadataText = (
      await request(
        `https://www.douyu.com/betard/${encodeURIComponent(lookupId)}`,
        signal,
        { headers: h }
      )
    ).text;
  }
  try {
    metadata = JSON.parse(metadataText);
  } catch {
    throw new Error('斗鱼未返回有效的房间信息');
  }
  if (metadata.error != null && metadata.error !== 0)
    throw new Error('斗鱼房间信息获取失败');
  const room = metadata.room;
  if (!room) throw new Error('获取斗鱼房间信息失败');
  if (room.show_status == null)
    throw new WebLiveResolveError('UNAVAILABLE', '斗鱼未返回有效的开播状态');
  const rid = String(room.room_id || roomId);
  const state = roomState(
    {
      roomId: rid,
      name: room.nickname,
      title: room.room_name,
      avatar: image(room.avatar),
      cover: image(room.room_src),
      category: room.cate_name,
      anchorId: room.owner_uid != null ? String(room.owner_uid) : undefined,
    },
    Number(room.show_status) === 1 ? 'live' : 'offline'
  );
  if (state.liveStatus === 'offline' || statusOnly) return state;
  const did = crypto.randomBytes(16).toString('hex');
  async function play(rate: number, cdn = ''): Promise<any> {
    const response = await request(
      `https://www.douyu.com/wgapi/livenc/liveweb/websec/getEncryption?did=${did}`,
      signal,
      { headers: h }
    );
    const date = Date.parse(response.headers.get('date') || '');
    const ts = Math.floor((Number.isFinite(date) ? date : Date.now()) / 1000);
    const enc = JSON.parse(response.text);
    if (enc.error !== 0 || !enc.data) throw new Error('斗鱼签名参数获取失败');
    const { key, rand_str, enc_time, enc_data, is_special } = enc.data;
    if (
      typeof key !== 'string' ||
      typeof rand_str !== 'string' ||
      typeof enc_data !== 'string' ||
      !Number.isInteger(enc_time) ||
      enc_time < 0 ||
      enc_time > 1000
    )
      throw new Error('斗鱼签名参数无效');
    let value = rand_str;
    for (let i = 0; i < enc_time; i++) value = md5(value + key);
    const auth = md5(value + key + (is_special === 1 ? '' : `${rid}${ts}`));
    const body = new URLSearchParams({
      enc_data,
      tt: String(ts),
      did,
      auth,
      cdn,
      rate: String(rate),
      hevc: '0',
      fa: '0',
      ive: '0',
    });
    const responseData = await json(
      `https://www.douyu.com/lapi/live/getH5PlayV1/${encodeURIComponent(rid)}`,
      signal,
      {
        method: 'POST',
        headers: { ...h, 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      }
    );
    if (responseData.error !== 0 || !responseData.data)
      throw new Error('斗鱼未返回播放地址');
    return responseData.data;
  }
  const first = await play(0);
  const seenRates = new Set<number>();
  const rates = (Array.isArray(first.multirates) ? first.multirates : [])
    .filter((r: any) => {
      if (!Number.isInteger(r.rate) || seenRates.has(r.rate)) return false;
      seenRates.add(r.rate);
      return true;
    })
    .sort((a: any, b: any) =>
      a.rate === 0
        ? -1
        : b.rate === 0
        ? 1
        : (Number(b.bit) || 0) - (Number(a.bit) || 0)
    )
    .slice(0, 5);
  const actualRate = Number.isInteger(first.rate) ? first.rate : null;
  const defaultRate =
    actualRate === null
      ? { rate: 0, name: '平台默认（请求原画）', bit: 0 }
      : rates.find((r: any) => r.rate === actualRate) || {
          rate: actualRate,
          name: '平台默认',
          bit: 0,
        };
  const cdns: string[] = Array.from(new Set<string>(
    (Array.isArray(first.cdnsWithName) ? first.cdnsWithName : [])
      .filter((item: any) => typeof item.cdn === 'string' && /^[\w-]{1,80}$/.test(item.cdn) && !item.isH265)
      .map((item: any) => item.cdn)
  )).slice(0, 2);
  const selectedCdn = typeof first.rtmp_cdn === 'string' ? first.rtmp_cdn : typeof first.selected_cdn === 'string' ? first.selected_cdn : '';
  const tasks: { rate: any; cdn: string }[] = [];
  for (const cdn of cdns.length ? cdns : ['']) {
    for (const rate of rates.length ? rates : [defaultRate]) {
      if (rate.rate === defaultRate.rate && (cdn === selectedCdn || !cdn)) continue;
      tasks.push({ rate, cdn });
    }
  }
  const choices: { rate: any; data: any }[] = [{ rate: defaultRate, data: first }];
  // 有限并发，只请求平台明确列出的 CDN，不替换 URL 域名伪造线路。
  for (let offset = 0; offset < tasks.length; offset += 3) {
    const answers = await Promise.all(tasks.slice(offset, offset + 3).map(async task => ({
      rate: task.rate,
      data: await play(task.rate.rate, task.cdn).catch(() => null),
    })));
    choices.push(...answers);
    if (signal?.aborted) throw new Error('斗鱼播放信息请求已取消');
  }
  choices.sort((a, b) =>
    a.rate.rate === 0
      ? -1
      : b.rate.rate === 0
      ? 1
      : (Number(b.rate.bit) || 0) - (Number(a.rate.bit) || 0)
  );
  const variants: WebLiveVariant[] = [];
  const seen = new Set<string>();
  for (const choice of choices) {
    const live = typeof choice.data?.rtmp_live === 'string' ? choice.data.rtmp_live.trim() : '';
    if (!live) continue;
    let target: URL;
    try { target = new URL(/^https?:\/\//i.test(live) ? live : `${String(choice.data?.rtmp_url || '').replace(/\/+$/, '')}/${live.replace(/^\/+/, '')}`); }
    catch { continue; }
    if (!['http:', 'https:'].includes(target.protocol) || target.username || target.password) continue;
    const url = target.href;
    const type = /\.m3u8(?:\?|$)/i.test(url) ? 'hls' : /\.flv(?:\?|$)/i.test(url) ? 'flv' : undefined;
    if (!type) continue;
    const cdn = typeof choice.data.rtmp_cdn === 'string' && choice.data.rtmp_cdn
      ? choice.data.rtmp_cdn : new URL(url).hostname;
    const returnedRate = Number.isInteger(choice.data.rate) ? choice.data.rate : null;
    const rate = returnedRate === null ? { name: '平台默认', bit: 0, rate: 'default' }
      : rates.find((item: any) => item.rate === returnedRate) || { name: '平台默认', bit: 0, rate: returnedRate };
    const id = `douyu-${type}-${rate.rate}-${cdn}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const qualityLabel = rate.name || (rate.bit ? `${rate.bit}K` : '平台默认');
    variants.push({
      id,
      label: qualityLabel,
      qualityLabel,
      url,
      type,
      format: type,
      cdn,
      quality: Number(rate.bit) || 0,
    });
  }
  const hlsCandidates = variants.filter(variant => variant.type === 'flv').slice(0, 4);
  for (let offset = 0; offset < hlsCandidates.length; offset += 2) {
    const verified = await Promise.all(hlsCandidates.slice(offset, offset + 2).map(async variant => ({
      variant, url: await verifiedDouyuHls(variant.url, signal),
    })));
    for (const item of verified) {
      if (item.url) variants.push({ ...item.variant, id: `${item.variant.id}-hls`, url: item.url, type: 'hls', format: 'hls' });
    }
    if (signal?.aborted) throw new Error('斗鱼播放信息请求已取消');
  }
  return result(variants, {
    name: room.nickname,
    title: room.room_name,
    avatar: image(room.avatar),
    cover: image(room.room_src),
    category: room.cate_name,
    roomId: rid,
    anchorId: room.owner_uid != null ? String(room.owner_uid) : undefined,
    liveStatus: 'live',
    qualityNote: '按当前访客取得的实际画质展示；HLS 仅在清单及媒体响应通过校验后提供，未通过时保留 FLV。',
  });
}

export async function resolveWebLivePlatform(
  platform: string,
  roomId: string,
  signal?: AbortSignal,
  statusOnly = false
): Promise<WebLivePlayback> {
  if (!roomId || roomId.length > 128 || !/^[a-zA-Z0-9_-]+$/.test(roomId))
    throw new Error('直播间 ID 无效');
  switch (platform) {
    case 'huya':
      return huya(roomId, signal, statusOnly);
    case 'bilibili':
      return bilibili(roomId, signal, statusOnly);
    case 'douyin':
      return douyin(roomId, signal, statusOnly);
    case 'douyu':
      return douyu(roomId, signal, statusOnly);
    default:
      throw new Error('不支持的平台');
  }
}
