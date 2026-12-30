'use client';

import {
  BookOpen,
  Clock3,
  Database,
  FolderCog,
  Info,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { formatAppError, reportAppError } from '@/lib/app-error';
import {
  deleteBookReadRecord,
  getAllBookReadRecords,
  getAllBookShelf,
  getCachedBookReadRecordsSnapshot,
} from '@/lib/book.db.client';
import { BookReadRecord, BookShelfItem } from '@/lib/book.types';
import {
  type CachedBookFile,
  deleteCachedBookFile,
  listCachedBookFiles,
} from '@/lib/book-cache.client';
import {
  buildBookDetailPath,
  buildBookReadPath,
  cacheBookReadRecord,
  cacheBookShelfItem,
} from '@/lib/book-route-cache.client';
import { cn } from '@/lib/cn';
import { subscribeToDataUpdates } from '@/lib/db.client';
import { processImageUrl } from '@/lib/utils';

import BooksPagination from '@/components/books/BooksPagination';
import EmptyState from '@/components/media/EmptyState';
import {
  LIBRARY_ACCENT_ICON,
  LIBRARY_FIELD,
  LIBRARY_MUTED,
  LIBRARY_ROW,
  LIBRARY_SERIF,
  LIBRARY_TEXT,
} from '@/components/media/library';
import MediaActionButton from '@/components/media/MediaActionButton';
import MediaGrid from '@/components/media/MediaGrid';
import MediaGridSkeleton from '@/components/media/MediaGridSkeleton';
import MediaPressCard from '@/components/media/MediaPressCard';
import { ApexButton } from '@/components/ui/ApexButton';

/** 缓存面板里的一行（书名 + 大小 + 删除键）。 */
const CARD_CLASS = cn(
  LIBRARY_ROW,
  'bg-library-card dark:bg-library-night-card'
);

function looksLikeInternalHref(value?: string) {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return (
    /\.(xhtml|html|htm|xml)(#.*)?$/.test(normalized) ||
    /^nav\b/.test(normalized)
  );
}

function getReadableChapterLabel(item: BookReadRecord) {
  const candidates = [item.chapterTitle, item.locator.chapterTitle];
  for (const candidate of candidates) {
    const text = (candidate || '').trim();
    if (text && !looksLikeInternalHref(text)) return text;
  }
  return '定位已保存';
}

function formatBytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export default function BookHistoryPage() {
  const router = useRouter();
  const [records, setRecords] = useState<Record<string, BookReadRecord>>({});
  const [shelf, setShelf] = useState<Record<string, BookShelfItem>>({});
  const [loading, setLoading] = useState(true);
  const [cacheModalOpen, setCacheModalOpen] = useState(false);
  const [cacheItems, setCacheItems] = useState<CachedBookFile[]>([]);
  const [cacheLoading, setCacheLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loadError, setLoadError] = useState('');
  const [confirmAction, setConfirmAction] = useState<{
    type: 'delete-one' | 'clear-all';
    key?: string;
    title?: string;
  } | null>(null);
  const listTopRef = useRef<HTMLDivElement | null>(null);
  const cacheTriggerRef = useRef<HTMLButtonElement | null>(null);
  const cacheCloseButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasCacheModalOpenRef = useRef(false);

  useEffect(() => {
    setMounted(true);
    const cachedRecords = getCachedBookReadRecordsSnapshot();
    if (Object.keys(cachedRecords).length > 0) {
      setRecords(cachedRecords);
      setLoading(false);
    }

    getAllBookReadRecords()
      .then(setRecords)
      .catch((err) => { reportAppError(err, '同步电子书阅读记录'); setLoadError(formatAppError(err, '同步电子书阅读记录')); })
      .finally(() => setLoading(false));
    getAllBookShelf()
      .then(setShelf)
      .catch((err) => { reportAppError(err, '加载电子书书架'); setLoadError(formatAppError(err, '加载电子书书架')); });

    const unsubscribeHistory = subscribeToDataUpdates<
      Record<string, BookReadRecord>
    >('bookHistoryUpdated', setRecords);
    return unsubscribeHistory;
  }, []);

  const loadCacheItems = async () => {
    setCacheLoading(true);
    try {
      const items = await listCachedBookFiles();
      setCacheItems(items.sort((a, b) => b.lastOpenTime - a.lastOpenTime));
    } finally {
      setCacheLoading(false);
    }
  };

  useEffect(() => {
    if (!cacheModalOpen) return;
    void loadCacheItems();
  }, [cacheModalOpen]);

  useEffect(() => {
    const anyModalOpen = cacheModalOpen || Boolean(confirmAction);
    if (!anyModalOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (confirmAction) {
        setConfirmAction(null);
      } else {
        setCacheModalOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [cacheModalOpen, confirmAction]);

  useEffect(() => {
    if (cacheModalOpen) {
      wasCacheModalOpenRef.current = true;
      const raf = window.requestAnimationFrame(() => {
        cacheCloseButtonRef.current?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(raf);
    }
    if (wasCacheModalOpenRef.current) {
      wasCacheModalOpenRef.current = false;
      cacheTriggerRef.current?.focus({ preventScroll: true });
    }
  }, [cacheModalOpen]);

  const items = useMemo(
    () =>
      Object.entries(records)
        .map(([key, item]) => {
          const [fallbackSourceId = '', fallbackBookId = ''] = key.split('+');
          const shelfItem = shelf[key];
          return {
            ...item,
            storageKey: key,
            sourceId: item.sourceId || shelfItem?.sourceId || fallbackSourceId,
            bookId: item.bookId || shelfItem?.bookId || fallbackBookId,
            sourceName: item.sourceName || shelfItem?.sourceName || '',
            detailHref: item.detailHref || shelfItem?.detailHref,
            acquisitionHref: item.acquisitionHref || shelfItem?.acquisitionHref,
            cover: item.cover || shelfItem?.cover,
            author: item.author || shelfItem?.author,
            format: item.format || shelfItem?.format || 'epub',
          };
        })
        .sort((a, b) => b.saveTime - a.saveTime),
    [records, shelf]
  );

  const cacheTotalSize = useMemo(
    () => cacheItems.reduce((sum, item) => sum + item.size, 0),
    [cacheItems]
  );
  const filtered = items.filter((item) => (item.title + ' ' + (item.author || '')).toLowerCase().includes(filter.trim().toLowerCase()));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / 48)));

  const handleDelete = async (item: (typeof items)[number]) => {
    const [deleteSourceId = item.sourceId, deleteBookId = item.bookId] =
      item.storageKey.split('+');
    await deleteBookReadRecord(deleteSourceId, deleteBookId);
    setRecords((prev) => {
      const next = { ...prev };
      delete next[item.storageKey];
      return next;
    });
  };

  /** 进阅读器之前先把记录和书架项写进路由缓存——阅读页靠它认书。 */
  const rememberOpen = (item: (typeof items)[number]) => {
    cacheBookReadRecord(item);
    if (!item.sourceId || !item.bookId) return;
    cacheBookShelfItem({
      sourceId: item.sourceId,
      sourceName: item.sourceName,
      bookId: item.bookId,
      title: item.title,
      author: item.author,
      cover: item.cover,
      format: item.format,
      detailHref: item.detailHref,
      acquisitionHref: item.acquisitionHref,
      saveTime: item.saveTime,
    });
  };

  return (
    <section className='f1-reading-collection f1-reading-history space-y-5'>
      <div className='f1-collection-toolbar'>
        <h2>阅读记录</h2>
        <div className='f1-collection-tools'>
          <div className='flex items-center justify-between gap-3'>
            <div className={cn('flex items-center gap-2 text-sm', LIBRARY_MUTED)}>
              <Clock3 className={cn('h-4 w-4', LIBRARY_ACCENT_ICON)} />共{' '}
              {items.length} 条记录
            </div>
            <ApexButton
              ref={cacheTriggerRef}
              tone='surface'
              size='md'
              iconOnly
              pull={false}
              touchExpand
              onClick={() => setCacheModalOpen(true)}
              aria-label='缓存管理'
              title='缓存管理'
              className='h-11 w-11'
            >
              <FolderCog className='h-5 w-5' aria-hidden='true' />
            </ApexButton>
          </div>

          <input
            aria-label='筛选阅读记录'
            placeholder='查找历史中的书名或作者'
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              setPage(1);
            }}
            className={cn(LIBRARY_FIELD, 'min-h-11 text-base sm:max-w-md')}
          />
        </div>
      </div>
      {loadError && (
        <p role='alert' className='text-sm text-red-700 dark:text-red-300'>
          {loadError}
        </p>
      )}

      <div ref={listTopRef} className='scroll-mt-20 space-y-4'>
        {loading ? (
          <MediaGridSkeleton
            count={12}
            className='sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6'
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Clock3 className='h-7 w-7' />}
            title='还没有阅读记录'
            description='打开过的电子书会按时间排在这里，点卡片即可接着上次的位置读，长按或点下方按钮可删除。'
            action={
              <ApexButton
                tone='primary'
                size='md'
                pull={false}
                touchExpand
                asChild
              >
                <Link href='/books'>去发现书籍</Link>
              </ApexButton>
            }
          />
        ) : (
          <MediaGrid className='sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6'>
            {filtered
              .slice((currentPage - 1) * 48, currentPage * 48)
              .map((item) => {
                const percent = Math.max(
                  0,
                  Math.min(100, Math.round(item.progressPercent || 0))
                );
                const readHref = item.sourceId
                  ? buildBookReadPath(item.sourceId, item.bookId)
                  : undefined;
                const detailHref = item.sourceId
                  ? buildBookDetailPath(item.sourceId, item.bookId)
                  : undefined;
                /** 短按和菜单里的「继续阅读」是同一件事，别再写两遍。 */
                const openReader = () => {
                  if (!readHref) return;
                  rememberOpen(item);
                  router.push(readHref);
                };
                const removeRecord = () => {
                  void handleDelete(item).catch((err) => {
                    reportAppError(err, '删除电子书阅读记录');
                    setLoadError(formatAppError(err, '删除电子书阅读记录'));
                  });
                };
                return (
                  <MediaPressCard
                    key={item.storageKey}
                    item={{
                      key: item.storageKey,
                      title: item.title,
                      image: item.cover,
                      meta: item.sourceName,
                      subtitle: [
                        item.author,
                        `已读 ${percent}%`,
                        item.sourceId
                          ? getReadableChapterLabel(item)
                          : '历史记录缺少书源信息',
                      ]
                        .filter(Boolean)
                        .join(' · '),
                      progress: percent,
                    }}
                    href={readHref}
                    onNavigate={() => rememberOpen(item)}
                    onPress={openReader}
                    title={item.title}
                    poster={item.cover ? processImageUrl(item.cover) : undefined}
                    sourceName={item.sourceName}
                    actions={[
                      {
                        id: 'continue-reading',
                        label: '继续阅读',
                        icon: <BookOpen size={20} />,
                        onClick: openReader,
                        color: 'primary' as const,
                      },
                      ...(detailHref
                        ? [
                            {
                              id: 'detail',
                              label: '详情',
                              icon: <Info size={20} />,
                              onClick: () => {
                                rememberOpen(item);
                                router.push(detailHref);
                              },
                            },
                          ]
                        : []),
                      {
                        id: 'delete',
                        label: '删除',
                        icon: <Trash2 size={20} />,
                        onClick: removeRecord,
                        color: 'danger' as const,
                      },
                    ]}
                    extraActions={
                      <div
                        className={cn(
                          'grid gap-1.5',
                          detailHref ? 'grid-cols-2' : 'grid-cols-1'
                        )}
                      >
                        {detailHref ? (
                          <ApexButton
                            tone='surface'
                            size='md'
                            pull={false}
                            touchExpand
                            asChild
                            icon={
                              <Info
                                className='h-3.5 w-3.5 shrink-0'
                                aria-hidden='true'
                              />
                            }
                            iconPosition='start'
                            className='min-h-10 w-full !rounded-md px-2 text-xs font-medium text-[var(--ptv-muted)] touch-manipulation hover:border-[var(--ptv-accent)] hover:text-[var(--ptv-accent)]'
                          >
                            <Link
                              href={detailHref}
                              prefetch={false}
                              onClick={(event) => {
                                event.stopPropagation();
                                rememberOpen(item);
                              }}
                              aria-label={`查看详情：${item.title}`}
                            >
                              详情
                            </Link>
                          </ApexButton>
                        ) : null}
                        <MediaActionButton
                          tone='danger'
                          size='md'
                          aria-label={`删除阅读记录：${item.title}`}
                          onClick={(event) => {
                            event.stopPropagation();
                            removeRecord();
                          }}
                        >
                          <Trash2 className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
                          移除
                        </MediaActionButton>
                      </div>
                    }
                  />
                );
              })}
          </MediaGrid>
        )}

        {!loading && items.length > 0 && !filtered.length && (
          <EmptyState
            title='没有匹配的记录'
            description='试试其他书名或作者。'
            action={
              <ApexButton
                tone='surface'
                size='md'
                pull={false}
                touchExpand
                onClick={() => {
                  setFilter('');
                  setPage(1);
                }}
              >
                清除筛选
              </ApexButton>
            }
          />
        )}
        <BooksPagination
          page={currentPage}
          total={filtered.length}
          pageSize={48}
          onChange={setPage}
          scrollTargetRef={listTopRef}
        />
      </div>

      {cacheModalOpen &&
        mounted &&
        createPortal(
          <div
            className='ptv-modal-scrim fixed inset-0 z-[var(--z-drawer)] flex justify-end'
            onClick={() => setCacheModalOpen(false)}
          >
            <div
              role='dialog'
              aria-modal='true'
              aria-labelledby='book-cache-modal-title'
              className='ptv-modal-surface flex h-screen w-full max-w-lg flex-col overflow-hidden border-l supports-[height:100dvh]:h-[100dvh]'
              onClick={(event) => event.stopPropagation()}
            >
              <div className='shrink-0 border-b border-[var(--glass-border)] pb-3.5 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(1rem+var(--safe-top))] sm:px-5'>
                <div className='flex items-start justify-between gap-3'>
                  <div className='min-w-0 flex-1'>
                    <h2
                      id='book-cache-modal-title'
                      className={cn(
                        'flex items-center gap-2 text-base font-semibold',
                        LIBRARY_TEXT,
                        LIBRARY_SERIF
                      )}
                    >
                      <Database
                        className={cn('h-4 w-4 shrink-0', LIBRARY_ACCENT_ICON)}
                      />
                      <span className='truncate'>缓存管理</span>
                    </h2>
                    <div className={cn('mt-1 text-xs tabular-nums', LIBRARY_MUTED)}>
                      已缓存 {cacheItems.length} 本 ·{' '}
                      {formatBytes(cacheTotalSize)}
                    </div>
                  </div>
                  <div className='flex shrink-0 items-center gap-1.5'>
                    <ApexButton
                      tone='surface'
                      size='md'
                      iconOnly
                      pull={false}
                      touchExpand
                      onClick={() => void loadCacheItems()}
                      aria-label='刷新缓存'
                      title='刷新缓存'
                      className='h-10 w-10'
                    >
                      <RefreshCw className='h-4 w-4' aria-hidden='true' />
                    </ApexButton>
                    <ApexButton
                      tone='surface'
                      size='md'
                      iconOnly
                      pull={false}
                      touchExpand
                      disabled={cacheItems.length === 0}
                      onClick={() => setConfirmAction({ type: 'clear-all' })}
                      aria-label='清空全部缓存'
                      title='清空全部缓存'
                      className='h-10 w-10 text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300'
                    >
                      <Trash2 className='h-4 w-4' aria-hidden='true' />
                    </ApexButton>
                    <ApexButton
                      ref={cacheCloseButtonRef}
                      tone='surface'
                      size='md'
                      iconOnly
                      pull={false}
                      touchExpand
                      onClick={() => setCacheModalOpen(false)}
                      aria-label='关闭'
                      title='关闭'
                      className='h-10 w-10'
                    >
                      <X className='h-4 w-4' aria-hidden='true' />
                    </ApexButton>
                  </div>
                </div>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain py-4 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-5'>
                {cacheLoading ? (
                  <EmptyState description='正在读取缓存…' />
                ) : null}
                {!cacheLoading && cacheItems.length === 0 ? (
                  <EmptyState
                    icon={<Database className='h-7 w-7' />}
                    title='还没有缓存书籍'
                    description='在线阅读过的电子书会把文件存在本地，这里可以查看与清理。'
                  />
                ) : null}

                <div className='space-y-3'>
                  {cacheItems.map((item) => (
                    <div key={item.key} className={cn(CARD_CLASS, 'p-4')}>
                      <div className='flex items-start justify-between gap-3'>
                        <div className='min-w-0 flex-1'>
                          <div
                            className={cn(
                              'break-words font-semibold',
                              LIBRARY_TEXT
                            )}
                          >
                            {item.title}
                          </div>
                          <div className={cn('mt-1 text-xs', LIBRARY_MUTED)}>
                            格式 {item.format.toUpperCase()} · 大小{' '}
                            {formatBytes(item.size)}
                          </div>
                          <div className={cn('mt-1 text-xs', LIBRARY_MUTED)}>
                            最近打开{' '}
                            {new Date(item.lastOpenTime).toLocaleString()}
                          </div>
                        </div>
                        <ApexButton
                          tone='surface'
                          size='md'
                          iconOnly
                          pull={false}
                          touchExpand
                          onClick={() =>
                            setConfirmAction({
                              type: 'delete-one',
                              key: item.key,
                              title: item.title,
                            })
                          }
                          aria-label={`删除缓存：${item.title}`}
                          title='删除缓存'
                          className='h-10 w-10 text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300'
                        >
                          <Trash2 className='h-4 w-4' aria-hidden='true' />
                        </ApexButton>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className='shrink-0 border-t border-[var(--glass-border)] pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-3 sm:px-5'>
                <div className='flex items-center justify-end gap-2'>
                  {cacheItems.length > 0 && (
                    <ApexButton
                      tone='surface'
                      size='md'
                      pull={false}
                      touchExpand
                      onClick={() => setConfirmAction({ type: 'clear-all' })}
                      className='text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/15 dark:hover:text-red-300'
                    >
                      清空全部
                    </ApexButton>
                  )}
                  <ApexButton
                    tone='surface'
                    size='md'
                    pull={false}
                    touchExpand
                    onClick={() => setCacheModalOpen(false)}
                  >
                    关闭
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {confirmAction &&
        mounted &&
        createPortal(
          <div
            className='ptv-modal-scrim fixed inset-0 z-[var(--z-modal)] flex items-center justify-center px-4 py-4'
            onClick={() => setConfirmAction(null)}
          >
            <div
              role='alertdialog'
              aria-modal='true'
              aria-labelledby='book-cache-confirm-title'
              className='ptv-modal-surface flex max-h-[calc(100dvh-2rem)] w-full max-w-sm flex-col overflow-hidden rounded-xl border p-5'
              onClick={(event) => event.stopPropagation()}
            >
              <div
                id='book-cache-confirm-title'
                className={cn(
                  'flex shrink-0 items-center gap-2 text-base font-semibold',
                  LIBRARY_TEXT,
                  LIBRARY_SERIF
                )}
              >
                <Trash2 className='h-4 w-4 text-red-600 dark:text-red-400' />
                {confirmAction.type === 'clear-all'
                  ? '清空全部缓存'
                  : '删除缓存'}
              </div>
              <div
                className={cn(
                  'mt-2 min-h-0 overflow-y-auto overscroll-contain break-words text-sm',
                  LIBRARY_MUTED
                )}
              >
                {confirmAction.type === 'clear-all'
                  ? '确认清空当前浏览器中的全部电子书缓存吗？此操作不可撤销。'
                  : `确认删除《${
                      confirmAction.title || '该书'
                    }》的本地缓存吗？`}
              </div>
              <div className='mt-5 flex shrink-0 justify-end gap-3'>
                <ApexButton
                  tone='surface'
                  size='md'
                  pull={false}
                  touchExpand
                  onClick={() => setConfirmAction(null)}
                >
                  取消
                </ApexButton>
                <ApexButton
                  tone='primary'
                  size='md'
                  pull={false}
                  touchExpand
                  onClick={async () => {
                    if (confirmAction.type === 'clear-all') {
                      await Promise.all(
                        cacheItems.map((item) => deleteCachedBookFile(item.key))
                      );
                      setCacheItems([]);
                    } else if (confirmAction.key) {
                      await deleteCachedBookFile(confirmAction.key);
                      setCacheItems((prev) =>
                        prev.filter((item) => item.key !== confirmAction.key)
                      );
                    }
                    setConfirmAction(null);
                  }}
                  className='!border-red-600/30 !bg-red-600 !text-white hover:!bg-red-700'
                >
                  {confirmAction.type === 'clear-all'
                    ? '清空全部缓存'
                    : '删除缓存'}
                </ApexButton>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
