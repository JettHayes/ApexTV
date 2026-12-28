/* eslint-disable @typescript-eslint/no-explicit-any */

import type { OpenListClient, OpenListFile } from '@/lib/openlist.client';
import { parseVideoFileName } from '@/lib/video-parser';

/**
 * OpenList 外挂字幕支持：
 * - 文本字幕（srt / vtt / sub / sbv / ttml / dfxp / lrc）由服务端代理自动转码 UTF-8 并转标准 WebVTT；
 * - 特效字幕（ass / ssa）默认走 jassub 引擎渲染，同时提供 convert=vtt 降级地址；
 * - 原盘位图字幕（sup / pgs）原样透传二进制流，走 libbitsub 引擎渲染。
 */
export const OPENLIST_SUBTITLE_EXTENSIONS = new Set([
  'srt',
  'ass',
  'ssa',
  'vtt',
  'sup',
  'pgs',
  'sub',
  'sbv',
  'ttml',
  'dfxp',
  'lrc',
]);

const ADVANCED_SUBTITLE_EXTS = new Set(['ass', 'ssa']);
const BITMAP_SUBTITLE_EXTS = new Set(['sup', 'pgs']);

/** 常见原盘/剧集存放外挂字幕的子目录名（不区分大小写，仅向下扫描 1 层） */
const SUBTITLE_SUBDIR_NAMES = new Set([
  'subs',
  'subtitles',
  'sub',
  'subtitle',
  '字幕',
]);

const MAX_SUBTITLE_SUBDIRS = 3;

export interface OpenListSubtitleItem {
  label: string;
  url: string;
  fallbackUrl?: string;
  fallbackFormat?: string;
  language?: string;
  format: string;
  sourceFormat: string;
  codec: string;
  isExternal: boolean;
  renderMode: 'native' | 'jassub' | 'bitsub';
}

export interface OpenListSubtitleEntry {
  /** 相对于当前影片文件夹的路径，如 "movie.chs.srt" 或 "Subs/movie.ass" */
  relativePath: string;
  /** 纯文件名（不含子目录） */
  name: string;
  /** 归一化后的小写扩展名（不含点号） */
  ext: string;
}

export interface OpenListEpisodeLike {
  fileName: string;
  episode?: number;
  season?: number;
}

/** 提取受支持的字幕扩展名（小写、无点号），不支持则返回 null */
export function getOpenListSubtitleExtension(fileName: string): string | null {
  const match = fileName.trim().toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = match?.[1] || '';
  return OPENLIST_SUBTITLE_EXTENSIONS.has(ext) ? ext : null;
}

export function isOpenListSubtitleFile(fileName: string): boolean {
  if (!fileName || fileName.startsWith('.')) return false;
  return getOpenListSubtitleExtension(fileName) !== null;
}

/**
 * 校验并规范化字幕相对路径，防止路径穿越攻击。
 * 允许同目录文件名或单层/多层子目录相对路径（如 "Subs/foo.srt"），禁止 ".."、前导 "/"、"\\" 及非法扩展名。
 */
export function sanitizeOpenListSubtitleRelativePath(
  rawPath: string
): string | null {
  const trimmed = (rawPath || '').trim();
  if (!trimmed || trimmed.includes('\\') || /[\u0000-\u001f\u007f]/.test(trimmed)) {
    return null;
  }
  if (trimmed.startsWith('/') || trimmed.endsWith('/')) {
    return null;
  }

  const segments = trimmed.split('/');
  for (const seg of segments) {
    if (!seg || seg === '.' || seg === '..') {
      return null;
    }
  }

  const fileName = segments[segments.length - 1];
  if (!isOpenListSubtitleFile(fileName)) {
    return null;
  }

  return segments.join('/');
}

/**
 * 从当前目录条目与常见字幕子目录（Subs / Subtitles / 字幕等）收集外挂字幕文件。
 * 子目录扫描失败时静默忽略，不影响主视频列表加载。
 */
export async function collectOpenListSubtitleFiles(
  client: OpenListClient,
  folderPath: string,
  rootEntries: OpenListFile[]
): Promise<OpenListSubtitleEntry[]> {
  const results: OpenListSubtitleEntry[] = [];
  const seen = new Set<string>();

  const pushEntry = (relativePath: string, name: string) => {
    const ext = getOpenListSubtitleExtension(name);
    if (!ext || name.startsWith('.')) return;
    if (seen.has(relativePath)) return;
    seen.add(relativePath);
    results.push({ relativePath, name, ext });
  };

  for (const item of rootEntries) {
    if (!item || item.is_dir || !item.name) continue;
    pushEntry(item.name, item.name);
  }

  // 查找常见字幕子目录（最多查 MAX_SUBTITLE_SUBDIRS 个）
  const subdirs = rootEntries
    .filter(
      (item) =>
        item &&
        item.is_dir &&
        item.name &&
        !item.name.startsWith('.') &&
        SUBTITLE_SUBDIR_NAMES.has(item.name.trim().toLowerCase())
    )
    .slice(0, MAX_SUBTITLE_SUBDIRS);

  if (subdirs.length > 0) {
    const baseFolder = folderPath.endsWith('/')
      ? folderPath.slice(0, -1)
      : folderPath;
    await Promise.all(
      subdirs.map(async (dir) => {
        try {
          const subPath = `${baseFolder}/${dir.name}`;
          const listRes = await client.listDirectory(subPath, 1, 100);
          if (listRes.code !== 200 || !Array.isArray(listRes.data?.content)) {
            return;
          }
          for (const subItem of listRes.data.content) {
            if (!subItem || subItem.is_dir || !subItem.name) continue;
            pushEntry(`${dir.name}/${subItem.name}`, subItem.name);
          }
        } catch {
          // 子目录读取失败时静默降级
        }
      })
    );
  }

  return results;
}

function stripExtension(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '');
}

/** 规范化比对用文件名（统一小写并合并分隔符差异） */
function normalizeMatchStem(name: string): string {
  return name
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s._-]+/g, ' ')
    .trim();
}

/** 从字幕文件名末尾剥离常见语言/标记后缀，以便与视频名精确比对 */
const TRAILING_SUBTITLE_TAG_REGEX =
  /(?:[.\s_-]+(?:zh|zho|chi|chs|cht|sc|tc|cn|zh-cn|zh-tw|zh-hk|zh-hans|zh-hant|hans|hant|gb|big5|en|eng|jp|jpn|ja|kor|ko|forced|default|sdh|cc|hi|ass|srt|简|繁|中|英|中英|简英|繁英|简中|繁中|双语|雙語|简体|繁體|简体中文|繁体中文|特效))+$/i;

function stripTrailingSubtitleTags(stem: string): string {
  return stem.replace(TRAILING_SUBTITLE_TAG_REGEX, '').trim();
}

interface SubtitleLanguageMeta {
  code: string;
  tagLabel: string;
  priority: number;
}

/** 识别字幕文件名中的语言/双语/简体/繁体标记并计算排序优先级（越小越靠前） */
function detectSubtitleLanguage(name: string): SubtitleLanguageMeta {
  const lower = stripExtension(name).normalize('NFKC').toLowerCase();

  // 双语（简英 / 繁英 / 中英）
  if (
    /(?:简英|简繁英|中英|双语|chs[._\s&-]*eng|eng[._\s&-]*chs|sc[._\s&-]*eng|zh[._\s&-]*en|chs&eng|zh&en)/i.test(
      lower
    )
  ) {
    return { code: 'zh', tagLabel: '简英双语', priority: 10 };
  }
  if (
    /(?:繁英|雙語|cht[._\s&-]*eng|eng[._\s&-]*cht|tc[._\s&-]*eng|cht&eng)/i.test(
      lower
    )
  ) {
    return { code: 'zh-Hant', tagLabel: '繁英双语', priority: 15 };
  }

  // 简体中文
  if (
    /(?:^|[.\s_(\[-])(?:chs|sc|zh-cn|zh_cn|zh-hans|hans|gb|cn)(?:$|[.\s_)\]-])|(?:简中|简体|简字|中字|简繁)/i.test(
      lower
    )
  ) {
    return { code: 'zh-Hans', tagLabel: '简体中文', priority: 20 };
  }

  // 繁体中文
  if (
    /(?:^|[.\s_(\[-])(?:cht|tc|zh-tw|zh_tw|zh-hk|zh_hk|zh-hant|hant|big5)(?:$|[.\s_)\]-])|(?:繁中|繁体|繁體|繁字)/i.test(
      lower
    )
  ) {
    return { code: 'zh-Hant', tagLabel: '繁体中文', priority: 25 };
  }

  // 通用中文
  if (/(?:^|[.\s_(\[-])(?:zh|zho|chi)(?:$|[.\s_)\]-])|(?:中文|国语|國語|中文字幕)/i.test(lower)) {
    return { code: 'zh', tagLabel: '中文', priority: 30 };
  }

  // 英文
  if (/(?:^|[.\s_(\[-])(?:en|eng|english)(?:$|[.\s_)\]-])|(?:英文|英语)/i.test(lower)) {
    return { code: 'en', tagLabel: '英文', priority: 50 };
  }

  // 日文
  if (/(?:^|[.\s_(\[-])(?:ja|jp|jpn|japanese)(?:$|[.\s_)\]-])|(?:日文|日语)/i.test(lower)) {
    return { code: 'ja', tagLabel: '日文', priority: 55 };
  }

  return { code: 'unknown', tagLabel: '', priority: 40 };
}

function getFormatPriority(ext: string): number {
  if (ext === 'ass' || ext === 'ssa') return 1;
  if (ext === 'srt' || ext === 'vtt') return 2;
  if (BITMAP_SUBTITLE_EXTS.has(ext)) return 9;
  return 5;
}

/** 构造 OpenList 字幕服务端代理 URL */
export function buildOpenListSubtitleUrl(opts: {
  folder: string;
  fileName: string;
  convertToVtt?: boolean;
}): string {
  const params = new URLSearchParams({
    folder: opts.folder,
    fileName: opts.fileName,
  });
  if (opts.convertToVtt) {
    params.set('convert', 'vtt');
  }
  return `/api/openlist/subtitle?${params.toString()}`;
}

function buildSubtitleItem(
  folderName: string,
  entry: OpenListSubtitleEntry,
  matchedVideoStem?: string
): { item: OpenListSubtitleItem; sortWeight: number } {
  const langMeta = detectSubtitleLanguage(entry.name);
  const isAdvanced = ADVANCED_SUBTITLE_EXTS.has(entry.ext);
  const isBitmap = BITMAP_SUBTITLE_EXTS.has(entry.ext);

  const renderMode: OpenListSubtitleItem['renderMode'] = isBitmap
    ? 'bitsub'
    : isAdvanced
      ? 'jassub'
      : 'native';

  const targetFormat = isBitmap ? 'pgs' : isAdvanced ? entry.ext : 'vtt';

  // 生成易读标签：若字幕文件名就是「视频名 + 后缀」，只展示差异后缀与语言，避免超长原盘文件名占满菜单
  const stem = stripExtension(entry.name);
  let suffixHint = '';
  if (
    matchedVideoStem &&
    stem.toLowerCase().startsWith(matchedVideoStem.toLowerCase()) &&
    stem.length > matchedVideoStem.length
  ) {
    suffixHint = stem
      .slice(matchedVideoStem.length)
      .replace(/^[.\s_-]+/, '')
      .trim();
  }

  const extLabel = entry.ext.toUpperCase();
  let label: string;
  if (langMeta.tagLabel) {
    label = suffixHint && suffixHint.length <= 24 && !suffixHint.toLowerCase().includes(langMeta.tagLabel.toLowerCase())
      ? `${langMeta.tagLabel} · ${suffixHint} (${extLabel})`
      : `${langMeta.tagLabel} (${extLabel})`;
  } else if (suffixHint) {
    label = `${suffixHint} (${extLabel})`;
  } else {
    const shortStem = stem.length > 36 ? `${stem.slice(0, 33)}...` : stem;
    label = `${shortStem} (${extLabel})`;
  }

  const primaryUrl = buildOpenListSubtitleUrl({
    folder: folderName,
    fileName: entry.relativePath,
    convertToVtt: !isAdvanced && !isBitmap,
  });

  const item: OpenListSubtitleItem = {
    label,
    url: primaryUrl,
    ...(isAdvanced
      ? {
          fallbackUrl: buildOpenListSubtitleUrl({
            folder: folderName,
            fileName: entry.relativePath,
            convertToVtt: true,
          }),
          fallbackFormat: 'vtt',
        }
      : {}),
    language: langMeta.code,
    format: targetFormat,
    sourceFormat: entry.ext,
    codec: entry.ext,
    isExternal: true,
    renderMode,
  };

  // 文本字幕优先于位图字幕；同类别下中文/双语优先
  const sortWeight =
    (isBitmap ? 1000 : 0) +
    langMeta.priority * 10 +
    getFormatPriority(entry.ext);

  return { item, sortWeight };
}

/** 去重并确保同名标签带区分序号，避免设置菜单里出现完全相同的选项文案 */
function finalizeSubtitleItems(
  weighted: Array<{ item: OpenListSubtitleItem; sortWeight: number }>
): OpenListSubtitleItem[] {
  weighted.sort((a, b) => {
    if (a.sortWeight !== b.sortWeight) return a.sortWeight - b.sortWeight;
    return a.item.label.localeCompare(b.item.label);
  });

  const labelCounts = new Map<string, number>();
  for (const { item } of weighted) {
    labelCounts.set(item.label, (labelCounts.get(item.label) || 0) + 1);
  }

  const labelSeen = new Map<string, number>();
  return weighted.map(({ item }) => {
    if ((labelCounts.get(item.label) || 0) <= 1) {
      return item;
    }
    const idx = (labelSeen.get(item.label) || 0) + 1;
    labelSeen.set(item.label, idx);
    return {
      ...item,
      label: `${item.label} #${idx}`,
    };
  });
}

/**
 * 将收集到的外挂字幕按集数归属匹配，返回与 episodes 一一对应的二维字幕数组。
 * - 单视频目录（常见原盘电影文件夹）：全部外挂字幕归属到第 0 集；
 * - 多视频目录（剧集/合集）：优先按文件名前缀匹配，其次按解析出的季/集号匹配。
 */
export function matchOpenListSubtitlesForEpisodes(
  folderName: string,
  episodes: OpenListEpisodeLike[],
  subtitleFiles: OpenListSubtitleEntry[]
): OpenListSubtitleItem[][] {
  if (episodes.length === 0) return [];
  if (subtitleFiles.length === 0) {
    return episodes.map(() => []);
  }

  // 单视频目录：同目录（及 Subs 子目录）所有外挂字幕全部挂载到该影片
  if (episodes.length === 1) {
    const videoStem = stripExtension(episodes[0].fileName);
    const weighted = subtitleFiles.map((entry) =>
      buildSubtitleItem(folderName, entry, videoStem)
    );
    return [finalizeSubtitleItems(weighted)];
  }

  // 多视频目录：预计算每集的 stem 与季/集号
  const episodeMeta = episodes.map((ep, index) => {
    const rawStem = stripExtension(ep.fileName);
    const parsed = parseVideoFileName(ep.fileName);
    return {
      index,
      rawStem,
      normStem: normalizeMatchStem(rawStem),
      season: ep.season ?? parsed.season,
      episode: ep.episode ?? parsed.episode,
    };
  });

  const buckets: Array<
    Array<{ item: OpenListSubtitleItem; sortWeight: number }>
  > = episodes.map(() => []);

  for (const sub of subtitleFiles) {
    const subStem = stripExtension(sub.name);
    const normSubStem = normalizeMatchStem(subStem);
    const strippedSubStem = normalizeMatchStem(
      stripTrailingSubtitleTags(subStem)
    );

    // 1. 文件名前缀 / 去标签 stem 精确匹配
    let matchedIndex = -1;
    let bestStemLen = -1;

    for (const ep of episodeMeta) {
      if (!ep.normStem) continue;
      const exactMatch =
        strippedSubStem === ep.normStem ||
        normSubStem === ep.normStem ||
        normSubStem.startsWith(`${ep.normStem} `) ||
        subStem.toLowerCase().startsWith(`${ep.rawStem.toLowerCase()}.`) ||
        subStem.toLowerCase().startsWith(`${ep.rawStem.toLowerCase()}_`) ||
        subStem.toLowerCase().startsWith(`${ep.rawStem.toLowerCase()}-`) ||
        subStem.toLowerCase().startsWith(`${ep.rawStem.toLowerCase()} `);

      if (exactMatch && ep.normStem.length > bestStemLen) {
        matchedIndex = ep.index;
        bestStemLen = ep.normStem.length;
      }
    }

    // 2. 季/集号匹配（如 S01E02.chs.ass -> 对应第 2 集）
    if (matchedIndex === -1) {
      const parsedSub = parseVideoFileName(sub.name);
      if (typeof parsedSub.episode === 'number' && parsedSub.episode > 0) {
        const candidates = episodeMeta.filter((ep) => {
          if (ep.episode !== parsedSub.episode) return false;
          if (
            typeof parsedSub.season === 'number' &&
            typeof ep.season === 'number' &&
            parsedSub.season !== ep.season
          ) {
            return false;
          }
          return true;
        });
        if (candidates.length === 1) {
          matchedIndex = candidates[0].index;
        }
      }
    }

    if (matchedIndex >= 0) {
      buckets[matchedIndex].push(
        buildSubtitleItem(folderName, sub, episodeMeta[matchedIndex].rawStem)
      );
    }
  }

  return buckets.map((bucket) => finalizeSubtitleItems(bucket));
}

/**
 * 智能解码字幕二进制内容为 UTF-8 字符串：
 * 1) 识别 UTF-8 / UTF-16LE / UTF-16BE BOM；
 * 2) 无 BOM 时优先严格按 UTF-8 解码；
 * 3) 非合法 UTF-8 时自动回退 GB18030（覆盖常见 GBK / GB2312 中文原盘字幕）。
 */
export function decodeSubtitleBytes(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return '';

  // UTF-8 BOM
  if (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  ) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }

  // UTF-16 LE BOM
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  }

  // UTF-16 BE BOM
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  }

  // 严格 UTF-8 尝试
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // 非 UTF-8，回退 GB18030（兼容 GBK / GB2312）
    try {
      return new TextDecoder('gb18030').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

const FORBIDDEN_UPSTREAM_HEADERS = new Set([
  'host',
  'content-length',
  'connection',
  'transfer-encoding',
  'accept-encoding',
]);

/** 将 OpenList /api/fs/get 返回的 header 字段规整为可用于 fetch 的平面请求头 */
export function normalizeOpenListHeaders(
  rawHeader?: Record<string, string | string[]>
): Record<string, string> {
  const result: Record<string, string> = {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  };

  if (!rawHeader || typeof rawHeader !== 'object') {
    return result;
  }

  for (const [key, value] of Object.entries(rawHeader)) {
    const lowerKey = key.trim().toLowerCase();
    if (!lowerKey || FORBIDDEN_UPSTREAM_HEADERS.has(lowerKey)) continue;
    const normalizedVal = Array.isArray(value) ? value.join(', ') : String(value || '');
    if (normalizedVal.trim()) {
      result[key] = normalizedVal.trim();
    }
  }

  return result;
}
