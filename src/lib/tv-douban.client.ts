import { readJsonResponse } from '@/lib/app-error';

import type { TVItem } from '@/components/tv/types';

export async function loadTVDoubanItems(
  kind: 'movie' | 'tv',
  tag: string,
  type: TVItem['type'],
  pageSize = 12
): Promise<TVItem[]> {
  const res = await fetch(
    `/api/douban?type=${kind}&tag=${encodeURIComponent(tag)}&pageSize=${pageSize}`,
    { cache: 'no-store' }
  );
  if (!res.ok) await readJsonResponse(res, '电视端');
  const data = await readJsonResponse<{ list?: TVItem[] }>(res, '电视端');
  return (data.list || []).map((item: TVItem) => ({ ...item, type }));
}
