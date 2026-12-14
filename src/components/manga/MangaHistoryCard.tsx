'use client';

import {
  BookOpen,
  BookmarkCheck,
  BookmarkPlus,
  Info,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { MangaReadRecord } from '@/lib/manga.types';

import {
  mangaReadRecordCardItem,
  mangaRecordReadHref,
  mangaSavedDetailHref,
} from '@/components/media/adapters';
import MediaCard from '@/components/media/MediaCard';

interface MangaHistoryCardProps {
  item: MangaReadRecord;
  inShelf: boolean;
  onToggleShelf: (item: MangaReadRecord) => void | Promise<void>;
  onDelete: (item: MangaReadRecord) => void | Promise<void>;
}

export default function MangaHistoryCard({
  item,
  inShelf,
  onToggleShelf,
  onDelete,
}: MangaHistoryCardProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const readHref = mangaRecordReadHref(item, '/manga/history');
  const detailHref = mangaSavedDetailHref(item, '/manga/history');
  const handleAction = async (action: typeof onDelete) => {
    setPending(true);
    setError('');
    try {
      await action(item);
    } catch {
      setError('操作失败，请稍后重试。');
    } finally {
      setPending(false);
    }
  };

  return (
    <article className='f1-manga-saved-card'>
      <MediaCard
        item={{
          ...mangaReadRecordCardItem(item),
          progress:
            item.pageCount > 0
              ? Math.max(
                  0,
                  Math.min(
                    100,
                    Math.round(((item.pageIndex + 1) / item.pageCount) * 100)
                  )
                )
              : undefined,
        }}
        href={readHref}
      />
      <div
        data-button='true'
        className='f1-manga-card-actions'
        onClick={(event) => event.stopPropagation()}
        onTouchStart={(event) => event.stopPropagation()}
        onTouchEnd={(event) => event.stopPropagation()}
      >
        <Link href={readHref} className='f1-manga-card-action touch-manipulation'>
          <BookOpen size={15} aria-hidden='true' />
          继续阅读
        </Link>
        <Link href={detailHref} className='f1-manga-card-action touch-manipulation'>
          <Info size={15} aria-hidden='true' />
          详情
        </Link>
        <button
          type='button'
          data-button='true'
          disabled={pending}
          aria-pressed={inShelf}
          aria-label={`${inShelf ? '移出书架' : '加入书架'}：${item.title}`}
          className='f1-manga-card-action touch-manipulation'
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void handleAction(onToggleShelf);
          }}
        >
          {inShelf ? (
            <BookmarkCheck size={15} aria-hidden='true' />
          ) : (
            <BookmarkPlus size={15} aria-hidden='true' />
          )}
          {inShelf ? '移出书架' : '加入书架'}
        </button>
        <button
          type='button'
          data-button='true'
          disabled={pending}
          aria-label={`移除阅读记录：${item.title}`}
          className='f1-manga-card-action f1-manga-card-action--danger touch-manipulation'
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void handleAction(onDelete);
          }}
        >
          <Trash2 size={15} aria-hidden='true' />
          移除记录
        </button>
      </div>
      {error && (
        <p role='alert' className='f1-manga-action-error'>
          {error}
        </p>
      )}
    </article>
  );
}
