import type { DanmakuEpisode } from './types';

/**
 * 移除弹幕标题中用【】包裹的来源标记，返回纯净标题。
 * 弹幕源常把来源（平台/字幕组等）用【】包裹放在标题里，展示分集名时应去掉。
 */
export function stripDanmakuSource(title: string | undefined | null): string {
  if (!title) return '';
  return title
    .replace(/【[^】]*】/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * 在移除来源标记的基础上，进一步去掉标题中的「第x集 / 第x话 / 第x話」序号，
 * 得到用于选集列表展示的纯净分集名。
 * 若去除后已无实质内容（分集名本身就只是集号），返回空串，调用方可据此降级到 TMDB。
 */
export function cleanEpisodeDisplayName(
  title: string | undefined | null
): string {
  const base = stripDanmakuSource(title);
  if (!base) return '';
  return base
    .replace(/第\s*\d+\s*[集话話]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractEpisodeNumber(title: string): number | null {
  const cleaned = stripDanmakuSource(title);
  const embyMatch = cleaned.match(/[Ss]\d+[Ee](\d+)/);
  if (embyMatch) return Number(embyMatch[1]);

  const explicitMatch = cleaned.match(/第\s*(\d+)\s*[集话話]/);
  if (explicitMatch) return Number(explicitMatch[1]);

  const pureNumberMatch = cleaned.match(/^\s*(\d+)\s*$/);
  if (pureNumberMatch) return Number(pureNumberMatch[1]);

  const fallbackMatch = cleaned.match(/(?:^|[^A-Za-z])(?:EP?|#)\s*(\d+)/i);
  if (fallbackMatch) return Number(fallbackMatch[1]);

  const strippedQuality = cleaned.replace(
    /(^|[^A-Za-z0-9])(?:[248]K|\d{3,4}[pPiI]|[xh]\.?26[45]|(?:8|10)bit|HDR\d*)(?=$|[^A-Za-z0-9])/gi,
    '$1 '
  );
  const looseMatch = strippedQuality.match(/\d+/);
  return looseMatch ? Number(looseMatch[0]) : null;
}

/** 优先按集号匹配，无法按标题匹配时使用列表顺序。 */
export function matchDanmakuEpisode(
  episodeIndex: number,
  episodes: DanmakuEpisode[],
  videoEpisodeTitle?: string,
  episodeOffset = 0
): DanmakuEpisode | null {
  const episodeNumber = videoEpisodeTitle
    ? extractEpisodeNumber(videoEpisodeTitle)
    : null;
  if (episodeNumber !== null) {
    const target = episodeNumber + episodeOffset;
    if (episodeOffset !== 0 && target < 0) return null;

    const episode = episodes.find(
      (item) => extractEpisodeNumber(item.episodeTitle || '') === target
    );
    if (episode) return episode;

    // 非零集数偏移且弹幕列表本身具备可解析集号时，未命中目标集号直接返回 null，
    // 避免回落到未对齐的数组下标（如列表前含 SP/番外导致匹配到错误集数）。
    if (
      episodeOffset !== 0 &&
      episodes.some((item) => extractEpisodeNumber(item.episodeTitle || '') !== null)
    ) {
      return null;
    }
  }

  const index =
    episodeOffset === 0
      ? Math.min(episodeIndex, episodes.length - 1)
      : episodeIndex + episodeOffset;
  return episodes[index] ?? null;
}

