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

import { cn } from '@/lib/cn';
import { MangaReadRecord } from '@/lib/manga.types';

import {
  mangaReadRecordCardItem,
  mangaRecordReadHref,
  mangaSavedDetailHref,
} from '@/components/media/adapters';
import MediaCard from '@/components/media/MediaCard';
import { ApexButton } from '@/components/ui/ApexButton';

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
        <ApexButton
          tone='primary'
          size='sm'
          pull={false}
          touchExpand
          asChild
          icon={<BookOpen size={15} aria-hidden='true' />}
          iconPosition='start'
          className='min-h-[40px] w-full !rounded-[7px] px-2.5 text-xs touch-manipulation'
        >
          <Link href={readHref}>继续阅读</Link>
        </ApexButton>
        <ApexButton
          tone='surface'
          size='sm'
          pull={false}
          touchExpand
          asChild
          icon={<Info size={15} aria-hidden='true' />}
          iconPosition='start'
          className='min-h-[40px] w-full !rounded-[7px] px-2.5 text-xs touch-manipulation'
        >
          <Link href={detailHref}>详情</Link>
        </ApexButton>
        <ApexButton
          tone='surface'
          size='sm'
          pull={false}
          touchExpand
          data-button='true'
          disabled={pending}
          aria-pressed={inShelf}
          aria-label={`${inShelf ? '移出书架' : '加入书架'}：${item.title}`}
          icon={
            inShelf ? (
              <BookmarkCheck size={15} aria-hidden='true' />
            ) : (
              <BookmarkPlus size={15} aria-hidden='true' />
            )
          }
          iconPosition='start'
          className={cn(
            'min-h-[40px] w-full !rounded-[7px] px-2.5 text-xs touch-manipulation',
            inShelf && 'border-[var(--ptv-accent)]/40 text-[var(--ptv-accent)]'
          )}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void handleAction(onToggleShelf);
          }}
        >
          {inShelf ? '移出书架' : '加入书架'}
        </ApexButton>
        <ApexButton
          tone='surface'
          size='sm'
          pull={false}
          touchExpand
          data-button='true'
          disabled={pending}
          aria-label={`移除阅读记录：${item.title}`}
          icon={<Trash2 size={15} aria-hidden='true' />}
          iconPosition='start'
          className='min-h-[40px] w-full !rounded-[7px] px-2.5 text-xs text-red-600 touch-manipulation hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300'
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void handleAction(onDelete);
          }}
        >
          移除记录
        </ApexButton>
      </div>
      {error && (
        <p role='alert' className='f1-manga-action-error'>
          {error}
        </p>
      )}
    </article>
  );
}
