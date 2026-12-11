export interface DoubanDetailCandidate {
  id: string | number;
  title: string;
  year?: string;
}

const normalizeTitle = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[\s·•:：,，.。!！?？\-—_()（）《》“”‘’'"]/g, '');

/** 没有来源 ID 时，只接受片名及可用年份唯一匹配的豆瓣结果。 */
export function matchDoubanDetailId(candidates: DoubanDetailCandidate[], title: string, year?: string): number | undefined {
  const name = normalizeTitle(title);
  const targetYear = year?.match(/\d{4}/)?.[0];
  if (!name) return undefined;
  const ids = new Set(candidates.filter((item) => {
    const id = Number(item?.id);
    return Number.isSafeInteger(id) && id > 0 && typeof item.title === 'string' && normalizeTitle(item.title) === name && (!targetYear || item.year?.match(/\d{4}/)?.[0] === targetYear);
  }).map((item) => Number(item.id)));
  return ids.size === 1 ? Array.from(ids)[0] : undefined;
}
