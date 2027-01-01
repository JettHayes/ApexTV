export function isSearchBlocked(query: string, words?: string) {
  if (!words) return false;
  const normalized = query.toLowerCase();
  return words.split(/[，,\n]/).some((entry) => {
    const word = entry.trim().toLowerCase();
    return !!word && normalized.includes(word);
  });
}

/** 保留传入顺序。仅限制单次搜索内并行查询的视频源，0 沿用全部并发。 */
export function scheduleVideoSources<T, R>(
  sources: readonly T[],
  limit: number | undefined,
  run: (source: T) => Promise<R>
): Promise<R>[] {
  if (
    !limit ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit >= sources.length
  ) {
    return sources.map((source) => run(source));
  }
  const waiting: Array<() => void> = [];
  return sources.map(async (source, index) => {
    if (index >= limit)
      await new Promise<void>((resume) => waiting.push(resume));
    try {
      return await run(source);
    } finally {
      waiting.shift()?.();
    }
  });
}
