'use client';

import {
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Download,
  FileText,
  Tags,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { AppRequestError, formatAppError, reportAppError } from '@/lib/app-error';
import {
  deleteBookShelf,
  getAllBookReadRecords,
  getAllBookShelf,
  saveBookShelf,
} from '@/lib/book.db.client';
import {
  BookChapter,
  BookDetail,
  BookReadRecord,
  BookShelfItem,
} from '@/lib/book.types';
import {
  buildBookReadPath,
  cacheBookDetail,
  getBookRouteCache,
} from '@/lib/book-route-cache.client';
import { cn } from '@/lib/cn';

import EmptyState from '@/components/media/EmptyState';
import {
  BOOK_COVER_LIFT,
  BOOK_SPINE_OVERLAY,
  LIBRARY_FOCUS,
  LIBRARY_GHOST_BUTTON,
  LIBRARY_MUTED,
  LIBRARY_PANEL,
  LIBRARY_ROW,
  LIBRARY_SERIF,
  LIBRARY_SKELETON,
  LIBRARY_TEXT,
} from '@/components/media/library';
import ProxyImage from '@/components/ProxyImage';
import { ApexButton } from '@/components/ui/ApexButton';

const PANEL_CLASS = cn(LIBRARY_PANEL, 'p-4 sm:p-5');
const ROW_CLASS = cn(LIBRARY_ROW, 'px-4 py-3');
const GHOST_BUTTON_CLASS = cn(
  LIBRARY_GHOST_BUTTON,
  'cursor-pointer px-5 py-2.5 disabled:cursor-not-allowed disabled:opacity-60'
);

const CHAPTER_PREVIEW_LIMIT = 60;

function DetailSkeleton() {
  return (
    <div className='animate-pulse space-y-6'>
      <section
        className={cn(
          'grid grid-cols-[96px_minmax(0,1fr)] gap-4 sm:grid-cols-[152px_minmax(0,1fr)] sm:gap-5 md:grid-cols-[210px_minmax(0,1fr)] md:gap-6',
          PANEL_CLASS
        )}
      >
        <div
          className={cn(
            'col-start-1 row-start-1 aspect-[3/4] w-full md:row-span-2',
            LIBRARY_SKELETON
          )}
        />
        <div className='col-start-2 row-start-1 space-y-3'>
          <div className={cn('h-5 w-24', LIBRARY_SKELETON)} />
          <div className={cn('h-7 w-4/5', LIBRARY_SKELETON)} />
          <div className={cn('h-4 w-1/3', LIBRARY_SKELETON)} />
        </div>
        <div className='col-span-2 space-y-4 md:col-span-1 md:col-start-2'>
          <div className='space-y-2'>
            <div className={cn('h-4 w-full', LIBRARY_SKELETON)} />
            <div className={cn('h-4 w-11/12', LIBRARY_SKELETON)} />
            <div className={cn('h-4 w-10/12', LIBRARY_SKELETON)} />
          </div>
          <div className='flex gap-3'>
            <div className={cn('h-10 w-24', LIBRARY_SKELETON)} />
            <div className={cn('h-10 w-24', LIBRARY_SKELETON)} />
          </div>
        </div>
      </section>
    </div>
  );
}

function parseDownloadFilename(disposition: string | null) {
  if (!disposition) return '';
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return '';
    }
  }
  const plainMatch = disposition.match(/filename="?([^";]+)"?/i);
  return plainMatch?.[1] || '';
}

function sanitizeFilename(name: string) {
  return name.replace(/[/:*?"<>|]/g, '_').trim();
}

async function openBookFile(
  sourceId: string,
  bookId: string,
  format?: 'epub' | 'pdf' | 'chapters',
  download = false,
  href?: string,
  title?: string
) {
  const response = await fetch('/api/books/file', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sourceId,
      bookId,
      format: format || null,
      href: href || undefined,
    }),
  });
  if (!response.ok) {
    let message = '打开文件失败';
    try {
      const json = await response.json();
      message = json.error || message;
    } catch {
      // Keep fallback error message.
    }
    throw new Error(message);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  if (download) {
    const headerFilename = parseDownloadFilename(
      response.headers.get('content-disposition')
    );
    const fallbackBaseName =
      sanitizeFilename(title || bookId || 'book') || 'book';
    const extension = format === 'pdf' ? 'pdf' : 'epub';
    const finalFilename = headerFilename || `${fallbackBaseName}.${extension}`;
    const link = document.createElement('a');
    link.href = url;
    link.download = finalFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export default function BookDetailPage() {
  const searchParams = useSearchParams();
  const sourceId = searchParams.get('sourceId') || '';
  const bookId = searchParams.get('bookId') || '';
  const [detail, setDetail] = useState<BookDetail | null>(null);
  const [shelf, setShelf] = useState<Record<string, BookShelfItem>>({});
  const [readRecords, setReadRecords] = useState<Record<string, BookReadRecord>>({});
  const [chapters, setChapters] = useState<BookChapter[]>([]);
  const [chaptersLoading, setChaptersLoading] = useState(false);
  const [chaptersError, setChaptersError] = useState('');
  const [failedCover, setFailedCover] = useState('');
  const [error, setError] = useState('');
  const [fileBusy, setFileBusy] = useState<'open' | 'download' | ''>('');
  const [showAllChapters, setShowAllChapters] = useState(false);

  const cached = useMemo(
    () => (sourceId && bookId ? getBookRouteCache(sourceId, bookId) : null),
    [sourceId, bookId]
  );

  useEffect(() => {
    getAllBookShelf()
      .then((items) => {
        setShelf(items);
      })
      .catch(() => undefined);
    getAllBookReadRecords()
      .then((items) => {
        setReadRecords(items);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!sourceId || !bookId) return;
    const abort = new AbortController();
    setDetail(null);
    setError('');
    fetch('/api/books/detail', {
      signal: abort.signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sourceId,
        bookId,
        href: cached?.detailHref,
        title: cached?.title,
        author: cached?.author,
        cover: cached?.cover,
        summary: cached?.summary,
        acquisitionLinks: cached?.acquisitionLinks || [],
      }),
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new AppRequestError({ ...json, status: res.status }, '获取电子书详情');
        if (abort.signal.aborted) return;
        setDetail(json);
        cacheBookDetail(json);
      })
      .catch((err) => {
        if (!abort.signal.aborted) { reportAppError(err, '获取电子书详情'); setError(formatAppError(err, '获取电子书详情')); }
      });
    return () => abort.abort();
  }, [sourceId, bookId, cached]);

  const readable = detail?.acquisitionLinks.find((item) => {
    const type = item.type.toLowerCase();
    return (
      type.includes('epub') ||
      type.includes('pdf') ||
      type.includes('legado-chapters') ||
      item.rel === 'legado:chapters'
    );
  });
  const readableFormat = readable?.type.toLowerCase().includes('pdf')
    ? 'pdf'
    : readable?.type.toLowerCase().includes('legado-chapters') ||
      readable?.rel === 'legado:chapters'
    ? 'chapters'
    : 'epub';

  useEffect(() => {
    if (!detail || !readable || readableFormat !== 'chapters') {
      setChapters([]);
      setChaptersError('');
      setChaptersLoading(false);
      return;
    }
    let cancelled = false;
    setChapters([]);
    setChaptersLoading(true);
    setChaptersError('');
    const params = new URLSearchParams({
      sourceId: detail.sourceId,
      href: readable.href,
    });
    fetch(`/api/books/read/chapters?${params.toString()}`, {
      cache: 'no-store',
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new AppRequestError({ ...json, status: res.status }, '获取电子书章节');
        if (cancelled) return;
        setChapters((json.chapters || []) as BookChapter[]);
      })
      .catch((err) => {
        if (cancelled) return;
        setChapters([]);
        reportAppError(err, '获取电子书章节');
        setChaptersError(formatAppError(err, '获取电子书章节'));
      })
      .finally(() => {
        if (!cancelled) setChaptersLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [detail, readable, readableFormat]);

  const toggleShelf = async () => {
    if (!detail) return;
    const bookKey = `${detail.sourceId}+${detail.id}`;
    if (shelf[bookKey]) {
      await deleteBookShelf(detail.sourceId, detail.id);
      setShelf((prev) => {
        const next = { ...prev };
        delete next[bookKey];
        return next;
      });
      return;
    }
    const item: BookShelfItem = {
      sourceId: detail.sourceId,
      sourceName: detail.sourceName,
      bookId: detail.id,
      title: detail.title,
      author: detail.author,
      cover: detail.cover,
      format: readableFormat,
      detailHref: detail.detailHref,
      acquisitionHref: readable?.href,
      saveTime: Date.now(),
    };
    await saveBookShelf(detail.sourceId, detail.id, item);
    setShelf((prev) => ({ ...prev, [bookKey]: item }));
    cacheBookDetail(detail);
  };

  if (error) return <EmptyState tone='error' description={error} />;
  if (!detail) return <DetailSkeleton />;

  const visibleChapters = showAllChapters
    ? chapters
    : chapters.slice(0, CHAPTER_PREVIEW_LIMIT);
  const bookKey = `${detail.sourceId}+${detail.id}`;
  const inShelf = Boolean(shelf[bookKey]);
  const readRecord = readRecords[bookKey];

  return (
    <div className='f1-reading-detail space-y-6'>
      <section
        className={cn(
          'f1-reading-detail-hero f1-book-detail-hero grid grid-cols-[96px_minmax(0,1fr)] items-start gap-4 sm:grid-cols-[152px_minmax(0,1fr)] sm:gap-5 md:grid-cols-[210px_minmax(0,1fr)] md:gap-6',
          PANEL_CLASS
        )}
      >
        <div
          className={cn(
            'f1-reading-detail-cover relative col-start-1 row-start-1 aspect-[3/4] w-full overflow-hidden rounded-md bg-library-ochre-tint dark:bg-library-night-ochre-tint md:row-span-2',
            BOOK_COVER_LIFT
          )}
        >
          {detail.cover && failedCover !== detail.cover ? (
            <>
              <ProxyImage
                originalSrc={detail.cover}
                alt={detail.title}
                className='h-full w-full object-cover'
                retryOnError={false}
                onError={() => setFailedCover(detail.cover || '')}
              />
              <span className={BOOK_SPINE_OVERLAY} aria-hidden />
            </>
          ) : (
            <div
              className={cn(
                'flex h-full flex-col items-center justify-center gap-2 text-xs sm:text-sm',
                LIBRARY_MUTED
              )}
            >
              <BookOpen className='h-6 w-6 sm:h-8 sm:w-8' />
              暂无封面
            </div>
          )}
        </div>
        <div className='f1-reading-detail-copy col-start-2 row-start-1 min-w-0'>
          <span
            title={detail.sourceName}
            className='inline-flex max-w-full items-center gap-1.5 rounded-sm bg-library-ochre-tint px-2.5 py-1 text-xs font-medium text-library-ochre dark:bg-library-night-ochre-tint dark:text-library-night-ochre'
          >
            <BookOpen className='h-3.5 w-3.5 shrink-0' />
            <span className='truncate'>{detail.sourceName}</span>
          </span>
          <h1
            className={cn(
              'mt-2.5 break-words text-xl font-semibold leading-snug sm:mt-3.5 sm:text-2xl md:text-3xl',
              LIBRARY_TEXT,
              LIBRARY_SERIF
            )}
          >
            {detail.title}
          </h1>
          <div className={cn('mt-1.5 truncate text-sm sm:mt-2', LIBRARY_MUTED)}>
            {detail.author || '未知作者'}
          </div>
        </div>
        <div className='col-span-2 flex min-w-0 flex-col justify-between gap-4 md:col-span-1 md:col-start-2'>
          <div>
            {detail.summary ? (
              <div className='line-clamp-5 text-sm leading-7 text-library-ink/80 dark:text-library-night-ink/80'>
                {detail.summary}
              </div>
            ) : null}
            {(detail.categories || detail.tags || []).length > 0 ? (
              <div className='mt-3 flex flex-wrap gap-2'>
                {(detail.categories || detail.tags || []).map((tag) => (
                  <span
                    key={tag}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium',
                      'bg-library-paper text-library-muted dark:bg-library-night dark:text-library-night-muted'
                    )}
                  >
                    <Tags className='h-3 w-3' />
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}
          </div>
          <div className='f1-reading-detail-actions flex flex-wrap items-center gap-2.5'>
            {readable &&
            (readableFormat !== 'chapters' ||
              (!chaptersLoading && !chaptersError && chapters.length > 0)) ? (
              <ApexButton
                tone='primary'
                size='md'
                touchExpand
                asChild
                icon={<BookOpen aria-hidden='true' />}
                iconPosition='start'
              >
                <Link
                  href={buildBookReadPath(
                    detail.sourceId,
                    detail.id,
                    readRecord?.chapterHref
                  )}
                  onClick={() => cacheBookDetail(detail)}
                >
                  {readRecord ? '继续阅读' : '开始阅读'}
                </Link>
              </ApexButton>
            ) : null}
            <ApexButton
              tone='surface'
              size='md'
              touchExpand
              onClick={toggleShelf}
              aria-pressed={inShelf}
              icon={
                inShelf ? (
                  <BookmarkCheck aria-hidden='true' />
                ) : (
                  <BookmarkPlus aria-hidden='true' />
                )
              }
              iconPosition='start'
              className={
                inShelf
                  ? 'border-[var(--ptv-accent)]/40 text-[var(--ptv-accent)]'
                  : undefined
              }
            >
              {inShelf ? '移出书架' : '加入书架'}
            </ApexButton>
            {readable && readableFormat !== 'chapters' ? (
              <ApexButton
                tone='surface'
                size='md'
                touchExpand
                onClick={async () => {
                  try {
                    setFileBusy('download');
                    await openBookFile(
                      detail.sourceId,
                      detail.id,
                      readableFormat,
                      true,
                      readable?.href,
                      detail.title
                    );
                  } catch (err) {
                    reportAppError(err, '下载电子书');
                    setError(formatAppError(err, '下载电子书'));
                  } finally {
                    setFileBusy('');
                  }
                }}
                disabled={fileBusy !== ''}
                icon={<Download aria-hidden='true' />}
                iconPosition='start'
              >
                {fileBusy === 'download' ? '下载中...' : '下载文件'}
              </ApexButton>
            ) : null}
          </div>
        </div>
      </section>

      <section className={cn(PANEL_CLASS, 'f1-book-formats')}>
        {detail.readingUnavailableReason && (
          <p
            role='status'
            className={cn(
              'mb-4 rounded-md border border-library-edge bg-library-paper p-4 text-sm leading-relaxed dark:border-library-night-edge dark:bg-library-night',
              LIBRARY_MUTED
            )}
          >
            {detail.readingUnavailableReason}
          </p>
        )}
        <div className='flex items-center gap-2'>
          <FileText className='h-5 w-5 text-library-ochre dark:text-library-night-ochre' />{' '}
          <h2
            className={cn('text-lg font-semibold', LIBRARY_TEXT, LIBRARY_SERIF)}
          >
            可用格式
          </h2>
        </div>
        <div className='mt-4 space-y-2'>
          {detail.acquisitionLinks.map((item) => {
            const type = item.type.toLowerCase();
            const format = type.includes('pdf')
              ? 'pdf'
              : type.includes('epub')
              ? 'epub'
              : type.includes('legado-chapters') ||
                item.rel === 'legado:chapters'
              ? 'chapters'
              : undefined;
            return (
              <div
                key={`${item.href}-${item.type}`}
                className={cn(
                  'flex items-center justify-between gap-4 text-sm',
                  ROW_CLASS
                )}
              >
                <div className='min-w-0'>
                  <div className={cn('truncate font-medium', LIBRARY_TEXT)}>
                    {item.title || item.type}
                  </div>
                  <div className={cn('mt-1 truncate text-xs', LIBRARY_MUTED)}>
                    {item.rel}
                  </div>
                </div>
                <button
                  type='button'
                  disabled={
                    !format ||
                    fileBusy !== '' ||
                    (format === 'chapters' &&
                      (chaptersLoading || !!chaptersError || !chapters.length))
                  }
                  onClick={async () => {
                    if (!format) return;
                    if (format === 'epub' || format === 'chapters') {
                      cacheBookDetail(detail);
                      window.location.href = buildBookReadPath(
                        detail.sourceId,
                        detail.id
                      );
                      return;
                    }
                    try {
                      setFileBusy('open');
                      await openBookFile(
                        detail.sourceId,
                        detail.id,
                        format,
                        false,
                        item.href
                      );
                    } catch (err) {
                      reportAppError(err, '打开电子书'); setError(formatAppError(err, '打开电子书'));
                    } finally {
                      setFileBusy('');
                    }
                  }}
                  className={cn(
                    'shrink-0 cursor-pointer rounded-sm px-3 py-1.5 text-xs font-medium text-library-ochre transition-colors duration-200 hover:bg-library-ochre-tint disabled:cursor-not-allowed disabled:text-library-muted dark:text-library-night-ochre dark:hover:bg-library-night-ochre-tint dark:disabled:text-library-night-muted',
                    LIBRARY_FOCUS
                  )}
                >
                  打开
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {readableFormat === 'chapters' ? (
        <section className={cn(PANEL_CLASS, 'f1-reading-chapters')}>
          <div className='flex items-center justify-between gap-3'>
            <h2
              className={cn(
                'text-lg font-semibold',
                LIBRARY_TEXT,
                LIBRARY_SERIF
              )}
            >
              章节目录
            </h2>
            <div
              className={cn(
                'rounded-sm bg-library-paper px-3 py-1 text-sm dark:bg-library-night',
                LIBRARY_MUTED
              )}
            >
              {chaptersLoading
                ? '加载中...'
                : chaptersError
                ? '目录不可用'
                : `${chapters.length} 章`}
            </div>
          </div>
          {chaptersError ? (
            <div className='mt-4 text-sm text-red-600 dark:text-red-400'>
              {chaptersError}
            </div>
          ) : null}
          {!chaptersLoading && !chaptersError && chapters.length === 0 ? (
            <div className={cn('mt-4 text-sm', ROW_CLASS, LIBRARY_MUTED)}>
              当前未获取到可用章节，请检查书源规则或访问条件；搜索成功不代表目录和正文可用。
            </div>
          ) : null}
          {chapters.length > 0 ? (
            <div className='mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3'>
              {visibleChapters.map((chapter) => (
                <Link
                  key={`${chapter.href}-${chapter.order}`}
                  href={buildBookReadPath(
                    detail.sourceId,
                    detail.id,
                    chapter.href
                  )}
                  onClick={() => cacheBookDetail(detail)}
                  className={cn(
                    'flex min-h-[44px] min-w-0 items-center whitespace-normal break-words text-sm leading-snug transition-colors duration-200 hover:border-library-ochre hover:text-library-ochre dark:hover:border-library-night-ochre dark:hover:text-library-night-ochre',
                    ROW_CLASS,
                    LIBRARY_TEXT,
                    LIBRARY_FOCUS
                  )}
                  title={chapter.title}
                >
                  {chapter.title}
                </Link>
              ))}
            </div>
          ) : null}
          {chapters.length > CHAPTER_PREVIEW_LIMIT && !showAllChapters ? (
            <button
              type='button'
              onClick={() => setShowAllChapters(true)}
              className={cn('mt-3', GHOST_BUTTON_CLASS)}
            >
              展开全部 {chapters.length} 章
            </button>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
