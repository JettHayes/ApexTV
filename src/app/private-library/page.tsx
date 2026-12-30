/* eslint-disable @typescript-eslint/no-explicit-any, no-console */

'use client';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';

import {
  ArrowDownWideNarrow,
  ArrowLeft,
  ArrowUpNarrowWide,
  ChevronDown,
  Film,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { getFilterPopoverStyle } from '@/lib/filterPopover';
import { base58Encode } from '@/lib/utils';

import CapsuleSwitch from '@/components/CapsuleSwitch';
import PageLayout from '@/components/PageLayout';
import { ApexButton } from '@/components/ui/ApexButton';
import VideoCard from '@/components/VideoCard';

type LibrarySourceType = 'openlist' | 'emby' | 'xiaoya' | `emby:${string}` | `emby_${string}`;

interface EmbySourceOption {
  key: string;
  name: string;
}

interface Video {
  id: string;
  folder?: string;
  tmdbId?: number;
  title: string;
  poster: string;
  releaseDate?: string;
  year?: string;
  overview?: string;
  voteAverage?: number;
  rating?: number;
  mediaType: 'movie' | 'tv';
}

interface EmbyView {
  id: string;
  name: string;
  type: string;
}

export default function PrivateLibraryPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  // 获取运行时配置
  const runtimeConfig = useMemo(() => {
    if (typeof window !== 'undefined' && (window as any).RUNTIME_CONFIG) {
      return (window as any).RUNTIME_CONFIG;
    }
    return { OPENLIST_ENABLED: false, EMBY_ENABLED: false, XIAOYA_ENABLED: false };
  }, []);

  // 解析URL中的source参数（支持 emby:emby1 格式）
  const parseSourceParam = (sourceParam: string | null): { sourceType: LibrarySourceType; embyKey?: string } => {
    if (!sourceParam) return { sourceType: 'openlist' };

    if (sourceParam.includes(':')) {
      const [type, key] = sourceParam.split(':');
      return { sourceType: type as LibrarySourceType, embyKey: key };
    }

    return { sourceType: sourceParam as LibrarySourceType };
  };

  const [sourceType, setSourceType] = useState<LibrarySourceType>('openlist');
  const [embyKey, setEmbyKey] = useState<string | undefined>();
  const [embySourceOptions, setEmbySourceOptions] = useState<EmbySourceOption[]>([]);
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [embyViews, setEmbyViews] = useState<EmbyView[]>([]);
  const [selectedView, setSelectedView] = useState<string>('all');
  const [loadingViews, setLoadingViews] = useState(false);
  // Emby排序状态
  const [sortBy, setSortBy] = useState<string>('SortName');
  const [sortOrder, setSortOrder] = useState<'Ascending' | 'Descending'>('Ascending');
  const [showSortDropdown, setShowSortDropdown] = useState(false);
  const [sortDropdownPosition, setSortDropdownPosition] = useState<React.CSSProperties>({});
  const sortButtonRef = useRef<HTMLButtonElement | null>(null);
  const sortDropdownRef = useRef<HTMLDivElement | null>(null);
  // 小雅相关状态
  const [xiaoyaPath, setXiaoyaPath] = useState<string>('/');
  const [xiaoyaFolders, setXiaoyaFolders] = useState<Array<{ name: string; path: string }>>([]);
  const [xiaoyaFiles, setXiaoyaFiles] = useState<Array<{ name: string; path: string }>>([]);
  const [xiaoyaSearchKeyword, setXiaoyaSearchKeyword] = useState<string>('');
  const [xiaoyaSearchResults, setXiaoyaSearchResults] = useState<Array<{ name: string; path: string }>>([]);
  const [xiaoyaViewMode, setXiaoyaViewMode] = useState<'grid' | 'list'>('grid');
  const xiaoyaBreadcrumbRef = useRef<HTMLDivElement>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  // OpenList 分类筛选（PathMeta 完全匹配后的 category）
  const [openlistCategory, setOpenlistCategory] = useState<string>('all');
  const [openlistCategories, setOpenlistCategories] = useState<string[]>([]);
  const [librarySearchInput, setLibrarySearchInput] = useState(searchParams.get('q') || '');
  const [librarySearchQuery, setLibrarySearchQuery] = useState(searchParams.get('q')?.trim() || '');
  const [retryIndex, setRetryIndex] = useState(0);
  const [libraryTotal, setLibraryTotal] = useState<number | null>(null);
  const librarySearchInputRef = useRef<HTMLInputElement>(null);
  const isComposingSearchRef = useRef(false);
  const pageSize = 100;
  const observerTarget = useRef<HTMLDivElement>(null);
  const isFetchingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const dragRef = useRef<{ startX: number; scrollLeft: number; moved: boolean } | null>(null);
  const isInitializedRef = useRef(false);
  const hasRestoredViewRef = useRef(false);

  const applyLibrarySearch = useCallback((value: string) => {
    const query = value.trim();
    if (query === librarySearchQuery) return;
    abortControllerRef.current?.abort();
    isFetchingRef.current = false;
    setPage(1);
    setVideos([]);
    setHasMore(true);
    setError('');
    setLoading(true);
    setLoadingMore(false);
    setLibraryTotal(null);
    setLibrarySearchQuery(query);
  }, [librarySearchQuery]);

  const clearLibrarySearch = () => {
    setLibrarySearchInput('');
    applyLibrarySearch('');
    librarySearchInputRef.current?.focus();
  };

  // 客户端挂载标记
  useEffect(() => {
    setMounted(true);
  }, []);

  // 小雅深层目录：路径变化或视口变更时优先滚动到末级目录，长路径仅在自身横滚
  useEffect(() => {
    if (sourceType !== 'xiaoya') return;
    const syncBreadcrumbEnd = () => {
      const el = xiaoyaBreadcrumbRef.current;
      if (!el) return;
      if (el.scrollWidth > el.clientWidth) {
        el.scrollLeft = el.scrollWidth - el.clientWidth;
      }
    };
    const rafId = window.requestAnimationFrame(syncBreadcrumbEnd);
    window.addEventListener('resize', syncBreadcrumbEnd);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncBreadcrumbEnd);
    };
  }, [sourceType, xiaoyaPath, xiaoyaSearchResults.length]);

  useEffect(() => {
    if (mounted && !runtimeConfig.PRIVATE_LIBRARY_ENABLED) {
      router.replace('/');
    }
  }, [mounted, router, runtimeConfig]);

  // 小雅搜索处理函数
  const handleXiaoyaSearch = async () => {
    if (!xiaoyaSearchKeyword.trim()) return;

    setIsSearching(true);
    try {
      const response = await fetch(`/api/xiaoya/search?keyword=${encodeURIComponent(xiaoyaSearchKeyword)}`);
      const data = await readJsonResponse<any>(response, '搜索');
      if (data.error) {
        setError(formatAppError(new Error(data.error), '获取媒体数据'));
        setXiaoyaSearchResults([]);
      } else {
        setXiaoyaSearchResults(data.videos || []);
      }
    } catch (err) {
      reportAppError(err, '搜索');
      setError(formatAppError(err, '搜索'));
      setXiaoyaSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  // 从URL初始化状态，并检查配置自动跳转
  useEffect(() => {
    const urlSourceParam = searchParams.get('source');

    // 解析source参数
    const parsed = parseSourceParam(urlSourceParam);

    // 如果 OpenList 未配置但 Emby 已配置，强制使用 Emby
    if (!runtimeConfig.OPENLIST_ENABLED && runtimeConfig.EMBY_ENABLED) {
      setSourceType('emby');
    } else if (parsed.sourceType) {
      setSourceType(parsed.sourceType);
      if (parsed.embyKey) {
        setEmbyKey(parsed.embyKey);
      }
    }

    isInitializedRef.current = true;
  }, [searchParams, runtimeConfig]);

  // 获取Emby源列表
  useEffect(() => {
    const fetchEmbySources = async () => {
      try {
        const response = await fetch('/api/emby/sources');
        if (response.ok) {
          const data = await response.json();
          setEmbySourceOptions(data.sources || []);

          // 如果没有设置embyKey，使用第一个源
          if (!embyKey && data.sources && data.sources.length > 0) {
            setEmbyKey(data.sources[0].key);
          }
        }
      } catch (error) {
        console.error('获取Emby源列表失败:', error);
      }
    };

    if (sourceType === 'emby') {
      fetchEmbySources();
    }
  }, [sourceType]);

  // 更新URL参数
  useEffect(() => {
    if (!isInitializedRef.current) return;

    const params = new URLSearchParams();

    // 构建source参数
    if (sourceType === 'emby' && embyKey && embySourceOptions.length > 1) {
      params.set('source', `emby:${embyKey}`);
    } else {
      params.set('source', sourceType);
    }

    if (sourceType === 'emby' && selectedView !== 'all') {
      params.set('view', selectedView);
    }

    if (librarySearchQuery) params.set('q', librarySearchQuery);

    router.replace(`/private-library?${params.toString()}`, { scroll: false });
  }, [sourceType, embyKey, selectedView, router, embySourceOptions.length, librarySearchQuery]);

  // 切换源类型时重置所有状态（但不在初始化时执行）
  useEffect(() => {
    if (!isInitializedRef.current) return;

    setPage(1);
    setVideos([]);
    setHasMore(true);
    setError('');
    setSelectedView('all');
    setOpenlistCategory('all');
    setMobileFiltersOpen(false);
    setLoading(false);
    setLoadingMore(false);
    isFetchingRef.current = false;
  }, [sourceType, embyKey]);

  // 切换分类时重置状态（但不在初始化时执行）
  useEffect(() => {
    if (!isInitializedRef.current) return;

    setPage(1);
    setVideos([]);
    setHasMore(true);
    setError('');
    setLoading(false);
    setLoadingMore(false);
    isFetchingRef.current = false;
  }, [selectedView]);

  // 切换 OpenList 分类时重置状态
  useEffect(() => {
    if (!isInitializedRef.current) return;
    if (sourceType !== 'openlist') return;

    setPage(1);
    setVideos([]);
    setHasMore(true);
    setError('');
    setLoading(false);
    setLoadingMore(false);
    isFetchingRef.current = false;
  }, [openlistCategory, sourceType]);

  // 切换排序时重置状态（但不在初始化时执行）
  useEffect(() => {
    if (!isInitializedRef.current) return;
    if (sourceType !== 'emby') return;

    setPage(1);
    setVideos([]);
    setHasMore(true);
    setError('');
    setLoading(false);
    setLoadingMore(false);
    isFetchingRef.current = false;
  }, [sortBy, sortOrder, sourceType]);

  // 获取 Emby 媒体库列表
  useEffect(() => {
    if (sourceType !== 'emby' || !embyKey) return;

    const fetchEmbyViews = async () => {
      setLoadingViews(true);
      try {
        const params = new URLSearchParams({ embyKey });
        const response = await fetch(`/api/emby/views?${params.toString()}`);
        const data = await response.json();

        if (data.error) {
          console.error('获取 Emby 媒体库列表失败:', data.error);
          setEmbyViews([]);
        } else {
          setEmbyViews(data.views || []);

          // 分类加载完成后，检查URL中是否有view参数（只在第一次加载时恢复）
          if (!hasRestoredViewRef.current) {
            const urlView = searchParams.get('view');
            if (urlView && data.views && data.views.length > 0) {
              // 检查该view是否存在于分类列表中
              const viewExists = data.views.some((v: EmbyView) => v.id === urlView);
              if (viewExists) {
                setSelectedView(urlView);
              }
            }
            hasRestoredViewRef.current = true;
          }
        }
      } catch (err) {
        console.error('获取 Emby 媒体库列表失败:', err);
        setEmbyViews([]);
      } finally {
        setLoadingViews(false);
      }
    };

    fetchEmbyViews();
  }, [sourceType, embyKey]);

  // 触屏保留原生横滚，鼠标拖动越过阈值后不触发分类切换。
  const categoryScrollProps = {
    className: 'f1-library-track overflow-x-auto scrollbar-hide cursor-grab active:cursor-grabbing',
    onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
      dragRef.current = event.pointerType === 'mouse' && event.button === 0
        ? { startX: event.clientX, scrollLeft: event.currentTarget.scrollLeft, moved: false }
        : null;
    },
    onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
      const drag = dragRef.current;
      if (!drag || event.buttons !== 1 || event.pointerType !== 'mouse') return;
      const delta = event.clientX - drag.startX;
      if (!drag.moved && Math.abs(delta) < 6) return;
      if (event.currentTarget.scrollWidth <= event.currentTarget.clientWidth) return;
      drag.moved = true;
      event.currentTarget.scrollLeft = drag.scrollLeft - delta * 2;
    },
    onClickCapture(event: React.MouseEvent<HTMLDivElement>) {
      if (dragRef.current?.moved && event.detail > 0) {
        event.preventDefault();
        event.stopPropagation();
      }
      dragRef.current = null;
    },
  };

  // 排序相关函数
  const sortOptions = [
    { label: '名称', value: 'SortName' },
    { label: '加入时间', value: 'DateCreated' },
    { label: '发行日期', value: 'PremiereDate' },
    { label: '年份', value: 'ProductionYear' },
    { label: '评分', value: 'CommunityRating' },
  ];

  const getSortDisplayText = () => {
    const option = sortOptions.find((opt) => opt.value === sortBy);
    return option?.label || '排序';
  };

  const isDefaultSort = () => {
    return sortBy === 'SortName' && sortOrder === 'Ascending';
  };

  const calculateSortDropdownPosition = useCallback(() => {
    const button = sortButtonRef.current;
    if (button) {
      setSortDropdownPosition(getFilterPopoverStyle(button, { width: 200, tabletWidth: 240, gap: 4 }));
    }
  }, []);

  const handleSortButtonClick = () => {
    if (!showSortDropdown) calculateSortDropdownPosition();
    setShowSortDropdown(!showSortDropdown);
  };

  const handleSortOptionSelect = (value: string) => {
    setSortBy(value);
    setShowSortDropdown(false);
    sortButtonRef.current?.focus({ preventScroll: true });
  };

  const toggleSortOrder = () => {
    setSortOrder(sortOrder === 'Ascending' ? 'Descending' : 'Ascending');
  };

  useEffect(() => {
    if (!showSortDropdown) return;
    const panel = sortDropdownRef.current;
    const button = sortButtonRef.current;
    if (!panel || !button) return;
    const selected = panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    selected?.focus({ preventScroll: true });
    selected?.scrollIntoView({ block: 'nearest' });

    const closeIfOutside = (event: Event) => {
      if (event.target instanceof Node && (panel.contains(event.target) || button.contains(event.target))) return;
      setShowSortDropdown(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setShowSortDropdown(false);
      button.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', closeIfOutside);
    document.addEventListener('focusin', closeIfOutside);
    document.addEventListener('keydown', onEscape);
    document.addEventListener('scroll', closeIfOutside, true);
    window.addEventListener('resize', calculateSortDropdownPosition);
    window.visualViewport?.addEventListener('resize', calculateSortDropdownPosition);
    window.visualViewport?.addEventListener('scroll', calculateSortDropdownPosition);
    return () => {
      document.removeEventListener('pointerdown', closeIfOutside);
      document.removeEventListener('focusin', closeIfOutside);
      document.removeEventListener('keydown', onEscape);
      document.removeEventListener('scroll', closeIfOutside, true);
      window.removeEventListener('resize', calculateSortDropdownPosition);
      window.visualViewport?.removeEventListener('resize', calculateSortDropdownPosition);
      window.visualViewport?.removeEventListener('scroll', calculateSortDropdownPosition);
    };
  }, [showSortDropdown, calculateSortDropdownPosition]);

  // 加载数据的函数
  useEffect(() => {
    const fetchVideos = async () => {
      const isInitial = page === 1;

      // 取消之前的请求
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      // 如果选择了 openlist 但未配置，不发起请求
      if (sourceType === 'openlist' && !runtimeConfig.OPENLIST_ENABLED) {
        setLoading(false);
        return;
      }

      // 如果选择了 emby 但未配置或没有embyKey，不发起请求
      if (sourceType === 'emby' && (!runtimeConfig.EMBY_ENABLED || !embyKey)) {
        setLoading(false);
        return;
      }

      // 如果选择了 xiaoya 但未配置，不发起请求
      if (sourceType === 'xiaoya' && !runtimeConfig.XIAOYA_ENABLED) {
        setLoading(false);
        return;
      }

      // 创建新的 AbortController
      const abortController = new AbortController();
      abortControllerRef.current = abortController;
      isFetchingRef.current = true;

      try {
        if (isInitial) {
          setLoading(true);
        } else {
          setLoadingMore(true);
        }
        setError('');

        const endpoint = sourceType === 'openlist'
          ? `/api/openlist/list?page=${page}&pageSize=${pageSize}&q=${encodeURIComponent(librarySearchQuery)}${
              openlistCategory && openlistCategory !== 'all'
                ? `&category=${encodeURIComponent(openlistCategory)}`
                : ''
            }`
          : sourceType === 'xiaoya'
          ? `/api/xiaoya/browse?path=${encodeURIComponent(xiaoyaPath)}`
          : `/api/emby/list?page=${page}&pageSize=${pageSize}&q=${encodeURIComponent(librarySearchQuery)}${selectedView !== 'all' ? `&parentId=${selectedView}` : ''}&embyKey=${embyKey}&sortBy=${sortBy}&sortOrder=${sortOrder}`;

        const response = await fetch(endpoint, { signal: abortController.signal });

        const data = await readJsonResponse<any>(response, '获取视频列表');
        if (abortController.signal.aborted || abortControllerRef.current !== abortController) return;

        if (data.error) {
          setError(formatAppError(new Error(data.error), '获取媒体数据'));
          if (isInitial) {
            setVideos([]);
          }
        } else {
          // 小雅返回的是文件夹和文件列表
          if (sourceType === 'xiaoya') {
            setXiaoyaFolders(data.folders || []);
            setXiaoyaFiles(data.files || []);
            setVideos([]); // 小雅不使用 videos 状态
            setHasMore(false); // 小雅不需要分页
          } else {
            if (sourceType === 'openlist' && Array.isArray(data.categories)) {
              setOpenlistCategories(data.categories);
            }

            setLibraryTotal(typeof data.total === 'number' ? data.total : null);
            const newVideos = data.list || [];

            if (isInitial) {
              setVideos(newVideos);
            } else {
              setVideos((prev) => Array.from(new Map([...prev, ...newVideos].map((video: Video) => [video.id, video])).values()));
            }

            // 检查是否还有更多数据
            const currentPage = data.page || page;
            const totalPages = data.totalPages || 1;
            const hasMoreData = currentPage < totalPages;
            setHasMore(hasMoreData);
          }
        }
      } catch (err: any) {
        // 忽略取消请求的错误
        if (err.name === 'AbortError' || abortController.signal.aborted) {
          return;
        }
        reportAppError(err, '获取视频列表');
        setError(formatAppError(err, '获取视频列表'));
        if (isInitial) {
          setVideos([]);
        }
      } finally {
        // 只有当这个请求没有被取消时才更新状态
        if (!abortController.signal.aborted) {
          if (isInitial) {
            setLoading(false);
          } else {
            setLoadingMore(false);
          }
          isFetchingRef.current = false;
        }
      }
    };

    fetchVideos();

    // 清理函数：组件卸载时取消请求
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [sourceType, embyKey, page, selectedView, xiaoyaPath, runtimeConfig, sortBy, sortOrder, openlistCategory, librarySearchQuery, retryIndex]);

  const handleVideoClick = (video: Video) => {
    // 构建source参数
    let sourceParam = sourceType;
    if (sourceType === 'emby' && embyKey && embySourceOptions.length > 1) {
      sourceParam = `emby:${embyKey}`;
    }

    // 跳转到播放页面
    router.push(`/play?source=${sourceParam}&id=${encodeURIComponent(video.id)}`);
  };

  // 使用 Intersection Observer 监听滚动
  useEffect(() => {
    if (!observerTarget.current) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];

        // 当目标元素可见且还有更多数据且没有正在加载时，加载下一页
        if (entry.isIntersecting && hasMore && !error && !loadingMore && !loading && !isFetchingRef.current) {
          setPage((prev) => prev + 1);
        }
      },
      { threshold: 0.1, rootMargin: '100px' }
    );

    const currentTarget = observerTarget.current;
    observer.observe(currentTarget);

    return () => {
      if (currentTarget) {
        observer.unobserve(currentTarget);
      }
    };
  }, [hasMore, loadingMore, loading, page, error]);

  const hasSecondaryFilters =
    (sourceType === 'openlist' && openlistCategories.length > 0) ||
    sourceType === 'emby';

  const mobileFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (sourceType === 'openlist') {
      parts.push(openlistCategory === 'all' ? '全部分类' : openlistCategory);
    } else if (sourceType === 'emby') {
      if (embySourceOptions.length > 1) {
        const curServer = embySourceOptions.find((o) => o.key === embyKey)?.name;
        if (curServer) parts.push(curServer);
      }
      if (selectedView !== 'all') {
        const curView = embyViews.find((v) => v.id === selectedView)?.name;
        if (curView) parts.push(curView);
      } else {
        parts.push('全部分类');
      }
      parts.push(
        `${getSortDisplayText()}${sortOrder === 'Ascending' ? '↑' : '↓'}`
      );
    }
    return parts.join(' · ');
  }, [
    sourceType,
    openlistCategory,
    embySourceOptions,
    embyKey,
    selectedView,
    embyViews,
    sortBy,
    sortOrder,
  ]);

  const activeMobileFilterCount = useMemo(() => {
    if (sourceType === 'openlist') {
      return openlistCategory !== 'all' ? 1 : 0;
    }
    if (sourceType === 'emby') {
      let count = 0;
      if (selectedView !== 'all') count += 1;
      if (!isDefaultSort()) count += 1;
      return count;
    }
    return 0;
  }, [sourceType, openlistCategory, selectedView, sortBy, sortOrder]);

  return (
    <PageLayout activePath='/private-library'>
      <div className='ptv-library-page f1-private-library'>
        <div className='apex-page-heading apex-heading-row f1-media-heading'>
          <div>
            <h1 className='text-2xl font-bold text-gray-900 dark:text-gray-100'>
              私人影库
            </h1>
            <p className='text-sm text-gray-500 dark:text-gray-400 mt-1'>
              电影、剧集与自己的珍藏
            </p>
          </div>
          {mounted && (
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              icon={<Film aria-hidden='true' />}
              iconPosition='start'
              onClick={() => router.push('/movie-request')}
              className='shrink-0'
            >
              求片
            </ApexButton>
          )}
        </div>

        {/* 第一级：源类型选择（OpenList / Emby / 小雅） */}
        {mounted && (
          <div className='ptv-library-tools f1-library-toolbar mb-4 md:mb-6 flex flex-col gap-3 sm:gap-4 sm:flex-row sm:items-center sm:justify-between'>
            <CapsuleSwitch
              ariaLabel='选择私人影库来源'
              options={[
                ...(runtimeConfig.OPENLIST_ENABLED ? [{ label: 'OpenList', value: 'openlist' }] : []),
                ...(runtimeConfig.EMBY_ENABLED ? [{ label: 'Emby', value: 'emby' }] : []),
                ...(runtimeConfig.XIAOYA_ENABLED ? [{ label: '小雅', value: 'xiaoya' }] : []),
              ]}
              active={sourceType}
              onChange={(value) => setSourceType(value as LibrarySourceType)}
            />
            {sourceType !== 'xiaoya' && (
              <form
                role='search'
                aria-label='搜索私人影库'
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!isComposingSearchRef.current) applyLibrarySearch(librarySearchInput);
                }}
                className='flex w-full items-center gap-2 sm:max-w-xl'
              >
                <div className='ptv-field-control'>
                  <Search aria-hidden='true' />
                  <input
                    ref={librarySearchInputRef}
                    type='search'
                    enterKeyHint='search'
                    value={librarySearchInput}
                    onChange={(event) => setLibrarySearchInput(event.target.value)}
                    onCompositionStart={() => { isComposingSearchRef.current = true; }}
                    onCompositionEnd={() => { isComposingSearchRef.current = false; }}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape' && !isComposingSearchRef.current) clearLibrarySearch();
                    }}
                    aria-label={sourceType === 'openlist' ? '搜索片名或原文件夹名' : '搜索片名'}
                    placeholder={sourceType === 'openlist' ? '搜索片名或原文件夹名…' : '搜索片名…'}
                    autoComplete='off'
                  />
                  {librarySearchInput && (
                    <button
                      type='button'
                      onClick={clearLibrarySearch}
                      aria-label='清空搜索'
                      className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md p-2 text-apex-muted hover:bg-apex-soft hover:text-apex-text after:content-[''] after:absolute after:-inset-1.5"
                    >
                      <X className='h-4 w-4' aria-hidden='true' />
                    </button>
                  )}
                </div>
                <ApexButton type='submit' tone='primary' size='md' className='shrink-0'>
                  搜索
                </ApexButton>
              </form>
            )}
          </div>
        )}

        {sourceType !== 'xiaoya' && (
          <div className='mb-3 md:mb-5 flex flex-wrap items-center justify-between gap-2'>
            <div aria-live='polite' className='ptv-library-status !mb-0 text-sm text-gray-500 dark:text-gray-400'>
              {loading
                ? (librarySearchQuery ? '搜索中…' : '加载中…')
                : error
                ? (videos.length ? '后续内容加载失败，已加载的视频仍可播放' : '列表加载失败，请重试')
                : librarySearchQuery
                ? '“' + librarySearchQuery + '” · 找到 ' + (libraryTotal ?? videos.length) + ' 个条目'
                : '已加载 ' + videos.length + ' / 共 ' + (libraryTotal ?? videos.length) + ' 个条目'}
            </div>
            {mounted && hasSecondaryFilters && (
              <button
                type='button'
                aria-expanded={mobileFiltersOpen}
                aria-controls='private-library-mobile-filters'
                onClick={() => setMobileFiltersOpen((prev) => !prev)}
                className={`md:hidden relative inline-flex max-w-full min-h-[36px] h-9 items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors after:content-[''] after:absolute after:-inset-y-1 after:-inset-x-0.5 ${
                  mobileFiltersOpen || activeMobileFilterCount > 0
                    ? 'border-apex-accent/50 bg-apex-selected text-apex-accent'
                    : 'border-apex-line bg-apex-panel text-apex-text'
                }`}
              >
                <SlidersHorizontal className='h-3.5 w-3.5 shrink-0' aria-hidden='true' />
                <span className='truncate max-w-[200px]'>{mobileFilterSummary}</span>
                {activeMobileFilterCount > 0 && (
                  <span className='inline-flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded-full bg-apex-action px-1 text-[11px] font-bold text-apex-action-ink'>
                    {activeMobileFilterCount}
                  </span>
                )}
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${
                    mobileFiltersOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden='true'
                />
              </button>
            )}
          </div>
        )}

        {/* 移动端次要筛选/排序收纳进折叠面板，平板与桌面端（>=768px）保持原有展开布局 */}
        {hasSecondaryFilters && (
          <div
            id='private-library-mobile-filters'
            className={
              mobileFiltersOpen
                ? 'mb-4 block rounded-xl border border-apex-line/80 bg-apex-panel/70 p-3 md:mb-0 md:rounded-none md:border-0 md:bg-transparent md:p-0'
                : 'hidden md:block'
            }
          >
            {/* 第二级：Emby源选择（仅当选择Emby且有多个源时显示） */}
            {sourceType === 'emby' && embySourceOptions.length > 1 && (
              <div className='mb-4 last:mb-0 md:mb-6'>
                <div className='text-xs text-gray-500 dark:text-gray-400 mb-2 px-0 md:px-4'>
                  服务
                </div>
                <div className='relative'>
                  <div {...categoryScrollProps}>
                    <div className='flex gap-2 px-0 md:px-4 py-1 min-w-min'>
                      {embySourceOptions.map((option) => (
                        <ApexButton
                          key={option.key}
                          tone={embyKey === option.key ? 'primary' : 'surface'}
                          size='sm'
                          pull={false}
                          aria-pressed={embyKey === option.key}
                          onClick={() => setEmbyKey(option.key)}
                        >
                          {option.name}
                        </ApexButton>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* OpenList 分类筛选（PathMeta） */}
            {sourceType === 'openlist' && openlistCategories.length > 0 && (
              <div className='mb-4 last:mb-0 md:mb-6'>
                <div className='text-xs text-gray-500 dark:text-gray-400 mb-2 px-0 md:px-4'>
                  分类
                </div>
                <div className='relative'>
                  <div {...categoryScrollProps}>
                    <div className='flex gap-2 px-0 md:px-4 py-1 min-w-min'>
                      <ApexButton
                        tone={openlistCategory === 'all' ? 'primary' : 'surface'}
                        size='sm'
                        pull={false}
                        aria-pressed={openlistCategory === 'all'}
                        onClick={() => setOpenlistCategory('all')}
                      >
                        全部
                      </ApexButton>
                      {openlistCategories.map((cat) => (
                        <ApexButton
                          key={cat}
                          tone={openlistCategory === cat ? 'primary' : 'surface'}
                          size='sm'
                          pull={false}
                          aria-pressed={openlistCategory === cat}
                          onClick={() => setOpenlistCategory(cat)}
                        >
                          {cat}
                        </ApexButton>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 第三级：Emby 媒体库分类选择器 */}
            {sourceType === 'emby' && (
              <div className='mb-4 last:mb-0 md:mb-6'>
                <div className='text-xs text-gray-500 dark:text-gray-400 mb-2 px-0 md:px-4'>
                  分类
                </div>
                {loadingViews ? (
                  <div className='flex justify-center'>
                    <div className='w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin' />
                  </div>
                ) : embyViews.length > 0 ? (
                  <div className='relative'>
                    <div {...categoryScrollProps}>
                      <div className='flex gap-2 px-0 md:px-4 py-1 min-w-min'>
                        <ApexButton
                          tone={selectedView === 'all' ? 'primary' : 'surface'}
                          size='sm'
                          pull={false}
                          aria-pressed={selectedView === 'all'}
                          onClick={() => setSelectedView('all')}
                        >
                          全部
                        </ApexButton>
                        {embyViews.map((view) => (
                          <ApexButton
                            key={view.id}
                            tone={selectedView === view.id ? 'primary' : 'surface'}
                            size='sm'
                            pull={false}
                            aria-pressed={selectedView === view.id}
                            onClick={() => setSelectedView(view.id)}
                          >
                            {view.name}
                          </ApexButton>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            )}

            {/* Emby 排序选择器 */}
            {sourceType === 'emby' && (
              <div className='mb-0 md:mb-6'>
                <div className='text-xs text-gray-500 dark:text-gray-400 mb-2 px-0 md:px-4'>
                  排序
                </div>
                <div className='px-0 md:px-4'>
                  <div className='f1-library-sort relative inline-flex rounded-full p-0.5 sm:p-1 bg-transparent gap-1.5 sm:gap-2'>
                    {/* 排序字段选择 */}
                    <div className='relative'>
                      <ApexButton
                        ref={sortButtonRef}
                        tone={showSortDropdown || !isDefaultSort() ? 'primary' : 'surface'}
                        size='sm'
                        pull={false}
                        onClick={handleSortButtonClick}
                        aria-expanded={showSortDropdown}
                        aria-controls={showSortDropdown ? 'library-sort-options' : undefined}
                        aria-label={`排序方式：${getSortDisplayText()}`}
                        icon={
                          <svg
                            className={`w-3 h-3 transition-transform duration-200 ${
                              showSortDropdown ? 'rotate-180' : ''
                            }`}
                            fill='none'
                            stroke='currentColor'
                            viewBox='0 0 24 24'
                            aria-hidden='true'
                          >
                            <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M19 9l-7 7-7-7' />
                          </svg>
                        }
                        iconPosition='end'
                      >
                        {getSortDisplayText()}
                      </ApexButton>
                    </div>

                    {/* 排序方向切换 */}
                    <div className='relative'>
                      <ApexButton
                        tone={isDefaultSort() ? 'surface' : 'primary'}
                        size='sm'
                        iconOnly
                        pull={false}
                        onClick={toggleSortOrder}
                        aria-label={sortOrder === 'Ascending' ? '切换为降序（当前升序）' : '切换为升序（当前降序）'}
                        title={sortOrder === 'Ascending' ? '当前升序，点击切换降序' : '当前降序，点击切换升序'}
                        icon={
                          sortOrder === 'Ascending' ? (
                            <ArrowUpNarrowWide className='w-4 h-4' aria-hidden='true' />
                          ) : (
                            <ArrowDownWideNarrow className='w-4 h-4' aria-hidden='true' />
                          )
                        }
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 排序下拉框 Portal */}
        {mounted && showSortDropdown && createPortal(
          <div
            ref={sortDropdownRef}
            id='library-sort-options'
            role='group'
            aria-label='选择排序方式'
            className='ptv-popover f1-library-sort-panel ptv-pop-in fixed z-[9999] flex flex-col'
            style={sortDropdownPosition}
          >
            <div className='p-2 sm:p-4 overflow-y-auto overscroll-contain flex-1 min-h-0'>
              <div className='grid grid-cols-2 gap-1 sm:gap-2'>
                {sortOptions.map((option) => (
                  <button
                    key={option.value}
                    type='button'
                    aria-pressed={sortBy === option.value}
                    onClick={() => handleSortOptionSelect(option.value)}
                    className='py-1.5 sm:py-2 text-xs sm:text-sm rounded-lg transition-colors duration-200 text-left'
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          </div>,
          document.body
        )}

        {error && (
          <div role='alert' className='flex flex-wrap items-center justify-between gap-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-4 mb-6'>
            <p className='min-w-0 flex-1 text-sm text-red-800 dark:text-red-200'>{error}</p>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              onClick={() => setRetryIndex((value) => value + 1)}
            >
              重试加载
            </ApexButton>
          </div>
        )}

        {loading ? (
          sourceType === 'xiaoya' ? (
            // 小雅加载骨架屏 - 文件夹列表样式
            <div className='space-y-4'>
              {/* 文件夹骨架屏 */}
              <div className='space-y-2'>
                <div className='h-5 w-16 bg-gray-200 dark:bg-gray-700 rounded animate-pulse' />
                <div className='grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2'>
                  {Array.from({ length: 12 }).map((_, index) => (
                    <div
                      key={index}
                      className='h-12 bg-gray-200 dark:bg-gray-700 rounded-lg animate-pulse'
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : (
            // OpenList/Emby 加载骨架屏 - 海报卡片样式
            <div className='ptv-media-grid'>
              {Array.from({ length: 12 }).map((_, index) => (
                <div
                  key={index}
                  className='animate-pulse bg-gray-200 dark:bg-gray-700 rounded-lg aspect-[2/3]'
                />
              ))}
            </div>
          )
        ) : sourceType === 'xiaoya' ? (
          // 小雅浏览模式
          <div className='f1-library-folders space-y-4'>
            {/* 搜索框：保留明确提交按钮，避免移动端输入后无法点击搜索 */}
            <form
              role='search'
              aria-label='搜索小雅目录视频'
              onSubmit={(event) => {
                event.preventDefault();
                if (xiaoyaSearchKeyword.trim() && !isSearching) {
                  handleXiaoyaSearch();
                }
              }}
              className='flex justify-center md:justify-end'
            >
              <div className='flex w-full items-center gap-2 md:max-w-md'>
                <div className='relative min-w-0 flex-1'>
                  <input
                    type='search'
                    enterKeyHint='search'
                    aria-label='搜索小雅目录视频'
                    placeholder='搜索视频...'
                    value={xiaoyaSearchKeyword}
                    onChange={(e) => setXiaoyaSearchKeyword(e.target.value)}
                    className='w-full min-h-[44px] px-4 py-2 pr-11 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent'
                  />
                  {xiaoyaSearchKeyword && (
                    <button
                      type='button'
                      aria-label='清空小雅搜索'
                      onClick={() => {
                        setXiaoyaSearchKeyword('');
                        setXiaoyaSearchResults([]);
                      }}
                      className='absolute right-0.5 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-md text-apex-muted hover:text-apex-text'
                    >
                      <X className='w-4 h-4' aria-hidden='true' />
                    </button>
                  )}
                </div>
                <ApexButton
                  type='submit'
                  tone='primary'
                  size='md'
                  disabled={!xiaoyaSearchKeyword.trim() || isSearching}
                  icon={<Search className='w-4 h-4' aria-hidden='true' />}
                  iconPosition='start'
                  className='shrink-0'
                >
                  搜索
                </ApexButton>
              </div>
            </form>

            {/* 搜索结果 */}
            {xiaoyaSearchResults.length > 0 ? (
              <div className='space-y-2'>
                <div className='flex items-center justify-between'>
                  <h3 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                    搜索结果 ({xiaoyaSearchResults.length})
                  </h3>
                  <ApexButton
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => {
                      setXiaoyaSearchKeyword('');
                      setXiaoyaSearchResults([]);
                    }}
                  >
                    返回浏览
                  </ApexButton>
                </div>
                <div className='grid grid-cols-1 gap-2'>
                  {xiaoyaSearchResults.map((item) => {
                    // 判断是否为视频文件
                    const videoExtensions = ['.mp4', '.mkv', '.avi', '.m3u8', '.flv', '.ts', '.mov', '.wmv', '.webm'];
                    const isVideoFile = videoExtensions.some(ext => item.name.toLowerCase().endsWith(ext));

                    // 从路径中提取文件夹名作为标题
                    const pathParts = item.path.split('/').filter(Boolean);
                    const folderName = pathParts[pathParts.length - (isVideoFile ? 2 : 1)] || '';
                    const title = folderName
                      .replace(/\s*\(\d{4}\)\s*\{tmdb-\d+\}$/i, '')
                      .trim() || item.name;

                    return (
                      <button
                        key={item.path}
                        onClick={() => {
                          if (isVideoFile) {
                            // 视频文件：提取父目录作为ID，传递文件名
                            const pathParts = item.path.split('/').filter(Boolean);
                            const parentDir = '/' + pathParts.slice(0, -1).join('/');
                            const fileName = pathParts[pathParts.length - 1];
                            const encodedDirPath = base58Encode(parentDir);
                            router.push(`/play?source=xiaoya&id=${encodeURIComponent(encodedDirPath)}&fileName=${encodeURIComponent(fileName)}&title=${encodeURIComponent(title)}`);
                          } else {
                            // 文件夹：进入浏览
                            setXiaoyaPath(item.path);
                            setXiaoyaSearchKeyword('');
                            setXiaoyaSearchResults([]);
                          }
                        }}
                        className='flex items-center gap-2 p-3 bg-gray-100 dark:bg-gray-800 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-700 transition-[background-color,transform] active:scale-[.985] text-left'
                      >
                        {isVideoFile ? (
                          <svg className='w-5 h-5 text-green-600 flex-shrink-0' fill='currentColor' viewBox='0 0 20 20'>
                            <path d='M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z' />
                          </svg>
                        ) : (
                          <svg className='w-5 h-5 text-blue-600 flex-shrink-0' fill='currentColor' viewBox='0 0 20 20'>
                            <path d='M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z' />
                          </svg>
                        )}
                        <div className='flex-1 min-w-0'>
                          <div className='text-sm truncate'>{item.name}</div>
                          <div className='text-xs text-gray-500 dark:text-gray-400 truncate'>{item.path}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : isSearching ? (
              <div className='flex justify-center py-8'>
                <div className='flex items-center gap-2 text-gray-600 dark:text-gray-400'>
                  <div className='w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin' />
                  <span>搜索中...</span>
                </div>
              </div>
            ) : (
              <>
            {/* 面包屑路径与目录工具栏：移动端上下分行，长路径仅在自身横滚并优先显示末级目录 */}
            <div className='flex flex-col gap-3 rounded-xl border border-apex-line/80 bg-apex-panel/70 p-3 sm:flex-row sm:items-center sm:justify-between'>
              <nav aria-label='当前目录路径' className='min-w-0 flex-1'>
                <div
                  ref={xiaoyaBreadcrumbRef}
                  className='f1-library-track flex items-center gap-1.5 overflow-x-auto scrollbar-hide whitespace-nowrap py-1 text-sm text-apex-muted'
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                  <button
                    type='button'
                    onClick={() => setXiaoyaPath('/')}
                    aria-current={xiaoyaPath === '/' ? 'location' : undefined}
                    className={`shrink-0 rounded-md px-2 py-1 transition-colors ${
                      xiaoyaPath === '/'
                        ? 'font-semibold text-apex-text bg-apex-soft/70'
                        : 'hover:text-apex-accent'
                    }`}
                  >
                    根目录
                  </button>
                  {xiaoyaPath.split('/').filter(Boolean).map((part, index, arr) => {
                    const path = '/' + arr.slice(0, index + 1).join('/');
                    const isLast = index === arr.length - 1;
                    return (
                      <span key={path} className='inline-flex shrink-0 items-center gap-1.5'>
                        <span className='opacity-50' aria-hidden='true'>/</span>
                        <button
                          type='button'
                          onClick={() => setXiaoyaPath(path)}
                          aria-current={isLast ? 'location' : undefined}
                          className={`shrink-0 rounded-md px-2 py-1 transition-colors ${
                            isLast
                              ? 'font-semibold text-apex-text bg-apex-soft/70'
                              : 'hover:text-apex-accent'
                          }`}
                        >
                          {part}
                        </button>
                      </span>
                    );
                  })}
                </div>
              </nav>

              <div
                className={`${
                  xiaoyaPath === '/' ? 'hidden sm:flex' : 'flex'
                } shrink-0 items-center justify-between gap-2 border-t border-apex-line/70 pt-2.5 sm:justify-end sm:border-t-0 sm:pt-0`}
              >
                {xiaoyaPath !== '/' && (
                  <ApexButton
                    tone='surface'
                    size='sm'
                    pull={false}
                    aria-label='返回上级目录'
                    onClick={() => {
                      const parts = xiaoyaPath.split('/').filter(Boolean);
                      const parentPath =
                        parts.length > 1
                          ? '/' + parts.slice(0, -1).join('/')
                          : '/';
                      setXiaoyaPath(parentPath);
                    }}
                    icon={<ArrowLeft className='h-4 w-4 shrink-0' aria-hidden='true' />}
                    iconPosition='start'
                  >
                    返回上级
                  </ApexButton>
                )}

                <div
                  role='group'
                  aria-label='切换目录视图'
                  className='hidden sm:inline-flex items-center gap-1.5'
                >
                  <ApexButton
                    tone={xiaoyaViewMode === 'grid' ? 'primary' : 'surface'}
                    size='sm'
                    iconOnly
                    pull={false}
                    aria-label='切换为卡片视图'
                    title='卡片视图'
                    aria-pressed={xiaoyaViewMode === 'grid'}
                    onClick={() => setXiaoyaViewMode('grid')}
                    icon={<LayoutGrid className='h-4 w-4' aria-hidden='true' />}
                  />
                  <ApexButton
                    tone={xiaoyaViewMode === 'list' ? 'primary' : 'surface'}
                    size='sm'
                    iconOnly
                    pull={false}
                    aria-label='切换为列表视图'
                    title='列表视图'
                    aria-pressed={xiaoyaViewMode === 'list'}
                    onClick={() => setXiaoyaViewMode('list')}
                    icon={<List className='h-4 w-4' aria-hidden='true' />}
                  />
                </div>
              </div>
            </div>

            {/* 文件夹列表 */}
            {xiaoyaFolders.length > 0 && (
              <div key={xiaoyaPath} className='ptv-content-in space-y-2'>
                <h3 className='text-sm font-medium text-gray-700 dark:text-gray-300'>文件夹</h3>
                <div
                  className={
                    xiaoyaViewMode === 'list'
                      ? 'grid grid-cols-1 gap-2'
                      : 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2'
                  }
                >
                  {xiaoyaFolders.map((folder) => (
                    <button
                      type='button'
                      key={folder.path}
                      onClick={() => setXiaoyaPath(folder.path)}
                      className='flex w-full min-w-0 items-center gap-2.5 min-h-[44px] p-3 bg-gray-100 dark:bg-gray-800 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-700 transition-[background-color,transform] active:scale-[.985] text-left'
                    >
                      <svg className='w-5 h-5 text-blue-600 shrink-0' fill='currentColor' viewBox='0 0 20 20' aria-hidden='true'>
                        <path d='M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z' />
                      </svg>
                      <span className='min-w-0 flex-1 text-sm truncate'>{folder.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 视频文件列表 */}
            {xiaoyaFiles.length > 0 && (
              <div key={xiaoyaPath} className='ptv-content-in space-y-2'>
                <h3 className='text-sm font-medium text-gray-700 dark:text-gray-300'>视频文件</h3>
                <div
                  className={
                    xiaoyaViewMode === 'list'
                      ? 'grid grid-cols-1 gap-2'
                      : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2'
                  }
                >
                  {xiaoyaFiles.map((file) => {
                    // 从当前路径提取文件夹名作为标题
                    const pathParts = xiaoyaPath.split('/').filter(Boolean);
                    const folderName = pathParts[pathParts.length - 1] || '';
                    // 清理文件夹名（移除年份和 TMDb ID）
                    const title = folderName
                      .replace(/\s*\(\d{4}\)\s*\{tmdb-\d+\}$/i, '')
                      .trim() || file.name;

                    return (
                      <button
                        type='button'
                        key={file.path}
                        onClick={() => {
                          // ID使用目录路径，额外传递文件名（不需要编码）
                          const encodedDirPath = base58Encode(xiaoyaPath);
                          router.push(`/play?source=xiaoya&id=${encodeURIComponent(encodedDirPath)}&fileName=${encodeURIComponent(file.name)}&title=${encodeURIComponent(title)}`);
                        }}
                        className='flex w-full min-w-0 items-center gap-2.5 min-h-[44px] p-3 bg-gray-100 dark:bg-gray-800 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-700 transition-[background-color,transform] active:scale-[.985] text-left'
                      >
                        <svg className='w-5 h-5 text-green-600 shrink-0' fill='currentColor' viewBox='0 0 20 20' aria-hidden='true'>
                          <path d='M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z' />
                        </svg>
                        <span className='min-w-0 flex-1 text-sm truncate'>{file.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {xiaoyaFolders.length === 0 && xiaoyaFiles.length === 0 && (
              <div className='text-center py-12'>
                <p className='text-gray-500 dark:text-gray-400'>此目录为空</p>
              </div>
            )}
              </>
            )}
          </div>
        ) : videos.length === 0 ? (
          <div className='text-center py-12'>
            <p className='text-gray-500 dark:text-gray-400'>
              {librarySearchQuery
                ? '没有找到匹配的视频，请尝试更短的关键词或切换影库来源'
                : sourceType === 'openlist'
                ? '暂无视频，请在管理面板配置 OpenList 并刷新'
                : '暂无视频，请在管理面板配置 Emby'}
            </p>
          </div>
        ) : (
          <>
            <div className='ptv-media-grid ptv-fade-in'>
              {videos.map((video) => {
                // 构建source参数用于VideoCard
                // 如果是emby源且有embyKey，使用下划线格式
                let sourceParam = sourceType;
                if (sourceType === 'emby' && embyKey) {
                  sourceParam = `emby_${embyKey}`;
                }

                return (
                  <VideoCard
                    key={video.id}
                    id={video.id}
                    source={sourceParam}
                    title={video.title || video.folder?.split('/').filter(Boolean).pop() || '未命名视频'}
                    poster={video.poster}
                    year={video.year || (video.releaseDate ? video.releaseDate.split('-')[0] : '')}
                    rate={
                      video.rating
                        ? video.rating.toFixed(1)
                        : video.voteAverage && video.voteAverage > 0
                        ? video.voteAverage.toFixed(1)
                        : ''
                    }
                    from='search'
                  />
                );
              })}
            </div>

            {/* 滚动加载指示器 - 始终渲染以便 observer 可以监听 */}
            <div ref={observerTarget} className='ptv-library-load' aria-live='polite'>
              {loadingMore && (
                <div className='flex items-center gap-2 text-gray-600 dark:text-gray-400'>
                  <div className='w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin' />
                  <span>加载中...</span>
                </div>
              )}
              {!hasMore && videos.length > 0 && !loadingMore && (
                <div className='text-gray-500 dark:text-gray-400'>
                  已加载全部内容
                </div>
              )}
              {hasMore && !loadingMore && !error && (
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  onClick={() => {
                    if (!isFetchingRef.current) setPage((value) => value + 1);
                  }}
                >
                  加载更多
                </ApexButton>
              )}
            </div>
          </>
        )}
      </div>
    </PageLayout>
  );
}
