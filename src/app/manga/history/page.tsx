'use client';

import { History } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { formatAppError, reportAppError } from '@/lib/app-error';
import { cn } from '@/lib/cn';
import {
  deleteMangaReadRecord,
  deleteMangaShelf,
  getAllMangaReadRecords,
  getAllMangaShelf,
  getCachedMangaReadRecordsSnapshot,
  saveMangaShelf,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { MangaReadRecord, MangaShelfItem } from '@/lib/manga.types';

import MangaHistoryCard from '@/components/manga/MangaHistoryCard';
import EmptyState from '@/components/media/EmptyState';
import { LIBRARY_ACCENT_ICON, LIBRARY_MUTED } from '@/components/media/library';
import MediaGrid from '@/components/media/MediaGrid';
import MediaGridSkeleton from '@/components/media/MediaGridSkeleton';
import { ApexButton } from '@/components/ui/ApexButton';

export default function MangaHistoryPage() {
  const [history, setHistory] = useState<Record<string, MangaReadRecord>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [shelf, setShelf] = useState<Record<string, MangaShelfItem>>({});

  const updateHistory = (nextHistory: Record<string, MangaReadRecord>) => {
    setHistory(nextHistory);
  };

  useEffect(() => {
    const cachedHistory = getCachedMangaReadRecordsSnapshot();
    if (Object.keys(cachedHistory).length > 0) {
      updateHistory(cachedHistory);
      setLoading(false);
    }

    Promise.all([getAllMangaReadRecords(), getAllMangaShelf()])
      .then(([historyData, shelfData]) => {
        updateHistory(historyData);
        setShelf(shelfData);
      })
      .catch((err) => { reportAppError(err, '加载漫画阅读记录'); setError(formatAppError(err, '加载漫画阅读记录')); })
      .finally(() => setLoading(false));

    const unsubscribeHistory = subscribeToDataUpdates<
      Record<string, MangaReadRecord>
    >('mangaHistoryUpdated', updateHistory);
    const unsubscribeShelf = subscribeToDataUpdates<
      Record<string, MangaShelfItem>
    >('mangaShelfUpdated', setShelf);

    return () => {
      unsubscribeHistory();
      unsubscribeShelf();
    };
  }, []);

  const historyList = useMemo(
    () =>
      Object.entries(history).sort(([, a], [, b]) => b.saveTime - a.saveTime),
    [history]
  );

  const toggleShelf = async (item: MangaReadRecord) => {
    const key = `${item.sourceId}+${item.mangaId}`;
    if (shelf[key]) {
      await deleteMangaShelf(item.sourceId, item.mangaId);
      setShelf((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }

    const shelfItem: MangaShelfItem = {
      title: item.title,
      cover: item.cover,
      sourceId: item.sourceId,
      sourceName: item.sourceName,
      mangaId: item.mangaId,
      saveTime: Date.now(),
      lastChapterId: item.chapterId,
      lastChapterName: item.chapterName,
    };

    await saveMangaShelf(item.sourceId, item.mangaId, shelfItem);
    setShelf((prev) => ({ ...prev, [key]: shelfItem }));
  };

  const deleteHistory = async (item: MangaReadRecord) => {
    const key = `${item.sourceId}+${item.mangaId}`;
    await deleteMangaReadRecord(item.sourceId, item.mangaId);
    setHistory((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  return (
    <section className='f1-reading-collection f1-reading-history f1-manga-collection space-y-4'>
      <div className='f1-collection-toolbar'>
        <h2>阅读记录</h2>
        <div className='f1-collection-tools'>
          <div className={cn('flex items-center gap-2 text-sm', LIBRARY_MUTED)}>
            <History className={cn('h-4 w-4', LIBRARY_ACCENT_ICON)} /> 共{' '}
            {historyList.length} 条阅读记录
          </div>
        </div>
      </div>

      {error && (
        <p
          role='alert'
          className='f1-manga-action-error rounded-md border border-red-300/60 bg-red-50/90 px-3.5 py-2.5 text-sm dark:border-red-900 dark:bg-red-950/35'
        >
          {error}
        </p>
      )}

      {loading ? (
        <MediaGridSkeleton count={12} />
      ) : historyList.length === 0 ? (
        <EmptyState
          icon={<History className='h-7 w-7' />}
          title='还没有阅读记录'
          description='读过的漫画会按时间排在这里，点击卡片继续阅读。'
          action={
            <ApexButton
              tone='primary'
              size='md'
              pull={false}
              touchExpand
              asChild
            >
              <Link href='/manga'>去发现漫画</Link>
            </ApexButton>
          }
        />
      ) : (
        <MediaGrid>
          {historyList.map(([key, item]) => (
            <MangaHistoryCard
              key={key}
              item={item}
              inShelf={!!shelf[`${item.sourceId}+${item.mangaId}`]}
              onToggleShelf={(item) => toggleShelf(item).catch((err) => { reportAppError(err, '更新漫画书架'); setError(formatAppError(err, '更新漫画书架')); })}
              onDelete={(item) => deleteHistory(item).catch((err) => { reportAppError(err, '删除漫画阅读记录'); setError(formatAppError(err, '删除漫画阅读记录')); })}
            />
          ))}
        </MediaGrid>
      )}
    </section>
  );
}
