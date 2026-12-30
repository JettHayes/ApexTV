'use client';

import { AlertCircle, BookOpen, ChevronLeft, ChevronRight, List, RefreshCw, X } from 'lucide-react';
import {
  AnimatePresence,
  type PanInfo,
  useDragControls,
} from 'motion/react';
import * as m from 'motion/react-m';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type MouseEvent, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { useOverlayViewport } from '@/hooks/useOverlayViewport';
import { formatAppError, reportAppError, requestJson } from '@/lib/app-error';
import { cn } from '@/lib/cn';
import { getAllMangaReadRecords, getAllMangaShelf, saveMangaReadRecord, saveMangaShelf } from '@/lib/db.client';
import type { MangaChapter, MangaDetail, MangaReadRecord, MangaShelfItem } from '@/lib/manga.types';
import { F1_SPRING, F1_TRANSITIONS, smoothScrollBehavior } from '@/lib/motion';
import { processImageUrl } from '@/lib/utils';

import { GlassLayer } from '@/components/liquid-glass/glass-layer';
import {
  LIBRARY_FIELD,
  LIBRARY_FOCUS,
  LIBRARY_MUTED,
  LIBRARY_ROW,
  LIBRARY_ROW_ACTIVE,
  LIBRARY_SERIF,
  LIBRARY_TEXT,
  READER_CANVAS,
  READER_CANVAS_SKELETON,
  READER_SHEET,
  READER_SLIDER,
} from '@/components/media/library';
import {
  AnimatedNumber,
  AnimatedSettingsIcon,
  AnimatedSortIcon,
  NumberFlowGroup,
} from '@/components/motion';
import ProxyImage from '@/components/ProxyImage';
import { ApexButton } from '@/components/ui/ApexButton';

type ReadMode = 'single' | 'double' | 'vertical' | 'horizontal';
type ScaleMode = 'fit' | 'original';

const READ_MODE_STORAGE_KEY = 'mangaReadMode';
const SCALE_MODE_STORAGE_KEY = 'mangaScaleMode';
const PAGE_GAP_STORAGE_KEY = 'mangaPageGap';
const SAVE_INTERVAL_MS = 10000;
const PRELOAD_PAGE_COUNT = 5;
const BOTTOM_REACH_THRESHOLD = 24;
// 图片是懒加载且未预留宽高比，锚定后布局还会被撑开，在这段时间内持续纠偏
const ANCHOR_HOLD_MS = 8000;

const subscribeBottomSheetSettings = (callback: () => void) => {
  if (typeof window === 'undefined') return () => {};
  const narrowQuery = window.matchMedia('(max-width: 640px)');
  const landscapeShortQuery = window.matchMedia(
    '(orientation: landscape) and (max-height: 500px)'
  );
  narrowQuery.addEventListener('change', callback);
  landscapeShortQuery.addEventListener('change', callback);
  return () => {
    narrowQuery.removeEventListener('change', callback);
    landscapeShortQuery.removeEventListener('change', callback);
  };
};

const getBottomSheetSettingsSnapshot = () =>
  typeof window !== 'undefined' &&
  window.matchMedia('(max-width: 640px)').matches &&
  !window.matchMedia('(orientation: landscape) and (max-height: 500px)')
    .matches;

const getBottomSheetSettingsServerSnapshot = () => false;

const READ_MODE_OPTIONS: Array<{ value: ReadMode; label: string }> = [
  { value: 'single', label: '单页' },
  { value: 'double', label: '双页' },
  { value: 'vertical', label: '垂直滚动' },
  { value: 'horizontal', label: '水平滚动' },
];

const SCALE_MODE_OPTIONS: Array<{ value: ScaleMode; label: string }> = [
  { value: 'fit', label: '适配屏幕' },
  { value: 'original', label: '原始大小' },
];

function MangaReadSkeleton({ readMode, pageGap }: { readMode: ReadMode; pageGap: number }) {
  if (readMode === 'horizontal') {
    return (
      <div className='flex min-h-[calc(100vh-8rem)] supports-[height:100dvh]:min-h-[calc(100dvh-8rem)] overflow-hidden' style={{ gap: `${pageGap}px` }}>
        {Array.from({ length: 2 }).map((_, index) => (
          <div key={index} className='flex min-w-full items-center justify-center px-1'>
            <div className={cn('h-full min-h-[calc(100vh-8rem)] supports-[height:100dvh]:min-h-[calc(100dvh-8rem)] w-full', READER_CANVAS_SKELETON)} />
          </div>
        ))}
      </div>
    );
  }

  if (readMode === 'single' || readMode === 'double') {
    return (
      <div className='flex min-h-[calc(100vh-8rem)] supports-[height:100dvh]:min-h-[calc(100dvh-8rem)] items-center justify-center'>
        <div
          className={`grid w-full max-w-6xl ${readMode === 'double' ? 'md:grid-cols-2' : 'grid-cols-1'}`}
          style={{ gap: `${pageGap}px` }}
        >
          {Array.from({ length: readMode === 'double' ? 2 : 1 }).map((_, index) => (
            <div key={index} className={cn('min-h-[calc(100vh-8rem)] supports-[height:100dvh]:min-h-[calc(100dvh-8rem)]', READER_CANVAS_SKELETON)} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className='flex flex-col' style={{ gap: `${pageGap}px` }}>
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className={cn('aspect-[3/4]', READER_CANVAS_SKELETON)} />
      ))}
    </div>
  );
}

function ChapterEndActions({
  nextHref,
  nextName,
  detailHref,
  className = '',
}: {
  nextHref: string | null;
  nextName: string;
  detailHref: string;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col items-center gap-3 ${className}`}
      onClick={(event) => event.stopPropagation()}
    >
      {nextHref ? (
        <ApexButton
          tone='primary'
          size='lg'
          pull={false}
          touchExpand
          asChild
          className='w-full max-w-sm'
        >
          <Link href={nextHref}>下一话：{nextName}</Link>
        </ApexButton>
      ) : (
        <div className={cn('text-sm', LIBRARY_MUTED)}>已经是最后一话</div>
      )}
      <ApexButton
        tone='surface'
        size='lg'
        pull={false}
        touchExpand
        asChild
        className='w-full max-w-sm'
      >
        <Link href={detailHref}>返回详情</Link>
      </ApexButton>
    </div>
  );
}

export default function MangaReadPage() {
  const searchParams = useSearchParams();
  const mangaId = searchParams.get('mangaId') || '';
  const sourceId = searchParams.get('sourceId') || '';
  const chapterId = searchParams.get('chapterId') || '';
  const title = searchParams.get('title') || '漫画阅读';
  const cover = searchParams.get('cover') || '';
  const sourceName = searchParams.get('sourceName') || sourceId;
  const chapterName = searchParams.get('chapterName') || '章节';
  const returnTo = searchParams.get('returnTo') || '/manga';

  const [pages, setPages] = useState<string[]>([]);
  const [pagesLoading, setPagesLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const [activePage, setActivePage] = useState(0);
  const [readMode, setReadMode] = useState<ReadMode>('vertical');
  const [scaleMode, setScaleMode] = useState<ScaleMode>('fit');
  const [pageGap, setPageGap] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chapterListOpen, setChapterListOpen] = useState(false);
  const [chapterListDesc, setChapterListDesc] = useState(false);
  const [mangaDetail, setMangaDetail] = useState<MangaDetail | null>(null);
  const [showChapterComplete, setShowChapterComplete] = useState(false);
  const [jumpDialogOpen, setJumpDialogOpen] = useState(false);
  const [jumpValue, setJumpValue] = useState('');
  const isBottomSheetSettings = useSyncExternalStore(
    subscribeBottomSheetSettings,
    getBottomSheetSettingsSnapshot,
    getBottomSheetSettingsServerSnapshot
  );

  const settingsDragControls = useDragControls();
  const jumpViewportRef = useOverlayViewport();

  const verticalPageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const horizontalContainerRef = useRef<HTMLDivElement | null>(null);
  const pendingRecordRef = useRef<MangaReadRecord | null>(null);
  const pendingRecordDirtyRef = useRef(false);
  const saveInFlightRef = useRef(false);
  const restoredChapterKeyRef = useRef<string | null>(null);
  const previousReadModeRef = useRef<ReadMode>('vertical');
  const requestVerticalPageSyncRef = useRef<(() => void) | null>(null);
  const currentVerticalPageIndexRef = useRef(0);
  const preloadedImageUrlsRef = useRef<Set<string>>(new Set());
  const activeChapterRef = useRef<HTMLAnchorElement | null>(null);
  const pendingAnchorPageRef = useRef<number | null>(null);
  const pendingAnchorDeadlineRef = useRef(0);
  const modeBarRef = useRef<HTMLElement | null>(null);
  const controlsBarRef = useRef<HTMLElement | null>(null);
  const pageHudRef = useRef<HTMLButtonElement | null>(null);
  const settingsDrawerRef = useRef<HTMLDivElement | null>(null);
  const chapterDrawerRef = useRef<HTMLDivElement | null>(null);
  const chapterCompleteRef = useRef<HTMLDivElement | null>(null);
  const jumpDialogRef = useRef<HTMLFormElement | null>(null);
  const overlayPrevFocusRef = useRef<HTMLElement | null>(null);
  const overlayWasOpenRef = useRef(false);

  const captureOverlayTrigger = useCallback(() => {
    if (overlayWasOpenRef.current || overlayPrevFocusRef.current) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) {
      overlayPrevFocusRef.current = active;
    }
  }, []);

  const releasePendingAnchor = () => {
    pendingAnchorPageRef.current = null;
  };

  // globals.css 给 html/body 都设了 height:100% + overflow-x:hidden，纵向真正滚动的
  // 可能是 body 而不是 documentElement（那样 window.scrollY / scrollingElement.scrollTop
  // 恒为 0），所以读写都按"取真正可滚的那个"处理，两种情形都成立
  const getVerticalScroller = () => {
    const candidates = [document.documentElement, document.body].filter(
      (el): el is HTMLElement => !!el && el.scrollHeight > el.clientHeight + 1
    );
    if (!candidates.length) return document.scrollingElement || document.documentElement;
    return candidates.reduce((best, el) =>
      el.scrollHeight - el.clientHeight > best.scrollHeight - best.clientHeight ? el : best
    );
  };

  const getVerticalScrollTop = () =>
    Math.max(
      window.scrollY || 0,
      document.documentElement.scrollTop || 0,
      document.body.scrollTop || 0
    );

  const getVerticalMaxScrollTop = () => {
    const scroller = getVerticalScroller();
    return Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  };

  const isScrolledToBottom = () => {
    if (typeof window === 'undefined' || !document.body) return false;
    const maxScrollTop = getVerticalMaxScrollTop();
    if (maxScrollTop < BOTTOM_REACH_THRESHOLD) return false;
    return getVerticalScrollTop() >= maxScrollTop - BOTTOM_REACH_THRESHOLD;
  };

  // 进入章节后把目标页钉在固定头部下沿：图片逐个加载会不断把布局撑开，
  // 所以在持有期内反复纠偏。页面上滚动的 scroll-margin-top 见渲染处的 scroll-mt-*
  const applyPendingAnchor = () => {
    if (readMode !== 'vertical') return;
    const target = pendingAnchorPageRef.current;
    if (target === null) return;
    if (Date.now() > pendingAnchorDeadlineRef.current) {
      pendingAnchorPageRef.current = null;
      return;
    }
    verticalPageRefs.current[target]?.scrollIntoView({ block: 'start' });
  };

  const getCurrentVerticalPageIndex = () => {
    if (!verticalPageRefs.current.length || !pages.length) return 0;

    // 末页往往比视口矮，滑到底时它的顶边仍低于 topAnchor，只靠顶边判定会一直停在倒数第二页
    if (isScrolledToBottom()) return pages.length - 1;

    const topAnchor = 80;
    let currentIndex = 0;

    for (let index = 0; index < verticalPageRefs.current.length; index += 1) {
      const node = verticalPageRefs.current[index];
      if (!node) continue;

      const rect = node.getBoundingClientRect();
      if (rect.top <= topAnchor) {
        currentIndex = index;
      }
    }

    return currentIndex;
  };

  const handleVerticalImageLoad = () => {
    requestVerticalPageSyncRef.current?.();
  };

  const getPreloadAnchorPage = () => (
    readMode === 'vertical' ? currentVerticalPageIndexRef.current : activePage
  );

  const getImageLoadingStrategy = (index: number): 'eager' | 'lazy' => {
    const anchorPage = getPreloadAnchorPage();
    return index >= Math.max(anchorPage - 1, 0) && index <= anchorPage + PRELOAD_PAGE_COUNT
      ? 'eager'
      : 'lazy';
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedMode = window.localStorage.getItem(READ_MODE_STORAGE_KEY) as ReadMode | null;
    if (savedMode && READ_MODE_OPTIONS.some((item) => item.value === savedMode)) {
      setReadMode(savedMode);
    }
    const savedScaleMode = window.localStorage.getItem(SCALE_MODE_STORAGE_KEY) as ScaleMode | null;
    if (savedScaleMode && SCALE_MODE_OPTIONS.some((item) => item.value === savedScaleMode)) {
      setScaleMode(savedScaleMode);
    }
    const savedGap = Number(window.localStorage.getItem(PAGE_GAP_STORAGE_KEY) || 0);
    if (!Number.isNaN(savedGap)) {
      setPageGap(Math.min(Math.max(savedGap, 0), 48));
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(READ_MODE_STORAGE_KEY, readMode);
  }, [readMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(SCALE_MODE_STORAGE_KEY, scaleMode);
  }, [scaleMode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(PAGE_GAP_STORAGE_KEY, String(pageGap));
  }, [pageGap]);

  useEffect(() => {
    const handleToggleSettings = () => {
      captureOverlayTrigger();
      setSettingsOpen((prev) => !prev);
      setControlsVisible(false);
      setChapterListOpen(false);
    };

    window.addEventListener('manga-read-toggle-settings', handleToggleSettings);
    return () => {
      window.removeEventListener('manga-read-toggle-settings', handleToggleSettings);
    };
  }, [captureOverlayTrigger]);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('manga-read-settings-state', {
        detail: { open: settingsOpen },
      })
    );
  }, [settingsOpen]);

  useEffect(() => {
    return () => {
      window.dispatchEvent(
        new CustomEvent('manga-read-settings-state', {
          detail: { open: false },
        })
      );
    };
  }, []);

  useEffect(() => {
    const handleToggleChapters = () => {
      captureOverlayTrigger();
      setChapterListOpen((prev) => !prev);
      setControlsVisible(false);
      setSettingsOpen(false);
    };

    window.addEventListener('manga-read-toggle-chapters', handleToggleChapters);
    return () => {
      window.removeEventListener('manga-read-toggle-chapters', handleToggleChapters);
    };
  }, [captureOverlayTrigger]);

  useEffect(() => {
    if (!chapterId) return;
    const controller = new AbortController();
    setError('');
    setPages([]);
    setPagesLoading(true);
    requestJson<{ pages: string[] }>(`/api/manga/pages?chapterId=${encodeURIComponent(chapterId)}`, { signal: controller.signal }, '加载漫画页面')
      .then((data) => setPages(data.pages || []))
      .catch((err) => {
        if (controller.signal.aborted) return;
        setPages([]);
        reportAppError(err, '加载漫画页面');
        setError(formatAppError(err, '加载漫画页面'));
      })
      .finally(() => { if (!controller.signal.aborted) setPagesLoading(false); });
    return () => controller.abort();
  }, [chapterId, reloadNonce]);

  useEffect(() => {
    if (!mangaId || !sourceId) return;

    const params = new URLSearchParams({
      mangaId,
      sourceId,
      title,
      cover,
      sourceName,
    });

    requestJson<MangaDetail>(`/api/manga/detail?${params.toString()}`, undefined, '加载漫画详情')
      .then((data) => setMangaDetail(data))
      .catch((err) => { setMangaDetail(null); reportAppError(err, '加载漫画详情'); setError(formatAppError(err, '加载漫画详情')); });
  }, [cover, mangaId, reloadNonce, sourceId, sourceName, title]);

  useEffect(() => {
    setActivePage(0);
    restoredChapterKeyRef.current = null;
    preloadedImageUrlsRef.current.clear();
  }, [chapterId]);

  useEffect(() => {
    if (!pages.length || !mangaId || !sourceId || !chapterId) return;

    const chapterKey = `${sourceId}+${mangaId}+${chapterId}`;
    if (restoredChapterKeyRef.current === chapterKey) return;

    let cancelled = false;

    // 进入章节时自行接管滚动位置：上一页/上一话残留的偏移不会带进来，
    // 有进度就落到上次读到的那页，没有就从第一页开始
    const applyEntryPosition = (targetPage: number) => {
      if (readMode === 'vertical') {
        pendingAnchorPageRef.current = targetPage;
        pendingAnchorDeadlineRef.current = Date.now() + ANCHOR_HOLD_MS;
        applyPendingAnchor();
        return;
      }

      getVerticalScroller().scrollTo({ top: 0, left: 0, behavior: 'auto' });

      if (readMode === 'horizontal') {
        scrollHorizontalToPage(targetPage, 'auto');
      }
    };

    const scheduleEntryPosition = (targetPage: number) => {
      window.setTimeout(() => applyEntryPosition(targetPage), 0);
    };

    getAllMangaReadRecords()
      .then((records) => {
        if (cancelled) return;

        const record = records[`${sourceId}+${mangaId}`];
        restoredChapterKeyRef.current = chapterKey;

        if (!record || record.chapterId !== chapterId) {
          setActivePage(0);
          scheduleEntryPosition(0);
          return;
        }

        const nextPage = Math.min(Math.max(record.pageIndex || 0, 0), Math.max(pages.length - 1, 0));
        setActivePage(nextPage);
        scheduleEntryPosition(nextPage);
      })
      .catch(() => {
        if (cancelled) return;
        restoredChapterKeyRef.current = chapterKey;
        scheduleEntryPosition(0);
      });

    return () => {
      cancelled = true;
    };
  }, [chapterId, mangaId, pages.length, readMode, sourceId]);

  useEffect(() => {
    setShowChapterComplete(false);
  }, [activePage, chapterId, readMode]);

  // 用户一旦自己操作（滑动/点击翻页/键盘）就停止纠偏，避免把人拽回锚点
  useEffect(() => {
    if (readMode !== 'vertical') return;

    const release = () => releasePendingAnchor();
    window.addEventListener('touchstart', release, { passive: true });
    window.addEventListener('pointerdown', release, { passive: true });
    window.addEventListener('mousedown', release, { passive: true });
    window.addEventListener('wheel', release, { passive: true });
    window.addEventListener('keydown', release);

    return () => {
      window.removeEventListener('touchstart', release);
      window.removeEventListener('pointerdown', release);
      window.removeEventListener('mousedown', release);
      window.removeEventListener('wheel', release);
      window.removeEventListener('keydown', release);
    };
  }, [readMode]);

  useEffect(() => {
    if (readMode !== 'vertical' || !pages.length || !mangaId || !sourceId || !chapterId) return;

    let ticking = false;
    let rafId = 0;
    let lastScrollTop = -1;
    let lastInnerHeight = -1;

    const updateActivePageFromViewport = () => {
      ticking = false;
      applyPendingAnchor();
      const nextIndex = getCurrentVerticalPageIndex();
      currentVerticalPageIndexRef.current = nextIndex;

      setActivePage((prev) => (prev === nextIndex ? prev : nextIndex));
    };

    const requestUpdate = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(updateActivePageFromViewport);
    };

    requestVerticalPageSyncRef.current = requestUpdate;

    const watchScrollPosition = () => {
      const nextScrollTop = getVerticalScrollTop();
      const nextInnerHeight = window.innerHeight;

      if (nextScrollTop !== lastScrollTop || nextInnerHeight !== lastInnerHeight) {
        lastScrollTop = nextScrollTop;
        lastInnerHeight = nextInnerHeight;
        requestUpdate();
      }

      rafId = window.requestAnimationFrame(watchScrollPosition);
    };

    requestUpdate();
    rafId = window.requestAnimationFrame(watchScrollPosition);
    window.addEventListener('scroll', requestUpdate, { passive: true });
    document.addEventListener('scroll', requestUpdate, { passive: true, capture: true });
    window.addEventListener('resize', requestUpdate);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        requestUpdate();
      });

      verticalPageRefs.current.forEach((node) => {
        if (node) {
          resizeObserver?.observe(node);
        }
      });
    }

    return () => {
      requestVerticalPageSyncRef.current = null;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', requestUpdate);
      document.removeEventListener('scroll', requestUpdate, true);
      window.removeEventListener('resize', requestUpdate);
      resizeObserver?.disconnect();
    };
  }, [readMode, pages, mangaId, sourceId, chapterId]);

  useEffect(() => {
    if (readMode !== 'horizontal') return;
    const container = horizontalContainerRef.current;
    if (!container) return;

    const onScroll = () => {
      // 每屏宽度是容器宽度加图片间隔，用宽度直接算会随间隔累积偏移
      const pitch = (container.clientWidth || 1) + pageGap;
      const nextPage = Math.round(container.scrollLeft / pitch);
      setActivePage(Math.min(Math.max(nextPage, 0), Math.max(pages.length - 1, 0)));
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [readMode, pages.length, pageGap]);

  useEffect(() => {
    if (!pages.length) {
      previousReadModeRef.current = readMode;
      return;
    }

    const previousReadMode = previousReadModeRef.current;
    previousReadModeRef.current = readMode;
    if (previousReadMode === readMode) return;

    const targetPage = Math.min(Math.max(activePage, 0), Math.max(pages.length - 1, 0));

    if (readMode === 'vertical') {
      window.setTimeout(() => {
        const node = verticalPageRefs.current[targetPage];
        node?.scrollIntoView({ block: 'start' });
      }, 0);
      return;
    }

    if (readMode === 'horizontal') {
      window.setTimeout(() => {
        scrollHorizontalToPage(targetPage, 'auto');
      }, 0);
    }
  }, [activePage, pages.length, readMode]);

  useEffect(() => {
    if (!pages.length || !mangaId || !sourceId || !chapterId) return;
    const currentPageIndex = readMode === 'vertical' ? currentVerticalPageIndexRef.current : activePage;

    pendingRecordRef.current = {
      title,
      cover,
      sourceId,
      sourceName,
      mangaId,
      chapterId,
      chapterName,
      pageIndex: currentPageIndex,
      pageCount: pages.length,
      saveTime: Date.now(),
    };
    pendingRecordDirtyRef.current = true;
  }, [activePage, chapterId, chapterName, cover, mangaId, pages.length, readMode, sourceId, sourceName, title]);

  useEffect(() => {
    if (typeof window === 'undefined' || !pages.length) return;

    const anchorPage = getPreloadAnchorPage();
    const preloadTargets = pages.slice(anchorPage + 1, anchorPage + 1 + PRELOAD_PAGE_COUNT);

    preloadTargets.forEach((page) => {
      const resolvedUrl = processImageUrl(page);
      if (!resolvedUrl || preloadedImageUrlsRef.current.has(resolvedUrl)) return;

      const img = new window.Image();
      img.decoding = 'async';
      img.src = resolvedUrl;
      preloadedImageUrlsRef.current.add(resolvedUrl);
    });
  }, [activePage, pages, readMode]);

  useEffect(() => {
    if (!mangaId || !sourceId || !chapterId) return;

    const flushPendingRecord = () => {
      const record = pendingRecordRef.current;
      if (!record || !pendingRecordDirtyRef.current || saveInFlightRef.current) return;

      const recordToSave =
        readMode === 'vertical'
          ? {
              ...record,
              pageIndex: getCurrentVerticalPageIndex(),
            }
          : record;

      saveInFlightRef.current = true;
      saveMangaReadRecord(sourceId, mangaId, {
        ...recordToSave,
        saveTime: Date.now(),
      })
        .then(() => {
          pendingRecordRef.current = recordToSave;
          pendingRecordDirtyRef.current = false;
        })
        .catch(() => undefined)
        .finally(() => {
          saveInFlightRef.current = false;
        });
    };

    const flushPendingRecordOnLeave = () => {
      if (!pendingRecordDirtyRef.current || saveInFlightRef.current) return;
      flushPendingRecord();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingRecordOnLeave();
      }
    };

    const intervalId = window.setInterval(flushPendingRecord, SAVE_INTERVAL_MS);
    window.addEventListener('pagehide', flushPendingRecordOnLeave);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('pagehide', flushPendingRecordOnLeave);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [chapterId, mangaId, readMode, sourceId]);

  useEffect(() => {
    if (!mangaId || !sourceId || !chapterId || !mangaDetail) return;

    const key = `${sourceId}+${mangaId}`;
    const orderedChapters = [...(mangaDetail.chapters || [])].sort((a, b) => {
      const diff = (a.chapterNumber || 0) - (b.chapterNumber || 0);
      if (diff !== 0) return diff;
      return a.id.localeCompare(b.id);
    });
    const latestChapter = orderedChapters[orderedChapters.length - 1];
    const currentChapterIndex = orderedChapters.findIndex((chapter) => chapter.id === chapterId);
    const nextUnreadChapterCount =
      currentChapterIndex >= 0
        ? Math.max(orderedChapters.length - currentChapterIndex - 1, 0)
        : undefined;

    getAllMangaShelf()
      .then(async (shelf) => {
        const item = shelf[key];
        if (!item) return;

        const nextItem: MangaShelfItem = {
          ...item,
          lastChapterId: chapterId,
          lastChapterName: chapterName,
          latestChapterId: latestChapter?.id || item.latestChapterId,
          latestChapterName: latestChapter?.name || item.latestChapterName,
          latestChapterCount: orderedChapters.length || item.latestChapterCount,
          unreadChapterCount: nextUnreadChapterCount,
        };

        const changed =
          nextItem.lastChapterId !== item.lastChapterId ||
          nextItem.lastChapterName !== item.lastChapterName ||
          nextItem.latestChapterId !== item.latestChapterId ||
          nextItem.latestChapterName !== item.latestChapterName ||
          nextItem.latestChapterCount !== item.latestChapterCount ||
          nextItem.unreadChapterCount !== item.unreadChapterCount;

        if (!changed) return;
        await saveMangaShelf(sourceId, mangaId, nextItem);
      })
      .catch(() => undefined);
  }, [chapterId, chapterName, mangaDetail, mangaId, sourceId]);

  const hideTransientUi = () => {
    setControlsVisible(false);
    setSettingsOpen(false);
    setChapterListOpen(false);
    setShowChapterComplete(false);
  };

  const isAtChapterEnd = () => {
    if (!pages.length) return false;

    if (readMode === 'double') {
      return activePage >= Math.max(pages.length - 2, 0);
    }

    if (readMode === 'vertical') {
      return activePage >= pages.length - 1 && isScrolledToBottom();
    }

    return activePage >= pages.length - 1;
  };

  const openChapterComplete = () => {
    if (!isAtChapterEnd()) return false;
    captureOverlayTrigger();
    setShowChapterComplete(true);
    setControlsVisible(false);
    setSettingsOpen(false);
    return true;
  };

  const clampPage = (page: number) => {
    if (!pages.length) return 0;
    return Math.min(Math.max(page, 0), pages.length - 1);
  };

  const scrollHorizontalToPage = (page: number, behavior: ScrollBehavior = 'smooth') => {
    const container = horizontalContainerRef.current;
    if (!container) return;
    // 每屏宽度是容器宽度加图片间隔，只用宽度乘页码会随间隔累积错位
    const pitch = (container.clientWidth || 1) + pageGap;
    container.scrollTo({
      left: pitch * page,
      behavior,
    });
  };

  const openJumpDialog = () => {
    if (pages.length <= 1) return;
    captureOverlayTrigger();
    setJumpValue(String(Math.min(activePage + 1, pages.length)));
    setJumpDialogOpen(true);
  };

  const jumpToPage = (page: number) => {
    const next = clampPage(page);

    if (readMode === 'vertical') {
      // 大跨度跳页用瞬时定位，平滑滚动会一路扫过中间所有图
      pendingAnchorPageRef.current = null;
      verticalPageRefs.current[next]?.scrollIntoView({ block: 'start' });
    } else if (readMode === 'horizontal') {
      scrollHorizontalToPage(next, 'auto');
    }

    setActivePage(next);
  };

  const submitJump = () => {
    const parsed = Number.parseInt(jumpValue, 10);
    setJumpDialogOpen(false);
    if (!Number.isFinite(parsed)) return;
    jumpToPage(parsed - 1);
  };

  const goPrev = () => {
    if (!pages.length) return;
    if (readMode === 'vertical') {
      getVerticalScroller().scrollBy({ top: -window.innerHeight * 0.85, behavior: smoothScrollBehavior() });
      hideTransientUi();
      return;
    }
    if (readMode === 'horizontal') {
      const nextPage = clampPage(activePage - 1);
      setActivePage(nextPage);
      scrollHorizontalToPage(nextPage);
      hideTransientUi();
      return;
    }
    setActivePage((prev) => clampPage(prev - (readMode === 'double' ? 2 : 1)));
    hideTransientUi();
  };

  const goNext = () => {
    if (!pages.length) return;
    if (readMode === 'vertical') {
      if (openChapterComplete()) return;
      getVerticalScroller().scrollBy({ top: window.innerHeight * 0.85, behavior: smoothScrollBehavior() });
      hideTransientUi();
      return;
    }
    if (readMode === 'horizontal') {
      if (openChapterComplete()) return;
      const nextPage = clampPage(activePage + 1);
      setActivePage(nextPage);
      scrollHorizontalToPage(nextPage);
      hideTransientUi();
      return;
    }
    if (openChapterComplete()) return;
    setActivePage((prev) => clampPage(prev + (readMode === 'double' ? 2 : 1)));
    hideTransientUi();
  };

  const progress = useMemo(
    () => (pages.length ? Math.round(((activePage + 1) / pages.length) * 100) : 0),
    [activePage, pages.length]
  );

  const nextChapter = useMemo<MangaChapter | null>(() => {
    const chapters = mangaDetail?.chapters || [];
    if (!chapters.length) return null;

    const orderedChapters = [...chapters].sort((a, b) => {
      const chapterDiff = (a.chapterNumber ?? 0) - (b.chapterNumber ?? 0);
      if (chapterDiff !== 0) return chapterDiff;
      return (a.uploadDate ?? 0) - (b.uploadDate ?? 0);
    });

    const currentIndex = orderedChapters.findIndex((item) => item.id === chapterId);
    if (currentIndex === -1 || currentIndex >= orderedChapters.length - 1) return null;

    return orderedChapters[currentIndex + 1];
  }, [chapterId, mangaDetail?.chapters]);

  const buildChapterHref = (target: MangaChapter) =>
    `/manga/read?mangaId=${mangaId}&sourceId=${sourceId}&chapterId=${target.id}&title=${encodeURIComponent(title)}&cover=${encodeURIComponent(cover)}&sourceName=${encodeURIComponent(sourceName)}&chapterName=${encodeURIComponent(target.name)}&returnTo=${encodeURIComponent(returnTo)}`;

  const buildDetailHref = () =>
    `/manga/detail?mangaId=${mangaId}&sourceId=${sourceId}&title=${encodeURIComponent(title)}&cover=${encodeURIComponent(cover)}&sourceName=${encodeURIComponent(sourceName)}&returnTo=${encodeURIComponent(returnTo)}`;

  const chapterList = useMemo(() => {
    const chapters = mangaDetail?.chapters || [];
    return [...chapters].sort((a, b) => {
      const chapterDiff = (a.chapterNumber ?? 0) - (b.chapterNumber ?? 0);
      if (chapterDiff !== 0) return chapterDiff;
      return (a.uploadDate ?? 0) - (b.uploadDate ?? 0);
    });
  }, [mangaDetail?.chapters]);

  const orderedChapterList = useMemo(
    () => (chapterListDesc ? [...chapterList].reverse() : chapterList),
    [chapterList, chapterListDesc]
  );

  useEffect(() => {
    if (!chapterListOpen) return;

    const rafId = window.requestAnimationFrame(() => {
      activeChapterRef.current?.scrollIntoView({
        block: 'center',
        inline: 'nearest',
        behavior: 'auto',
      });
    });

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [chapterId, chapterListOpen, orderedChapterList]);

  const pagedItems = useMemo(() => {
    if (readMode === 'single') {
      return pages[activePage] ? [pages[activePage]] : [];
    }
    if (readMode === 'double') {
      return pages.slice(activePage, activePage + 2);
    }
    return [];
  }, [activePage, pages, readMode]);

  const imageClassName = useMemo(() => {
    if (scaleMode === 'original') {
      return 'block mx-auto h-auto w-auto max-w-none object-none';
    }
    if (readMode === 'single' || readMode === 'double') {
      return 'block h-auto w-full object-contain sm:mx-auto sm:max-h-[calc(100vh-8rem)] sm:supports-[height:100dvh]:max-h-[calc(100dvh-8rem)] sm:w-auto sm:max-w-full';
    }
    return 'block h-auto w-full object-contain';
  }, [readMode, scaleMode]);

  const handleReaderClick = (event: MouseEvent<HTMLDivElement>) => {
    if (settingsOpen) return;
    if (readMode === 'vertical') {
      setControlsVisible((prev) => !prev);
      setShowChapterComplete(false);
      return;
    }

    const { clientX } = event;
    const width = window.innerWidth;
    const leftBoundary = width / 3;
    const rightBoundary = (width / 3) * 2;

    if (clientX < leftBoundary) {
      goPrev();
      return;
    }
    if (clientX > rightBoundary) {
      goNext();
      return;
    }
    setControlsVisible((prev) => !prev);
    setSettingsOpen(false);
  };

  const showModeBar =
    controlsVisible &&
    !settingsOpen &&
    !chapterListOpen &&
    !jumpDialogOpen &&
    !showChapterComplete;
  const showControlsBar = showModeBar && pages.length > 0;
  const anyOverlayOpen =
    settingsOpen || chapterListOpen || showChapterComplete || jumpDialogOpen;

  useEffect(() => {
    if (!anyOverlayOpen) {
      if (overlayWasOpenRef.current) {
        overlayWasOpenRef.current = false;
        const target = overlayPrevFocusRef.current;
        overlayPrevFocusRef.current = null;
        if (target && target.isConnected) {
          const restoreRafId = window.requestAnimationFrame(() => {
            if (target.isConnected && !target.closest('[inert]')) {
              target.focus({ preventScroll: true });
            }
          });
          return () => window.cancelAnimationFrame(restoreRafId);
        }
      }
      return;
    }

    if (!overlayWasOpenRef.current) {
      captureOverlayTrigger();
      overlayWasOpenRef.current = true;
    }

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      if (jumpDialogOpen) {
        setJumpDialogOpen(false);
      } else if (showChapterComplete) {
        setShowChapterComplete(false);
      } else if (settingsOpen) {
        setSettingsOpen(false);
      } else if (chapterListOpen) {
        setChapterListOpen(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    anyOverlayOpen,
    captureOverlayTrigger,
    chapterListOpen,
    jumpDialogOpen,
    settingsOpen,
    showChapterComplete,
  ]);

  const pageNavRef = useRef<{ goPrev: () => void; goNext: () => void }>({
    goPrev,
    goNext,
  });
  useEffect(() => {
    pageNavRef.current = { goPrev, goNext };
  }, [goPrev, goNext]);

  useEffect(() => {
    if (anyOverlayOpen || (readMode !== 'single' && readMode !== 'double')) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable ||
          Boolean(target.closest('[contenteditable="true"]')))
      ) {
        return;
      }
      if (
        document.querySelector(
          '[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'
        )
      ) {
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        pageNavRef.current.goPrev();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        pageNavRef.current.goNext();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [anyOverlayOpen, readMode]);

  useEffect(() => {
    const el = modeBarRef.current;
    if (!el) return;
    el.toggleAttribute('inert', !showModeBar);
    if (!showModeBar && el.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }, [showModeBar]);

  useEffect(() => {
    const el = controlsBarRef.current;
    if (!el) return;
    el.toggleAttribute('inert', !showControlsBar);
    if (!showControlsBar && el.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }, [showControlsBar]);

  useEffect(() => {
    const el = pageHudRef.current;
    if (!el) return;
    const hudHidden = controlsVisible || pages.length <= 1;
    el.toggleAttribute('inert', hudHidden);
    if (hudHidden && el.contains(document.activeElement)) {
      (document.activeElement as HTMLElement).blur();
    }
  }, [controlsVisible, pages.length]);

  useEffect(() => {
    const container = jumpDialogOpen
      ? jumpDialogRef.current
      : showChapterComplete
      ? chapterCompleteRef.current
      : settingsOpen
      ? settingsDrawerRef.current
      : chapterListOpen
      ? chapterDrawerRef.current
      : null;
    if (!container) return;
    const rafId = window.requestAnimationFrame(() => {
      if (container.contains(document.activeElement)) return;
      const focusable = container.querySelector<HTMLElement>(
        'input:not([disabled]), button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
      );
      (focusable || container).focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [chapterListOpen, jumpDialogOpen, settingsOpen, showChapterComplete]);

  return (
    <div className='f1-comic-reader mx-auto max-w-6xl' data-read-mode={readMode}>
      <AnimatePresence>
        {settingsOpen ? (
          <div
            key='manga-settings-overlay'
            className='f1-reader-settings-overlay fixed inset-0 z-[var(--z-drawer)] flex'
          >
            <m.div
              key='manga-settings-scrim'
              className='ptv-modal-scrim absolute inset-0'
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
              exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
              onClick={() => setSettingsOpen(false)}
              aria-hidden='true'
              style={{ touchAction: 'none' }}
            />
            <m.div
              key={
                isBottomSheetSettings
                  ? 'manga-settings-sheet'
                  : 'manga-settings-drawer'
              }
              ref={settingsDrawerRef}
              role='dialog'
              aria-modal='true'
              aria-label='阅读设置'
              tabIndex={-1}
              className={cn(
                READER_SHEET,
                'ptv-modal-surface f1-reader-settings relative z-[1] w-full max-w-sm p-5'
              )}
              initial={isBottomSheetSettings ? { y: '100%' } : { x: '100%' }}
              animate={
                isBottomSheetSettings
                  ? { y: 0, transition: F1_SPRING.sheet }
                  : { x: 0, transition: F1_SPRING.drawer }
              }
              exit={
                isBottomSheetSettings
                  ? { y: '100%', transition: F1_TRANSITIONS.modalExit }
                  : { x: '100%', transition: F1_TRANSITIONS.modalExit }
              }
              drag={isBottomSheetSettings ? 'y' : 'x'}
              dragControls={settingsDragControls}
              dragListener={false}
              dragConstraints={
                isBottomSheetSettings
                  ? { top: 0, bottom: 0 }
                  : { left: 0, right: 0 }
              }
              dragElastic={
                isBottomSheetSettings
                  ? { top: 0.04, bottom: 0.45 }
                  : { left: 0.04, right: 0.4 }
              }
              onDragEnd={(_event, info: PanInfo) => {
                if (isBottomSheetSettings) {
                  if (info.offset.y > 90 || info.velocity.y > 450) {
                    setSettingsOpen(false);
                  }
                } else if (info.offset.x > 80 || info.velocity.x > 400) {
                  setSettingsOpen(false);
                }
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className='f1-reader-settings-header mb-4 pr-12 cursor-grab active:cursor-grabbing'
                style={{ touchAction: 'none' }}
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  settingsDragControls.start(e);
                }}
              >
                {isBottomSheetSettings ? (
                  <span
                    aria-hidden='true'
                    className='pointer-events-none absolute left-1/2 -top-3 h-1 w-9 -translate-x-1/2 rounded-full bg-current opacity-25'
                  />
                ) : null}
                <ApexButton
                  tone='surface'
                  size='md'
                  iconOnly
                  pull={false}
                  touchExpand
                  className='f1-reader-settings-close !h-11 !w-11'
                  onClick={() => setSettingsOpen(false)}
                  aria-label='关闭阅读设置'
                >
                  <X className='h-4 w-4' aria-hidden='true' />
                </ApexButton>
                <div
                  className={cn(
                    'text-base font-semibold',
                    LIBRARY_TEXT,
                    LIBRARY_SERIF
                  )}
                >
                  阅读设置
                </div>
              </div>

              <div className='f1-reader-settings-body space-y-5'>
                <div>
                  <div className={cn('mb-2 text-sm font-medium', LIBRARY_TEXT)}>
                    显示方式
                  </div>
                  <div className='grid grid-cols-2 gap-2'>
                    {READ_MODE_OPTIONS.map((option) => (
                      <ApexButton
                        key={option.value}
                        tone={readMode === option.value ? 'primary' : 'surface'}
                        size='md'
                        pull={false}
                        touchExpand
                        aria-pressed={readMode === option.value}
                        className='w-full !rounded-md'
                        onClick={() => setReadMode(option.value)}
                      >
                        {option.label}
                      </ApexButton>
                    ))}
                  </div>
                </div>

                <div>
                  <div className={cn('mb-2 text-sm font-medium', LIBRARY_TEXT)}>
                    缩放类型
                  </div>
                  <div className='grid grid-cols-2 gap-2'>
                    {SCALE_MODE_OPTIONS.map((option) => (
                      <ApexButton
                        key={option.value}
                        tone={scaleMode === option.value ? 'primary' : 'surface'}
                        size='md'
                        pull={false}
                        touchExpand
                        aria-pressed={scaleMode === option.value}
                        className='w-full !rounded-md'
                        onClick={() => setScaleMode(option.value)}
                      >
                        {option.label}
                      </ApexButton>
                    ))}
                  </div>
                </div>

                <div>
                  <div
                    className={cn(
                      'mb-2 flex items-center justify-between text-sm font-medium',
                      LIBRARY_TEXT
                    )}
                  >
                    <span>图片间隔</span>
                    <span className={cn('text-xs', LIBRARY_MUTED)}>
                      <AnimatedNumber
                        value={Number.isFinite(pageGap) ? pageGap : 0}
                        suffix='px'
                      />
                    </span>
                  </div>
                  <input
                    type='range'
                    aria-label='页间距'
                    min='0'
                    max='48'
                    step='2'
                    value={pageGap}
                    onChange={(e) => setPageGap(Number(e.target.value))}
                    className={READER_SLIDER}
                  />
                  <div className={cn('mt-1 text-xs', LIBRARY_MUTED)}>
                    滚动阅读时，两张图片之间的间隔
                  </div>
                </div>

                <div className='f1-reader-settings-footer flex justify-end'>
                  <ApexButton
                    tone='primary'
                    size='md'
                    pull={false}
                    touchExpand
                    onClick={() => setSettingsOpen(false)}
                  >
                    完成
                  </ApexButton>
                </div>
              </div>
            </m.div>
          </div>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {chapterListOpen ? (
          <div
            key='manga-toc-overlay'
            className='fixed inset-0 z-[var(--z-drawer)]'
          >
            <m.div
              key='manga-toc-scrim'
              className='ptv-modal-scrim absolute inset-0'
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
              exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
              onClick={() => setChapterListOpen(false)}
              aria-hidden='true'
              style={{ touchAction: 'none' }}
            />
            <m.div
              key='manga-toc-drawer'
              ref={chapterDrawerRef}
              role='dialog'
              aria-modal='true'
              aria-label='章节目录'
              tabIndex={-1}
              className='ptv-modal-surface f1-reader-drawer absolute right-0 top-0 z-[1] flex h-screen w-[22rem] max-w-[88vw] flex-col overflow-hidden border-l supports-[height:100dvh]:h-[100dvh]'
              initial={{ x: '100%' }}
              animate={{ x: 0, transition: F1_SPRING.drawer }}
              exit={{ x: '100%', transition: F1_TRANSITIONS.modalExit }}
              drag='x'
              dragDirectionLock
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={{ left: 0.04, right: 0.4 }}
              onDragEnd={(_event, info: PanInfo) => {
                if (info.offset.x > 80 || info.velocity.x > 400) {
                  setChapterListOpen(false);
                }
              }}
              onClick={(event) => event.stopPropagation()}
            >
              <div className='f1-reader-drawer-heading shrink-0 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[calc(1rem+var(--safe-top))]'>
                <h2>章节目录</h2>
                <div className='flex items-center gap-1.5'>
                  <ApexButton
                    tone='surface'
                    size='sm'
                    pull={false}
                    touchExpand
                    aria-pressed={chapterListDesc}
                    icon={<AnimatedSortIcon descending={chapterListDesc} />}
                    iconPosition='start'
                    className='min-h-10 px-3 text-xs'
                    onClick={() => setChapterListDesc((prev) => !prev)}
                  >
                    {chapterListDesc ? '倒序' : '正序'}
                  </ApexButton>
                  <ApexButton
                    tone='surface'
                    size='md'
                    iconOnly
                    pull={false}
                    touchExpand
                    onClick={() => setChapterListOpen(false)}
                    aria-label='关闭章节目录'
                    className='h-10 w-10'
                  >
                    <X className='h-4 w-4' aria-hidden='true' />
                  </ApexButton>
                </div>
              </div>
              <div className='f1-reader-drawer-list min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pr-[max(1rem,env(safe-area-inset-right))]'>
                {orderedChapterList.map((chapter) => {
                  const active = chapter.id === chapterId;
                  return (
                    <Link
                      key={chapter.id}
                      ref={active ? activeChapterRef : null}
                      href={buildChapterHref(chapter)}
                      title={chapter.name}
                      draggable={false}
                      aria-current={active ? 'location' : undefined}
                      className={cn(
                        'group relative block px-4 py-3 text-sm transition-colors duration-200',
                        LIBRARY_FOCUS,
                        active
                          ? cn('rounded-md border', LIBRARY_ROW_ACTIVE)
                          : cn(
                              LIBRARY_ROW,
                              'hover:border-library-ochre dark:hover:border-library-night-ochre'
                            )
                      )}
                      onClick={() => setChapterListOpen(false)}
                    >
                      <span className='block truncate'>{chapter.name}</span>
                    </Link>
                  );
                })}
              </div>
            </m.div>
          </div>
        ) : null}
      </AnimatePresence>

      <div
        className='f1-comic-stage relative min-h-[calc(100vh-5rem)] supports-[height:100dvh]:min-h-[calc(100dvh-5rem)] select-none pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] py-3 sm:px-3'
        onClick={handleReaderClick}
      >
        <AnimatePresence>
          {showChapterComplete ? (
            <div
              key='manga-chapter-complete-overlay'
              className='fixed inset-0 z-[var(--z-modal)] flex items-center justify-center px-4 py-4'
            >
              <m.div
                key='manga-chapter-complete-scrim'
                className='ptv-modal-scrim absolute inset-0'
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                onClick={(event) => {
                  event.stopPropagation();
                  setShowChapterComplete(false);
                }}
                aria-hidden='true'
                style={{ touchAction: 'none' }}
              />
              <m.div
                key='manga-chapter-complete-dialog'
                ref={chapterCompleteRef}
                role='dialog'
                aria-modal='true'
                aria-label='章节阅读完毕'
                tabIndex={-1}
                className={cn(
                  READER_SHEET,
                  'ptv-modal-surface relative z-[1] max-h-[calc(100dvh-2rem)] w-full max-w-sm overflow-y-auto overscroll-contain p-6 text-center'
                )}
                initial={{ opacity: 0, y: 12 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: F1_TRANSITIONS.modalEnter,
                }}
                exit={{
                  opacity: 0,
                  y: 8,
                  transition: F1_TRANSITIONS.modalExit,
                }}
                onClick={(event) => event.stopPropagation()}
              >
                <div
                  className={cn(
                    'text-lg font-semibold',
                    LIBRARY_TEXT,
                    LIBRARY_SERIF
                  )}
                >
                  {chapterName} 阅读完毕
                </div>
                <div className={cn('mt-2 text-sm', LIBRARY_MUTED)}>
                  {nextChapter
                    ? '当前章节已读完，可继续阅读下一话'
                    : '当前章节已读完'}
                </div>
                <div className='mt-6 flex flex-col gap-3'>
                  {nextChapter ? (
                    <ApexButton
                      tone='primary'
                      size='lg'
                      pull={false}
                      touchExpand
                      asChild
                      className='w-full'
                    >
                      <Link href={buildChapterHref(nextChapter)}>
                        下一话：{nextChapter.name}
                      </Link>
                    </ApexButton>
                  ) : null}
                  <ApexButton
                    tone='surface'
                    size='lg'
                    pull={false}
                    touchExpand
                    className='w-full'
                    onClick={() => setShowChapterComplete(false)}
                  >
                    关闭
                  </ApexButton>
                </div>
              </m.div>
            </div>
          ) : null}
        </AnimatePresence>

        <AnimatePresence>
          {jumpDialogOpen ? (
            <div
              key='manga-jump-overlay'
              ref={jumpViewportRef}
              className='f1-comic-jump-overlay fixed inset-0 z-[var(--z-modal)] flex items-center justify-center px-4 py-4'
            >
              <m.div
                key='manga-jump-scrim'
                className='ptv-modal-scrim absolute inset-0'
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                onClick={(event) => {
                  event.stopPropagation();
                  setJumpDialogOpen(false);
                }}
                aria-hidden='true'
                style={{ touchAction: 'none' }}
              />
              <m.form
                key='manga-jump-dialog'
                ref={jumpDialogRef}
                role='dialog'
                aria-modal='true'
                aria-label='跳转到指定页'
                tabIndex={-1}
                className={cn(
                  READER_SHEET,
                  'ptv-modal-surface relative z-[1] max-h-[calc(100dvh-2rem)] w-full max-w-xs overflow-y-auto overscroll-contain p-6'
                )}
                initial={{ opacity: 0, y: 12 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: F1_TRANSITIONS.modalEnter,
                }}
                exit={{
                  opacity: 0,
                  y: 8,
                  transition: F1_TRANSITIONS.modalExit,
                }}
                onClick={(event) => event.stopPropagation()}
                onSubmit={(event) => {
                  event.preventDefault();
                  submitJump();
                }}
              >
                <div
                  className={cn(
                    'text-base font-semibold',
                    LIBRARY_TEXT,
                    LIBRARY_SERIF
                  )}
                >
                  跳转到指定页
                </div>
                <div className={cn('mt-1 text-xs', LIBRARY_MUTED)}>
                  共{' '}
                  <AnimatedNumber
                    value={Number.isFinite(pages.length) ? pages.length : 0}
                  />{' '}
                  页
                </div>
                <input
                  autoFocus
                  aria-label='跳转到指定页'
                  type='number'
                  inputMode='numeric'
                  min={1}
                  max={pages.length}
                  value={jumpValue}
                  onChange={(event) => setJumpValue(event.target.value)}
                  className={cn(LIBRARY_FIELD, 'mt-4 px-3 py-2')}
                />
                <div className='mt-5 flex gap-3'>
                  <ApexButton
                    tone='surface'
                    size='md'
                    pull={false}
                    touchExpand
                    className='flex-1'
                    onClick={() => setJumpDialogOpen(false)}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    type='submit'
                    tone='primary'
                    size='md'
                    pull={false}
                    touchExpand
                    className='flex-1'
                  >
                    跳转
                  </ApexButton>
                </div>
              </m.form>
            </div>
          ) : null}
        </AnimatePresence>

        <div
          aria-hidden='true'
          className={`fixed right-[max(0.75rem,env(safe-area-inset-right))] top-1/2 z-20 h-40 w-1 -translate-y-1/2 overflow-hidden rounded-full bg-library-edge/80 transition-opacity duration-200 dark:bg-library-night-edge/80 ${
            controlsVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
        >
          <div
            className='absolute bottom-0 left-0 h-full w-full origin-bottom rounded-full bg-library-ochre dark:bg-library-night-ochre'
            style={{ transform: `scaleY(${Math.min(Math.max(progress, 0), 100) / 100})` }}
          />
        </div>

        {pages.length > 0 && (
          <div
            className={cn(
              'f1-comic-page-hud-wrap fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-20 -translate-x-1/2 transition-opacity duration-200',
              controlsVisible ? 'pointer-events-none opacity-0' : 'opacity-100'
            )}
          >
            <ApexButton
              ref={pageHudRef}
              tone='media'
              size='sm'
              pull={false}
              touchExpand
              aria-label={`当前第 ${Math.min(activePage + 1, pages.length)} 页，共 ${pages.length} 页，点击跳转`}
              aria-hidden={controlsVisible}
              tabIndex={controlsVisible || pages.length <= 1 ? -1 : undefined}
              onClick={(event) => {
                event.stopPropagation();
                openJumpDialog();
              }}
              className={cn(
                'f1-comic-page-hud h-8 px-3 text-xs font-medium tabular-nums',
                pages.length > 1 ? 'cursor-pointer' : 'pointer-events-none'
              )}
            >
              <NumberFlowGroup>
                <span className='inline-flex items-center'>
                  <AnimatedNumber
                    value={
                      Number.isFinite(activePage) &&
                      Number.isFinite(pages.length)
                        ? Math.min(activePage + 1, pages.length)
                        : 0
                    }
                  />
                  <span>/</span>
                  <AnimatedNumber
                    value={Number.isFinite(pages.length) ? pages.length : 0}
                  />
                </span>
              </NumberFlowGroup>
            </ApexButton>
          </div>
        )}

        {error && (
          <div
            className='flex min-h-[60vh] items-center justify-center px-4'
            onClick={(event) => event.stopPropagation()}
          >
            <div
              role='alert'
              className={cn(
                READER_SHEET,
                'w-full max-w-md px-6 py-6 text-center shadow-sm'
              )}
            >
              <AlertCircle
                className='mx-auto h-7 w-7 text-red-500 dark:text-red-400'
                aria-hidden='true'
              />
              <h2 className={cn('mt-3 text-base font-semibold', LIBRARY_TEXT)}>
                暂时无法加载漫画页面
              </h2>
              <p className='mt-1.5 text-sm text-red-600 dark:text-red-400'>
                {error}
              </p>
              <div className='mt-5 flex flex-wrap items-center justify-center gap-2.5'>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  touchExpand
                  icon={<RefreshCw className='h-4 w-4' aria-hidden='true' />}
                  iconPosition='start'
                  onClick={() => {
                    setError('');
                    setReloadNonce((prev) => prev + 1);
                  }}
                >
                  重新加载
                </ApexButton>
                {mangaDetail?.chapters?.length ? (
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    touchExpand
                    icon={<List className='h-4 w-4' aria-hidden='true' />}
                    iconPosition='start'
                    onClick={() => {
                      captureOverlayTrigger();
                      setChapterListOpen(true);
                      setSettingsOpen(false);
                    }}
                  >
                    返回目录
                  </ApexButton>
                ) : null}
                <ApexButton
                  tone='surface'
                  size='md'
                  pull={false}
                  touchExpand
                  asChild
                >
                  <Link href={buildDetailHref()}>返回漫画详情</Link>
                </ApexButton>
              </div>
            </div>
          </div>
        )}
        {!error && pagesLoading && <MangaReadSkeleton readMode={readMode} pageGap={pageGap} />}
        {!error && !pagesLoading && pages.length === 0 && (
          <div
            className='flex min-h-[60vh] items-center justify-center px-4'
            onClick={(event) => event.stopPropagation()}
          >
            <div
              className={cn(
                READER_SHEET,
                'w-full max-w-md border-dashed px-6 py-6 text-center shadow-sm'
              )}
            >
              <BookOpen
                className='mx-auto h-7 w-7 text-library-ochre dark:text-library-night-ochre'
                aria-hidden='true'
              />
              <p className={cn('mt-3 text-sm font-medium', LIBRARY_MUTED)}>
                此章节暂无页面。
              </p>
              <div className='mt-5 flex flex-wrap items-center justify-center gap-2.5'>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  touchExpand
                  icon={<RefreshCw className='h-4 w-4' aria-hidden='true' />}
                  iconPosition='start'
                  onClick={() => setReloadNonce((prev) => prev + 1)}
                >
                  重新加载
                </ApexButton>
                {mangaDetail?.chapters?.length ? (
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    touchExpand
                    icon={<List className='h-4 w-4' aria-hidden='true' />}
                    iconPosition='start'
                    onClick={() => {
                      captureOverlayTrigger();
                      setChapterListOpen(true);
                      setSettingsOpen(false);
                    }}
                  >
                    返回目录
                  </ApexButton>
                ) : null}
                <ApexButton
                  tone='surface'
                  size='md'
                  pull={false}
                  touchExpand
                  asChild
                >
                  <Link href={buildDetailHref()}>返回漫画详情</Link>
                </ApexButton>
              </div>
            </div>
          </div>
        )}

        {pages.length === 0 ? (
          null
        ) : readMode === 'vertical' ? (
          <div className='flex flex-col' style={{ gap: `${pageGap}px` }}>
            {pages.map((page, index) => (
              <div
                key={`${page}-${index}`}
                ref={(node) => {
                  verticalPageRefs.current[index] = node;
                }}
                data-index={index}
                className={cn(
                  'scroll-mt-[calc(3.5rem+var(--safe-top))] overflow-hidden shadow-sm sm:scroll-mt-[calc(4rem+var(--safe-top))]',
                  READER_CANVAS
                )}
              >
                <ProxyImage
                  originalSrc={page}
                  alt={`${chapterName}-${index + 1}`}
                  className={imageClassName}
                  loading={getImageLoadingStrategy(index)}
                  onLoad={handleVerticalImageLoad}
                />
              </div>
            ))}
            <ChapterEndActions
              nextHref={nextChapter ? buildChapterHref(nextChapter) : null}
              nextName={nextChapter?.name || ''}
              detailHref={buildDetailHref()}
              className='px-4 py-8'
            />
          </div>
        ) : readMode === 'horizontal' ? (
          <div
            ref={horizontalContainerRef}
            className='flex min-h-[calc(100vh-8rem)] supports-[height:100dvh]:min-h-[calc(100dvh-8rem)] snap-x snap-mandatory overflow-x-auto overflow-y-hidden scrollbar-hide'
            style={{ gap: `${pageGap}px` }}
          >
            {pages.map((page, index) => (
                <div key={`${page}-${index}`} className='flex min-w-full snap-center items-center justify-center px-1'>
                  <div className={cn('w-full overflow-hidden shadow-sm', READER_CANVAS)}>
                  <ProxyImage
                    originalSrc={page}
                    alt={`${chapterName}-${index + 1}`}
                    className={imageClassName}
                    loading={getImageLoadingStrategy(index)}
                  />
                </div>
              </div>
            ))}
            <div className='flex min-w-full snap-center items-center justify-center px-1'>
              <ChapterEndActions
                nextHref={nextChapter ? buildChapterHref(nextChapter) : null}
                nextName={nextChapter?.name || ''}
                detailHref={buildDetailHref()}
                className='w-full'
              />
            </div>
          </div>
        ) : (
          <div className='flex min-h-[calc(100vh-8rem)] supports-[height:100dvh]:min-h-[calc(100dvh-8rem)] items-center justify-center'>
            <div className={`grid w-full max-w-6xl ${readMode === 'double' ? 'md:grid-cols-2' : 'grid-cols-1'}`} style={{ gap: `${pageGap}px` }}>
              {pagedItems.map((page, index) => (
                <div
                  key={`${page}-${index}`}
                  className={cn('overflow-hidden shadow-sm', READER_CANVAS)}
                >
                  <ProxyImage
                    originalSrc={page}
                    alt={`${chapterName}-${activePage + index + 1}`}
                    className={imageClassName}
                    loading='eager'
                  />
                </div>
              ))}
              {readMode === 'double' && pagedItems.length === 1 && (
                <div className='hidden md:block' />
              )}
            </div>
          </div>
        )}
      </div>

      <nav
        ref={modeBarRef}
        className='f1-comic-mode-bar'
        aria-label='阅读模式'
        data-visible={String(showModeBar)}
        aria-hidden={!showModeBar}
      >
        {READ_MODE_OPTIONS.map((option) => {
          const active = readMode === option.value;
          return (
            <button
              key={option.value}
              type='button'
              data-glass-host={active ? '' : undefined}
              tabIndex={showModeBar ? undefined : -1}
              aria-pressed={active}
              className='relative'
              onClick={() => setReadMode(option.value)}
            >
              {active && <GlassLayer material='tinted' pull={false} />}
              <span className='relative z-[1]'>{option.label}</span>
            </button>
          );
        })}
      </nav>
      <nav
        ref={controlsBarRef}
        className='f1-comic-controls'
        aria-label='漫画阅读工具栏'
        data-visible={String(showControlsBar)}
        aria-hidden={!showControlsBar}
      >
        <ApexButton
          tone='surface'
          size='sm'
          pull={false}
          touchExpand
          tabIndex={showControlsBar ? undefined : -1}
          onClick={() => {
            captureOverlayTrigger();
            setChapterListOpen(true);
            setSettingsOpen(false);
          }}
          aria-label='打开章节目录'
          icon={<List size={19} aria-hidden='true' />}
          iconPosition='start'
          className='!rounded-lg'
        >
          <span className='f1-comic-control-label'>目录</span>
        </ApexButton>
        <ApexButton
          tone='surface'
          size='sm'
          pull={false}
          touchExpand
          tabIndex={showControlsBar ? undefined : -1}
          onClick={goPrev}
          aria-label='上一页'
          icon={<ChevronLeft size={20} aria-hidden='true' />}
          iconPosition='start'
          className='!rounded-lg'
        >
          <span className='f1-comic-control-label'>上一页</span>
        </ApexButton>
        <button type='button' tabIndex={showControlsBar ? undefined : -1} className='f1-comic-progress' onClick={openJumpDialog} aria-label={`跳转页面，当前第 ${activePage + 1} 页，共 ${pages.length} 页`}>
          <span className='f1-comic-progress-track'><span style={{ width: `${progress}%` }} /></span>
          <NumberFlowGroup>
            <span className='inline-flex items-center gap-0.5'>
              <AnimatedNumber
                value={
                  Number.isFinite(activePage) && Number.isFinite(pages.length)
                    ? Math.min(activePage + 1, pages.length)
                    : 0
                }
              />
              <span>/</span>
              <AnimatedNumber
                value={Number.isFinite(pages.length) ? pages.length : 0}
              />
            </span>
          </NumberFlowGroup>
        </button>
        <ApexButton
          tone='surface'
          size='sm'
          pull={false}
          touchExpand
          tabIndex={showControlsBar ? undefined : -1}
          onClick={goNext}
          aria-label='下一页'
          icon={<ChevronRight size={20} aria-hidden='true' />}
          iconPosition='start'
          className='!rounded-lg'
        >
          <span className='f1-comic-control-label'>下一页</span>
        </ApexButton>
        <ApexButton
          tone='surface'
          size='sm'
          pull={false}
          touchExpand
          tabIndex={showControlsBar ? undefined : -1}
          onClick={() => {
            captureOverlayTrigger();
            setSettingsOpen(true);
            setChapterListOpen(false);
          }}
          aria-label='打开阅读设置'
          icon={<AnimatedSettingsIcon open={settingsOpen} size={19} />}
          iconPosition='start'
          className='!rounded-lg'
        >
          <span className='f1-comic-control-label'>设置</span>
        </ApexButton>
      </nav>

      <Link
        href={buildDetailHref()}
        className='sr-only'
      >
        返回详情
      </Link>
    </div>
  );
}
