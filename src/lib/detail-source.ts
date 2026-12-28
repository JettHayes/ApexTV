export type MediaType = 'movie' | 'tv';

export interface DoubanDetailCandidate {
  id: string | number;
  title: string;
  year?: string;
  /** 豆瓣 /j/subject_suggest 返回的条目类型：影视（含电影和剧集）均为 'movie'，影人为 'celebrity' */
  type?: string;
  /** 豆瓣 /j/subject_suggest 返回的集数：电影为空字符串 ""，剧集/综艺/动漫为非空集数如 "24" */
  episode?: string;
}

const normalizeTitle = (value: string) =>
  value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·•:：,，.。!！?？\-—_()（）《》“”‘’'"]/g, '');

const TV_TYPE_RE =
  /(?:电视|连续剧|剧集|国产剧|大陆剧|内地剧|欧美剧|美剧|英剧|韩剧|日剧|港剧|台剧|泰剧|海外剧|短剧|网剧|综艺|动漫|番剧|动画片|纪录剧|(^|[\s/\\_-])(tv|series|drama|anime)([\s/\\_-]|$))/i;

const MOVIE_TYPE_RE =
  /(?:电影|院线|动作片|喜剧片|爱情片|科幻片|恐怖片|剧情片|战争片|悬疑片|惊悚片|犯罪片|奇幻片|动画电影|纪录电影|(^|[\s/\\_-])(movies?|films?)([\s/\\_-]|$))/i;

/**
 * 基于客观元数据推断媒体类型（电影 / 剧集），绝不按文件数量盲猜：
 * 1. 权威 mediaType（扫描/纠错保存的 'movie' | 'tv'）
 * 2. 明确的 typeName（如 '电影' / '电视剧' / 采集源分类名）
 * 3. 明确的季数 seasonNumber（存在有效季号必为剧集）
 * 4. 网盘路径目录词或后台 PathMeta 分类名（如 /电影/、/电视剧/）
 * 均无明确线索时返回 undefined，交由上层自由匹配，不强制默认 'tv'。
 */
export function inferMediaTypeFromMetadata(hints: {
  mediaType?: string | null;
  typeName?: string | null;
  folderPath?: string | null;
  category?: string | null;
  seasonNumber?: number | null;
}): MediaType | undefined {
  const rawMedia = (hints.mediaType || '').trim().toLowerCase();
  if (rawMedia === 'movie') return 'movie';
  if (rawMedia === 'tv') return 'tv';

  const typeName = (hints.typeName || '').trim();
  if (typeName) {
    if (typeName === '电影') return 'movie';
    if (typeName === '电视剧') return 'tv';
    if (TV_TYPE_RE.test(typeName)) return 'tv';
    if (MOVIE_TYPE_RE.test(typeName)) return 'movie';
  }

  if (
    typeof hints.seasonNumber === 'number' &&
    Number.isFinite(hints.seasonNumber) &&
    hints.seasonNumber > 0
  ) {
    return 'tv';
  }

  const category = (hints.category || '').trim();
  if (category) {
    if (TV_TYPE_RE.test(category)) return 'tv';
    if (MOVIE_TYPE_RE.test(category)) return 'movie';
  }

  const folderPath = (hints.folderPath || '').trim();
  if (folderPath) {
    // 仅检测父级目录路径（去掉末级影片文件夹名，避免片名本身含“电影”等词误判）
    const slashIdx = Math.max(folderPath.lastIndexOf('/'), folderPath.lastIndexOf('\\'));
    const dirPart = slashIdx > 0 ? folderPath.slice(0, slashIdx) : '';
    if (dirPart) {
      if (TV_TYPE_RE.test(dirPart)) return 'tv';
      if (MOVIE_TYPE_RE.test(dirPart)) return 'movie';
    }
  }

  return undefined;
}

/**
 * 没有来源 ID 时，按片名及可用年份匹配豆瓣结果；
 * 当同名同年同时存在电影与剧集（例如 2023《三大队》电影 vs 24 集电视剧）时，
 * 结合已知 mediaType 与豆瓣真实的 episode 字段（电影空、剧集非空）进行唯一消歧。
 */
export function matchDoubanDetailId(
  candidates: DoubanDetailCandidate[],
  title: string,
  year?: string,
  mediaType?: MediaType
): number | undefined {
  const name = normalizeTitle(title);
  const targetYear = year?.match(/\d{4}/)?.[0];
  if (!name) return undefined;

  const matched = candidates.filter((item) => {
    const id = Number(item?.id);
    if (!Number.isSafeInteger(id) || id <= 0) return false;
    // 豆瓣 suggest 接口中影人条目 type='celebrity'，仅保留影视条目（type 缺失或为 'movie'）
    if (item.type && item.type !== 'movie') return false;
    if (typeof item.title !== 'string' || normalizeTitle(item.title) !== name) {
      return false;
    }
    if (targetYear && item.year?.match(/\d{4}/)?.[0] !== targetYear) {
      return false;
    }
    return true;
  });

  const ids = new Set(matched.map((item) => Number(item.id)));
  if (ids.size === 1) return Array.from(ids)[0];

  if (ids.size > 1 && mediaType) {
    const disambiguated = matched.filter((item) => {
      const hasEpisode = Boolean(
        typeof item.episode === 'string' && item.episode.trim() !== ''
      );
      return mediaType === 'tv' ? hasEpisode : !hasEpisode;
    });
    const filteredIds = new Set(disambiguated.map((item) => Number(item.id)));
    if (filteredIds.size === 1) return Array.from(filteredIds)[0];
  }

  return undefined;
}
