import { MangaSearchItem } from './manga.types';

export interface MangaSearchGroup {
  key: string;
  items: MangaSearchItem[];
  sourceCount: number;
}

export const mangaSearchItemKey = (item: MangaSearchItem) =>
  `${item.sourceId}+${item.id}`;

/** 只忽略标题的排版差异，保留副标题和卷数，避免把不同作品并到一起。 */
export function normalizeMangaSearchTitle(title: string): string {
  return title
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u200b-\u200d\ufeff]+/g, '')
    .replace(
      /[,.!?:;'"()[\]{}<>，。！？：；、·・…—–_‘’“”「」『』【】《》〈〉-]/g,
      ''
    );
}

export function groupMangaSearchResults(
  results: readonly MangaSearchItem[]
): MangaSearchGroup[] {
  const seen = new Set<string>();
  const groups = new Map<
    string,
    { key: string; items: MangaSearchItem[]; sourceIds: Set<string> }
  >();

  for (const item of results) {
    const itemKey = mangaSearchItemKey(item);
    if (seen.has(itemKey)) continue;
    seen.add(itemKey);

    const titleKey = normalizeMangaSearchTitle(item.title);
    const key =
      titleKey && titleKey !== '未命名漫画'
        ? `title:${titleKey}`
        : `item:${itemKey}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, items: [], sourceIds: new Set() };
      groups.set(key, group);
    }
    group.items.push(item);
    group.sourceIds.add(item.sourceId);
  }

  return Array.from(groups.values(), (group) => ({
    key: group.key,
    items: group.items,
    sourceCount: group.sourceIds.size,
  }));
}
