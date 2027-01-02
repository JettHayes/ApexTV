'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  deleteMangaShelf,
  getAllMangaShelf,
  saveMangaShelf,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import type { MangaSearchItem, MangaShelfItem } from '@/lib/manga.types';

export type MangaShelfToggleInput = Omit<MangaShelfItem, 'saveTime'> & {
  saveTime?: number;
};

export function getMangaShelfKey(sourceId: string, mangaId: string): string {
  return `${sourceId}+${mangaId}`;
}

export function toMangaShelfInput(item: MangaSearchItem): MangaShelfToggleInput {
  return {
    title: item.title,
    cover: item.cover,
    sourceId: item.sourceId,
    sourceName: item.sourceName,
    mangaId: item.id,
    description: item.description,
    author: item.author,
    status: item.status,
  };
}

export function useMangaShelf(options?: {
  autoLoad?: boolean;
  subscribe?: boolean;
}) {
  const autoLoad = options?.autoLoad ?? true;
  const subscribe = options?.subscribe ?? false;
  const [shelf, setShelf] = useState<Record<string, MangaShelfItem>>({});
  const shelfRef = useRef(shelf);
  shelfRef.current = shelf;

  useEffect(() => {
    if (autoLoad) {
      getAllMangaShelf()
        .then(setShelf)
        .catch(() => undefined);
    }

    if (!subscribe) return;
    return subscribeToDataUpdates<Record<string, MangaShelfItem>>(
      'mangaShelfUpdated',
      setShelf
    );
  }, [autoLoad, subscribe]);

  const toggleShelf = useCallback(
    async (input: MangaShelfToggleInput): Promise<void> => {
      const key = getMangaShelfKey(input.sourceId, input.mangaId);
      if (shelfRef.current[key]) {
        await deleteMangaShelf(input.sourceId, input.mangaId);
        setShelf((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        return;
      }

      const shelfItem: MangaShelfItem = {
        ...input,
        saveTime: input.saveTime ?? Date.now(),
      };
      await saveMangaShelf(input.sourceId, input.mangaId, shelfItem);
      setShelf((prev) => ({ ...prev, [key]: shelfItem }));
    },
    []
  );

  return {
    shelf,
    setShelf,
    toggleShelf,
  };
}
