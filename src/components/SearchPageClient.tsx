/* eslint-disable react-hooks/exhaustive-deps, @typescript-eslint/no-explicit-any,@typescript-eslint/no-non-null-assertion,no-empty */
'use client';

import {
  ChevronUp,
  Film,
  Grid2x2,
  HardDrive,
  History,
  List,
  ListVideo,
  Magnet,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React, {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { useLocalSetting } from '@/hooks/useLocalSetting';
import { usePresence } from '@/hooks/usePresence';
import { isAnimeCategoryText } from '@/lib/anime-keyword-expr';
import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { loadTraditionalToSimplifiedConverter } from '@/lib/danmaku/traditional-to-simplified';
import {
  addSearchHistory,
  clearSearchHistory,
  deleteSearchHistory,
  getSearchHistory,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { LOCAL_SETTINGS_CHANGED, readLocalSetting } from '@/lib/local-settings';
import { F1_DUR, F1_EASE, smoothScrollBehavior } from '@/lib/motion';
import {
  appendSpecialSourceParam,
  isSpecialSourceContext,
  SPECIAL_SOURCE_PATH,
} from '@/lib/special-source.client';
import { SearchResult } from '@/lib/types';
import { processImageUrl } from '@/lib/utils';

import AcgSearch from '@/components/AcgSearch';
import CapsuleSwitch from '@/components/CapsuleSwitch';
import ContinueWatching from '@/components/ContinueWatching';
import ImageViewer from '@/components/ImageViewer';
import { GlassTabs } from '@/components/liquid-glass';
import { AnimatedNumber, NumberFlowGroup } from '@/components/motion';
import PageLayout from '@/components/PageLayout';
import PansouSearch, { CLOUD_TYPE_NAMES } from '@/components/PansouSearch';
import ProxyImage from '@/components/ProxyImage';
import SearchDiscovery from '@/components/SearchDiscovery';
import SearchResultFilter, {
  SearchFilterCategory,
} from '@/components/SearchResultFilter';
import SearchSuggestions from '@/components/SearchSuggestions';
import { ApexButton } from '@/components/ui/ApexButton';
import VideoCard, { VideoCardHandle } from '@/components/VideoCard';
import VirtualScrollableGrid from '@/components/VirtualScrollableGrid';

const PANSOU_CLOUD_TYPE_OPTIONS = Object.entries(CLOUD_TYPE_NAMES).map(
  ([value, label]) => ({ value, label })
);

type SearchCachePayload = {
  status: 'complete' | 'partial';
  results: SearchResult[];
  query: string;
  updatedAt: number;
};

export function SearchPageClient({ searchBase = '/search' }: { searchBase?: string }) {
  // 特殊源入口（/under）只提供影视搜索，不挂网盘/磁力 tab
  const isSpecialEntry = searchBase === SPECIAL_SOURCE_PATH;
  // 搜索历史
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  // 返回顶部按钮显示状态
  const [showBackToTop, setShowBackToTop] = useState(false);
  // 选项卡状态: 'video' 或 'pansou' 或 'acg'
  const [activeTab, setActiveTab] = useState<'video' | 'pansou' | 'acg'>(
    'video'
  );
  // Pansou 搜索触发标志
  const [triggerPansouSearch, setTriggerPansouSearch] = useState(false);
  // ACG 搜索触发标志
  const [triggerAcgSearch, setTriggerAcgSearch] = useState(false);
  const [selectedPansouCloudTypes, setSelectedPansouCloudTypes] = useState<
    string[]
  >([]);
  const [pansouCloudFilterOpen, setPansouCloudFilterOpen] = useState(false);
  const [pansouCloudFilterPosition, setPansouCloudFilterPosition] = useState({
    x: 0,
    y: 0,
    width: 0,
  });
  const pansouCloudFilterButtonRef = useRef<HTMLButtonElement | null>(null);
  const pansouCloudFilterDropdownRef = useRef<HTMLDivElement | null>(null);
  // 用户权限
  const [userRole, setUserRole] = useState<'owner' | 'admin' | 'user' | null>(
    null
  );
  const [netdiskSearchEnabled, setNetdiskSearchEnabled] = useState(false);
  const [magnetSearchEnabled, setMagnetSearchEnabled] = useState(false);
  // 源站寻片开关（/under 需要它的特殊源版本入口）
  const [sourceSearchEnabled, setSourceSearchEnabled] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [privateLibrarySearchEnabled, setPrivateLibrarySearchEnabled] =
    useState(false);
  const [featureFlagsReady, setFeatureFlagsReady] = useState(false);
  // 繁体转简体转换器
  const converterRef = useRef<((text: string) => string) | null>(null);
  // 转换器是否已初始化
  const [converterReady, setConverterReady] = useState(false);

  const router = useRouter();
  const searchParams = useSearchParams();
  const submittedSearchQuery = searchParams.get('q')?.trim() || '';
  const currentQueryRef = useRef<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showAllHistory, setShowAllHistory] = useState(false);
  const [showHistoryDropdown, setShowHistoryDropdown] = useState(false);
  const [activeSuggestionId, setActiveSuggestionId] = useState<string | undefined>();
  const historyDropdownPresence = usePresence(showHistoryDropdown, 130);
  const searchFieldRef = useRef<HTMLDivElement>(null);
  const historyMoreBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!showHistoryDropdown) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!searchFieldRef.current?.contains(target) && !historyMoreBtnRef.current?.contains(target)) {
        setShowHistoryDropdown(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowHistoryDropdown(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [showHistoryDropdown]);
  const eventSourceRef = useRef<EventSource | null>(null);
  const [totalSources, setTotalSources] = useState(0);
  const [completedSources, setCompletedSources] = useState(0);
  const pendingResultsRef = useRef<SearchResult[]>([]);
  const flushTimerRef = useRef<number | null>(null);
  const [useFluidSearch, setUseFluidSearch] = useState(true);
  // 聚合卡片 refs 与聚合统计缓存
  const groupRefs = useRef<Map<string, React.RefObject<VideoCardHandle | null>>>(
    new Map()
  );
  const groupStatsRef = useRef<
    Map<
      string,
      { douban_id?: number; episodes?: number; source_names: string[] }
    >
  >(new Map());
  // 强制刷新令牌（单调递增，避免在 effect 内重置布尔状态触发重复请求）
  const [refreshToken, setRefreshToken] = useState(0);
  const handledRefreshTokenRef = useRef(0);
  // 是否使用了缓存结果
  const [isFromCache, setIsFromCache] = useState(false);
  // 精确搜索开关
  const exactSearch = useLocalSetting('exactSearch');
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const advancedPresence = usePresence(advancedOpen, 130);
  const pansouCloudFilterPresence = usePresence(pansouCloudFilterOpen, 130);
  const [privateLibraryOnly, setPrivateLibraryOnly] = useState(false);
  const [privateLibraryOnlyReady, setPrivateLibraryOnlyReady] = useState(false);
  const privateLibraryOnlyLoadedRef = useRef(false);
  const advancedButtonRefs = useRef<HTMLButtonElement[]>([]);
  const advancedDropdownRefs = useRef<HTMLDivElement[]>([]);

  // Bound floating search lists to the visible viewport, including the software keyboard.
  useEffect(() => {
    if (!showHistoryDropdown && !showSuggestions) return;
    const field = searchFieldRef.current;
    if (!field) return;
    const media = window.matchMedia('(max-width: 1279px), (pointer: coarse), (hover: none)');
    const viewport = window.visualViewport;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!media.matches) {
          field.style.removeProperty('--search-dropdown-space');
          return;
        }
        const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
        const available = Math.max(0, bottom - field.getBoundingClientRect().bottom - 20);
        field.style.setProperty('--search-dropdown-space', `${available}px`);
      });
    };
    update();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(field);
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    viewport?.addEventListener('resize', update);
    viewport?.addEventListener('scroll', update);
    media.addEventListener('change', update);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
      viewport?.removeEventListener('resize', update);
      viewport?.removeEventListener('scroll', update);
      media.removeEventListener('change', update);
      field.style.removeProperty('--search-dropdown-space');
    };
  }, [showHistoryDropdown, showSuggestions]);

  // 生成缓存键
  const getCacheKey = (query: string) => {
    const suffixParts = [
      isSpecialSourceContext() ? 'special' : '',
      privateLibraryOnly ? 'private' : '',
    ].filter(Boolean);
    const suffix = suffixParts.length > 0 ? `_${suffixParts.join('_')}` : '';
    return `search_cache_${query.trim()}${suffix}`;
  };

  // 从 sessionStorage 获取完整缓存的搜索结果（partial 只给播放页快速启动使用）
  const getCachedResults = (query: string): SearchResult[] | null => {
    if (typeof window === 'undefined') return null;
    try {
      const cacheKey = getCacheKey(query);
      const cached = sessionStorage.getItem(cacheKey);
      if (!cached) return null;

      const parsed = JSON.parse(cached) as SearchCachePayload;
      if (parsed?.status === 'complete' && Array.isArray(parsed.results)) {
        return parsed.results;
      }
    } catch (error) {
      console.error('Failed to get cached results:', error);
    }
    return null;
  };

  // 保存搜索结果到 sessionStorage
  const setCachedResults = (
    query: string,
    results: SearchResult[],
    status: SearchCachePayload['status'] = 'complete'
  ) => {
    if (typeof window === 'undefined') return;
    try {
      const cacheKey = getCacheKey(query);
      const payload: SearchCachePayload = {
        status,
        results,
        query: query.trim(),
        updatedAt: Date.now(),
      };
      sessionStorage.setItem(cacheKey, JSON.stringify(payload));
    } catch (error) {
      console.error('Failed to cache results:', error);
    }
  };

  const savePartialCacheForPlayback = () => {
    const query = currentQueryRef.current.trim();
    if (!query || !eventSourceRef.current || !isLoading) return;

    const snapshot = searchResults.concat(pendingResultsRef.current);
    if (completedSources > 20) {
      // 已完成超过 20 个源时，播放页先用临时结果，进入页面后再后台补全。
      setCachedResults(query, snapshot, 'partial');
    }
  };

  // 清除指定查询的缓存
  const clearCachedResults = (query: string) => {
    if (typeof window === 'undefined') return;
    try {
      const queryText = query.trim();
      const keys = new Set([
        getCacheKey(queryText),
        `search_cache_${queryText}`,
        `search_cache_${queryText}_special`,
        `search_cache_${queryText}_private`,
        `search_cache_${queryText}_special_private`,
      ]);
      keys.forEach((cacheKey) => sessionStorage.removeItem(cacheKey));
    } catch (error) {
      console.error('Failed to clear cached results:', error);
    }
  };

  const getGroupRef = (key: string) => {
    let ref = groupRefs.current.get(key);
    if (!ref) {
      ref = React.createRef<VideoCardHandle>();
      groupRefs.current.set(key, ref);
    }
    return ref;
  };

  const computeGroupStats = (group: SearchResult[]) => {
    const episodes = (() => {
      const countMap = new Map<number, number>();
      group.forEach((g) => {
        const len = g.episodes?.length || 0;
        if (len > 0) countMap.set(len, (countMap.get(len) || 0) + 1);
      });
      let max = 0;
      let res = 0;
      countMap.forEach((v, k) => {
        if (v > max) {
          max = v;
          res = k;
        }
      });
      return res;
    })();
    const source_names = Array.from(
      new Set(group.map((g) => g.source_name).filter(Boolean))
    ) as string[];

    const douban_id = (() => {
      const countMap = new Map<number, number>();
      group.forEach((g) => {
        if (g.douban_id && g.douban_id > 0) {
          countMap.set(g.douban_id, (countMap.get(g.douban_id) || 0) + 1);
        }
      });
      let max = 0;
      let res: number | undefined;
      countMap.forEach((v, k) => {
        if (v > max) {
          max = v;
          res = k;
        }
      });
      return res;
    })();

    return { episodes, source_names, douban_id };
  };
  // 过滤器：非聚合与聚合
  const [filterAll, setFilterAll] = useState<{
    source: string;
    title: string;
    year: string;
    yearOrder: 'none' | 'asc' | 'desc';
  }>({
    source: 'all',
    title: 'all',
    year: 'all',
    yearOrder: 'none',
  });
  const [filterAgg, setFilterAgg] = useState<{
    source: string;
    title: string;
    year: string;
    yearOrder: 'none' | 'asc' | 'desc';
  }>({
    source: 'all',
    title: 'all',
    year: 'all',
    yearOrder: 'none',
  });

  // 获取默认聚合设置：只读取用户本地设置，默认为 true
  const getDefaultAggregate = () => readLocalSetting('defaultAggregateSearch');

  const [viewMode, setViewMode] = useState<'agg' | 'all'>(() => {
    return getDefaultAggregate() ? 'agg' : 'all';
  });
  useEffect(() => {
    const update = (event: Event) => {
      const keys = (event as CustomEvent<{ keys?: string[] }>).detail?.keys;
      const storageKey = (event as StorageEvent).key;
      if ((!keys || keys.includes('defaultAggregateSearch')) && (!storageKey || storageKey === 'defaultAggregateSearch'))
        setViewMode(readLocalSetting('defaultAggregateSearch') ? 'agg' : 'all');
    };
    window.addEventListener(LOCAL_SETTINGS_CHANGED, update);
    window.addEventListener('storage', update);
    return () => { window.removeEventListener(LOCAL_SETTINGS_CHANGED, update); window.removeEventListener('storage', update); };
  }, []);

  const [resultDisplayMode, setResultDisplayMode] = useState<'card' | 'list'>(
    () => {
      if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('searchResultDisplayMode');
        if (saved === 'card' || saved === 'list') {
          return saved;
        }
      }
      return 'card';
    }
  );
  const [expandedSourceTags, setExpandedSourceTags] = useState<
    Record<string, boolean>
  >({});
  const [previewImage, setPreviewImage] = useState<{
    url: string;
    alt: string;
  } | null>(null);

  // 在“无排序”场景用于每个源批次的预排序：完全匹配标题优先，其次年份倒序，未知年份最后
  const sortBatchForNoOrder = (items: SearchResult[]) => {
    const q = currentQueryRef.current.trim();
    return items.slice().sort((a, b) => {
      const aExact = (a.title || '').trim() === q;
      const bExact = (b.title || '').trim() === q;
      if (aExact && !bExact) return -1;
      if (!aExact && bExact) return 1;

      const aNum = Number.parseInt(a.year as any, 10);
      const bNum = Number.parseInt(b.year as any, 10);
      const aValid = !Number.isNaN(aNum);
      const bValid = !Number.isNaN(bNum);
      if (aValid && !bValid) return -1;
      if (!aValid && bValid) return 1;
      if (aValid && bValid) return bNum - aNum; // 年份倒序
      return 0;
    });
  };

  // 简化的年份排序：unknown/空值始终在最后
  const compareYear = (
    aYear: string,
    bYear: string,
    order: 'none' | 'asc' | 'desc'
  ) => {
    // 如果是无排序状态，返回0（保持原顺序）
    if (order === 'none') return 0;

    // 处理空值和unknown
    const aIsEmpty = !aYear || aYear === 'unknown';
    const bIsEmpty = !bYear || bYear === 'unknown';

    if (aIsEmpty && bIsEmpty) return 0;
    if (aIsEmpty) return 1; // a 在后
    if (bIsEmpty) return -1; // b 在后

    // 都是有效年份，按数字比较
    const aNum = parseInt(aYear, 10);
    const bNum = parseInt(bYear, 10);

    return order === 'asc' ? aNum - bNum : bNum - aNum;
  };

  // 规范化标题用于聚合（去除特殊符号、括号、空格和全角空格）
  const normalizeTitle = (title: string) => {
    return title
      .replace(/[\s\u3000]/g, '') // 去除空格和全角空格
      .replace(/[()（）[\]【】{}「」『』<>《》]/g, '') // 去除各种括号
      .replace(/[^\w\u4e00-\u9fa5]/g, ''); // 去除特殊符号，保留字母、数字、下划线和中文
  };

  // 辅助函数：获取视频类型
  const getType = (item: SearchResult): 'movie' | 'tv' => {
    // 1. Emby 和 OpenList 源：使用 type_name（基于 TMDB，最可靠）
    if (
      item.source === 'emby' ||
      item.source?.startsWith('emby_') ||
      item.source === 'openlist'
    ) {
      return item.type_name === '电影' ? 'movie' : 'tv';
    }

    // 2. API 采集源：综合判断
    const typeName = item.type_name?.toLowerCase() || '';

    // 2.1 明确包含"电影"或"movie"或"片"的，判断为电影
    if (
      typeName.includes('电影') ||
      typeName.includes('movie') ||
      (typeName.endsWith('片') && !typeName.includes('动漫'))
    ) {
      return 'movie';
    }

    // 2.2 包含"剧"、"动漫"、"综艺"等关键词的，判断为剧集
    if (
      typeName.includes('剧') ||
      typeName.includes('动漫') ||
      typeName.includes('综艺') ||
      typeName.includes('anime')
    ) {
      return 'tv';
    }

    // 2.3 检查 episodes_titles：如果包含"第X集"，判断为剧集
    if (item.episodes_titles && item.episodes_titles.length > 0) {
      const firstTitle = item.episodes_titles[0] || '';
      if (/第\d+集|第\d+话|EP?\d+/i.test(firstTitle)) {
        return 'tv';
      }
    }

    // 2.4 兜底：使用 episodes.length（最不可靠）
    return item.episodes.length === 1 ? 'movie' : 'tv';
  };

  // 辅助函数：检查标题是否包含搜索词（用于精确搜索）
  const titleContainsQuery = (title: string, query: string): boolean => {
    if (!exactSearch) return true; // 如果未开启精确搜索，不过滤
    if (!query || !title) return true; // 如果没有搜索词或标题，不过滤

    const normalizedTitle = title.toLowerCase();
    const normalizedQuery = query.toLowerCase();

    return normalizedTitle.includes(normalizedQuery);
  };

  const allExactSearchResults = useMemo(() => {
    if (!exactSearch) return searchResults;

    return searchResults.filter((item) =>
      titleContainsQuery(item.title, submittedSearchQuery)
    );
  }, [searchResults, submittedSearchQuery, exactSearch]);

  // 聚合后的结果（按标题和年份分组）
  const aggregatedResults = useMemo(() => {
    //===== 阶段1：按 normalizedTitle-type 初步分组 =====
    const preliminaryMap = new Map<string, SearchResult[]>();

    allExactSearchResults.forEach((item) => {
      const normalizedTitle = normalizeTitle(item.title);
      const type = getType(item);
      const preliminaryKey = `${normalizedTitle}-${type}`;

      const arr = preliminaryMap.get(preliminaryKey) || [];
      arr.push(item);
      preliminaryMap.set(preliminaryKey, arr);
    });

    //===== 阶段2：智能年份推断和最终分组 =====
    const finalMap = new Map<string, SearchResult[]>();
    const keyOrder: string[] = [];

    preliminaryMap.forEach((group, preliminaryKey) => {
      // 分离有年份和无年份的结果
      const withYear = new Map<string, SearchResult[]>();
      const withoutYear: SearchResult[] = [];

      group.forEach((item) => {
        const year = item.year;

        // 判断是否为有效年份：必须是4位数字，且不能是空字符串或'unknown'
        if (
          year &&
          year.trim() !== '' &&
          year !== 'unknown' &&
          /^\d{4}$/.test(year)
        ) {
          // 有有效年份
          const arr = withYear.get(year) || [];
          arr.push(item);
          withYear.set(year, arr);
        } else {
          // 无年份（包括空字符串、'unknown'、null、undefined等）
          withoutYear.push(item);
        }
      });

      // 如果有有效年份组
      if (withYear.size > 0) {
        // 将无年份的结果复制到每个有年份的组中
        withYear.forEach((yearGroup, year) => {
          const finalKey = `${preliminaryKey}-${year}`;
          // 合并：有年份的 + 无年份的（复制）
          const mergedGroup = [...yearGroup, ...withoutYear];
          finalMap.set(finalKey, mergedGroup);
          keyOrder.push(finalKey);
        });
      } else if (withoutYear.length > 0) {
        // 如果完全没有年份信息，单独成组
        const finalKey = `${preliminaryKey}-unknown`;
        finalMap.set(finalKey, withoutYear);
        keyOrder.push(finalKey);
      }
    });

    // 按出现顺序返回聚合结果
    return keyOrder.map(
      (key) => [key, finalMap.get(key)!] as [string, SearchResult[]]
    );
  }, [allExactSearchResults]);

  // 当聚合结果变化时，如果某个聚合已存在，则调用其卡片 ref 的 set 方法增量更新
  useEffect(() => {
    aggregatedResults.forEach(([mapKey, group]) => {
      const stats = computeGroupStats(group);
      const prev = groupStatsRef.current.get(mapKey);
      if (!prev) {
        // 第一次出现，记录初始值，不调用 ref（由初始 props 渲染）
        groupStatsRef.current.set(mapKey, stats);
        return;
      }
      // 对比变化并调用对应的 set 方法
      const ref = groupRefs.current.get(mapKey);
      if (ref && ref.current) {
        if (prev.episodes !== stats.episodes) {
          ref.current.setEpisodes(stats.episodes);
        }
        const prevNames = (prev.source_names || []).join('|');
        const nextNames = (stats.source_names || []).join('|');
        if (prevNames !== nextNames) {
          ref.current.setSourceNames(stats.source_names);
        }
        if (prev.douban_id !== stats.douban_id) {
          ref.current.setDoubanId(stats.douban_id);
        }
        groupStatsRef.current.set(mapKey, stats);
      }
    });
  }, [aggregatedResults]);

  // 构建筛选选项
  const filterOptions = useMemo(() => {
    const exactSearchFiltered = exactSearch
      ? searchResults.filter((item) =>
          titleContainsQuery(item.title, currentQueryRef.current)
        )
      : searchResults;

    const buildSourceOptions = (
      sourceEntries: Array<{ source: string; source_name: string }>
    ) => [
      { label: '全部来源', value: 'all' },
      ...Array.from(
        new Map(
          sourceEntries
            .filter(
              (item) =>
                item.source &&
                item.source_name &&
                item.source.trim() !== '' &&
                item.source_name.trim() !== ''
            )
            .map((item) => [item.source, item.source_name])
        ).entries()
      )
        .sort((a, b) => {
          const aIsOpenList = a[0] === 'openlist';
          const bIsOpenList = b[0] === 'openlist';
          const aIsEmby = a[0] === 'emby' || a[0].startsWith('emby_');
          const bIsEmby = b[0] === 'emby' || b[0].startsWith('emby_');

          const aPriority = aIsOpenList ? 100 : aIsEmby ? 90 : 0;
          const bPriority = bIsOpenList ? 100 : bIsEmby ? 90 : 0;

          if (aPriority !== bPriority) {
            return bPriority - aPriority;
          }

          return a[1].localeCompare(b[1]);
        })
        .map(([value, label]) => ({ label, value })),
    ];

    const buildTitleOptions = (titles: string[]) => [
      { label: '全部标题', value: 'all' },
      ...Array.from(new Set(titles))
        .filter((title) => title && title.trim() !== '')
        .sort((a, b) => a.localeCompare(b))
        .map((title) => ({ label: title, value: title })),
    ];

    const buildYearOptions = (years: string[]) => {
      const yearSet = Array.from(
        new Set(years.filter((year) => year && year.trim() !== ''))
      );
      const knownYears = yearSet
        .filter((year) => year !== 'unknown')
        .sort((a, b) => parseInt(b) - parseInt(a));
      const hasUnknown = yearSet.includes('unknown');

      return [
        { label: '全部年份', value: 'all' },
        ...knownYears.map((year) => ({ label: year, value: year })),
        ...(hasUnknown ? [{ label: '未知', value: 'unknown' }] : []),
      ];
    };

    const allForSourceOptions = exactSearchFiltered.filter((item) => {
      if (filterAll.title !== 'all' && item.title !== filterAll.title)
        return false;
      if (filterAll.year !== 'all' && item.year !== filterAll.year)
        return false;
      return true;
    });

    const allForTitleOptions = exactSearchFiltered.filter((item) => {
      if (filterAll.source !== 'all' && item.source !== filterAll.source)
        return false;
      if (filterAll.year !== 'all' && item.year !== filterAll.year)
        return false;
      return true;
    });

    const allForYearOptions = exactSearchFiltered.filter((item) => {
      if (filterAll.source !== 'all' && item.source !== filterAll.source)
        return false;
      if (filterAll.title !== 'all' && item.title !== filterAll.title)
        return false;
      return true;
    });

    const aggForSourceOptions = aggregatedResults.filter(([_, group]) => {
      const gTitle = group[0]?.title ?? '';
      const gYear = group[0]?.year ?? 'unknown';
      if (filterAgg.title !== 'all' && gTitle !== filterAgg.title) return false;
      if (filterAgg.year !== 'all' && gYear !== filterAgg.year) return false;
      return true;
    });

    const aggForTitleOptions = aggregatedResults.filter(([_, group]) => {
      const gYear = group[0]?.year ?? 'unknown';
      const hasSource =
        filterAgg.source === 'all'
          ? true
          : group.some((item) => item.source === filterAgg.source);
      if (!hasSource) return false;
      if (filterAgg.year !== 'all' && gYear !== filterAgg.year) return false;
      return true;
    });

    const aggForYearOptions = aggregatedResults.filter(([_, group]) => {
      const gTitle = group[0]?.title ?? '';
      const hasSource =
        filterAgg.source === 'all'
          ? true
          : group.some((item) => item.source === filterAgg.source);
      if (!hasSource) return false;
      if (filterAgg.title !== 'all' && gTitle !== filterAgg.title) return false;
      return true;
    });

    const categoriesAll: SearchFilterCategory[] = [
      {
        key: 'source',
        label: '来源',
        options: buildSourceOptions(
          allForSourceOptions.map((item) => ({
            source: item.source,
            source_name: item.source_name,
          }))
        ),
      },
      {
        key: 'title',
        label: '标题',
        options: buildTitleOptions(
          allForTitleOptions.map((item) => item.title)
        ),
      },
      {
        key: 'year',
        label: '年份',
        options: buildYearOptions(allForYearOptions.map((item) => item.year)),
      },
    ];

    const categoriesAgg: SearchFilterCategory[] = [
      {
        key: 'source',
        label: '来源',
        options: buildSourceOptions(
          aggForSourceOptions.flatMap(([_, group]) =>
            group.map((item) => ({
              source: item.source,
              source_name: item.source_name,
            }))
          )
        ),
      },
      {
        key: 'title',
        label: '标题',
        options: buildTitleOptions(
          aggForTitleOptions.map(([_, group]) => group[0]?.title ?? '')
        ),
      },
      {
        key: 'year',
        label: '年份',
        options: buildYearOptions(
          aggForYearOptions.map(([_, group]) => group[0]?.year ?? 'unknown')
        ),
      },
    ];

    return { categoriesAll, categoriesAgg };
  }, [searchResults, aggregatedResults, exactSearch, filterAll, filterAgg]);

  // 非聚合：应用筛选与排序
  const filteredAllResults = useMemo(() => {
    const { source, title, year, yearOrder } = filterAll;

    const filtered = allExactSearchResults.filter((item) => {
      if (source !== 'all' && item.source !== source) return false;
      if (title !== 'all' && item.title !== title) return false;
      if (year !== 'all' && item.year !== year) return false;
      return true;
    });

    // 如果是无排序状态，直接返回过滤后的原始顺序
    if (yearOrder === 'none') {
      return filtered;
    }

    // 简化排序：1. 年份排序，2. 年份相同时精确匹配在前，3. 标题排序
    return filtered.sort((a, b) => {
      // 首先按年份排序
      const yearComp = compareYear(a.year, b.year, yearOrder);
      if (yearComp !== 0) return yearComp;

      // 年份相同时，精确匹配在前
      const aExactMatch = a.title === searchQuery.trim();
      const bExactMatch = b.title === searchQuery.trim();
      if (aExactMatch && !bExactMatch) return -1;
      if (!aExactMatch && bExactMatch) return 1;

      // 最后按标题排序，正序时字母序，倒序时反字母序
      return yearOrder === 'asc'
        ? a.title.localeCompare(b.title)
        : b.title.localeCompare(a.title);
    });
  }, [allExactSearchResults, filterAll, searchQuery]);

  // 聚合：应用筛选与排序
  const filteredAggResults = useMemo(() => {
    const { source, title, year, yearOrder } = filterAgg as any;
    const filtered = aggregatedResults.filter(([_, group]) => {
      const gTitle = group[0]?.title ?? '';
      const gYear = group[0]?.year ?? 'unknown';
      const hasSource =
        source === 'all' ? true : group.some((item) => item.source === source);
      if (!hasSource) return false;
      if (title !== 'all' && gTitle !== title) return false;
      if (year !== 'all' && gYear !== year) return false;
      return true;
    });

    // 如果是无排序状态，保持按关键字+年份+类型出现的原始顺序
    if (yearOrder === 'none') {
      return filtered;
    }

    // 简化排序：1. 年份排序，2. 年份相同时精确匹配在前，3. 标题排序
    return filtered.sort((a, b) => {
      // 首先按年份排序
      const aYear = a[1][0].year;
      const bYear = b[1][0].year;
      const yearComp = compareYear(aYear, bYear, yearOrder);
      if (yearComp !== 0) return yearComp;

      // 年份相同时，精确匹配在前
      const aExactMatch = a[1][0].title === searchQuery.trim();
      const bExactMatch = b[1][0].title === searchQuery.trim();
      if (aExactMatch && !bExactMatch) return -1;
      if (!aExactMatch && bExactMatch) return 1;

      // 最后按标题排序，正序时字母序，倒序时反字母序
      const aTitle = a[1][0].title;
      const bTitle = b[1][0].title;
      return yearOrder === 'asc'
        ? aTitle.localeCompare(bTitle)
        : bTitle.localeCompare(aTitle);
    });
  }, [aggregatedResults, filterAgg, searchQuery]);

  const useVirtualGrid = useMemo(() => {
    const cardCount =
      viewMode === 'agg'
        ? filteredAggResults.length
        : filteredAllResults.length;
    return resultDisplayMode === 'card' && cardCount >= 100;
  }, [
    viewMode,
    resultDisplayMode,
    filteredAggResults.length,
    filteredAllResults.length,
  ]);

  const resultCountMeta = useMemo(() => {
    const isAggregateView = viewMode === 'agg';
    const visibleCount = isAggregateView
      ? filteredAggResults.length
      : filteredAllResults.length;
    const totalCount = isAggregateView
      ? aggregatedResults.length
      : allExactSearchResults.length;

    return {
      visibleCount,
      totalCount,
      isFiltered: visibleCount !== totalCount,
      modeLabel: isAggregateView ? '聚合结果' : '搜索结果',
      unit: isAggregateView ? '组' : '条',
    };
  }, [
    viewMode,
    filteredAggResults.length,
    filteredAllResults.length,
    aggregatedResults.length,
    allExactSearchResults.length,
  ]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem('searchResultDisplayMode', resultDisplayMode);
    }
  }, [resultDisplayMode]);

  useEffect(() => {
    if (typeof window !== 'undefined' && privateLibraryOnlyLoadedRef.current) {
      localStorage.setItem('searchPrivateLibraryOnly', String(privateLibraryOnly));
    }
  }, [privateLibraryOnly]);

  useEffect(() => {
    if (!advancedOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const clickedButton = advancedButtonRefs.current.some((ref) =>
        ref?.contains(target)
      );
      const clickedDropdown = advancedDropdownRefs.current.some((ref) =>
        ref?.contains(target)
      );

      if (!clickedButton && !clickedDropdown) {
        setAdvancedOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [advancedOpen]);

  const getSearchResultUrl = (params: {
    title: string;
    year?: string;
    type?: string;
    source?: string;
    id?: string;
    query?: string;
    isAggregate?: boolean;
  }) => {
    const yearParam =
      params.year && params.year !== 'unknown' ? `&year=${params.year}` : '';
    const queryParam = params.query
      ? `&stitle=${encodeURIComponent(params.query.trim())}`
      : '';
    const typeParam = params.type ? `&stype=${params.type}` : '';
    const preferParam = params.isAggregate ? '&prefer=true' : '';

    if (params.isAggregate || !params.source || !params.id) {
      return appendSpecialSourceParam(
        `/play?title=${encodeURIComponent(
          params.title.trim()
        )}${yearParam}${typeParam}${preferParam}${queryParam}`
      );
    }

    return appendSpecialSourceParam(
      `/play?source=${params.source}&id=${
        params.id
      }&title=${encodeURIComponent(
        params.title.trim()
      )}${yearParam}${preferParam}${queryParam}${typeParam}`
    );
  };

  const renderTag = (label: string, className: string) => (
    <span
      className={`inline-flex items-center rounded-full px-2 py-1 text-[11px] font-medium ${className}`}
    >
      {label}
    </span>
  );

  const renderListItem = (item: {
    key: string;
    title: string;
    poster: string;
    year?: string;
    type: 'movie' | 'tv';
    episodes?: number;
    sourceName?: string;
    sourceNames?: string[];
    doubanId?: number;
    desc?: string;
    vodRemarks?: string;
    isAggregate?: boolean;
    source?: string;
    id?: string;
    query?: string;
  }) => {
    const yearText = item.year && item.year !== 'unknown' ? item.year : '';
    const sourceTags = item.isAggregate
      ? Array.from(new Set(item.sourceNames || []))
      : item.sourceName
      ? [item.sourceName]
      : [];
    const isExpanded = !!expandedSourceTags[item.key];
    const maxVisibleSourceTags = 3;
    const visibleSourceTags = isExpanded
      ? sourceTags
      : sourceTags.slice(0, maxVisibleSourceTags);
    const hiddenSourceCount = Math.max(
      0,
      sourceTags.length - visibleSourceTags.length
    );
    const description = (item.desc || '').trim();
    const itemUrl = getSearchResultUrl({
      title: item.title,
      year: item.year,
      type: item.type,
      source: item.source,
      id: item.id,
      query: item.query,
      isAggregate: item.isAggregate,
    });

    return (
      <article key={item.key} className='f1-search-list-row group'>
        <Link href={itemUrl} prefetch={false} onClick={() => savePartialCacheForPlayback()} className='f1-search-list-main'>
        <div className='f1-search-list-content flex items-start gap-4'>
          <div className='f1-search-list-poster relative h-32 w-24 shrink-0 overflow-hidden rounded-xl bg-gray-100 dark:bg-gray-800'>
            <ProxyImage
              originalSrc={item.poster}
              alt={item.title}
              className='h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]'
              loading='lazy'
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setPreviewImage({
                  url: processImageUrl(item.poster),
                  alt: item.title,
                });
              }}
            />
          </div>

          <div className='min-w-0 flex-1'>
            <div className='flex items-start justify-between gap-3'>
              <div className='min-w-0'>
                <h3 className='line-clamp-2 text-base font-semibold text-gray-900 dark:text-gray-100'>
                  {item.title}
                </h3>
                <div className='mt-2 flex flex-wrap gap-2'>
                  {renderTag(
                    item.type === 'movie' ? '电影' : '剧集',
                    'bg-green-50 text-green-700 dark:bg-green-900/30 dark:text-green-300'
                  )}
                  {yearText &&
                    renderTag(
                      yearText,
                      'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
                    )}
                  {item.episodes &&
                    item.episodes > 0 &&
                    renderTag(
                      `${item.episodes}集`,
                      'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
                    )}
                  {item.vodRemarks &&
                    renderTag(
                      item.vodRemarks,
                      'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
                    )}
                  {item.doubanId &&
                    item.doubanId > 0 &&
                    renderTag(
                      '豆瓣',
                      "bg-apex-selected text-apex-accent-on-soft dark:bg-apex-selected/30 dark:text-apex-accent-on-soft"
                    )}
                </div>
              </div>
            </div>

            {description && (
              <p className='mt-3 line-clamp-3 text-sm leading-6 text-gray-600 dark:text-gray-400'>
                {description}
              </p>
            )}
          </div>
        </div>
        <span className='f1-search-list-play'><Play size={14} aria-hidden />立即播放</span>
        </Link>

        {sourceTags.length > 0 && (
          <div
            className={`mt-3 flex gap-2 ${
              isExpanded ? 'flex-wrap' : 'flex-nowrap overflow-hidden'
            }`}
          >
            {visibleSourceTags.map((sourceName) => (
              <span
                key={`${item.key}-${sourceName}`}
                className='inline-flex max-w-full shrink-0 items-center truncate rounded-full border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300'
                title={sourceName}
              >
                {sourceName}
              </span>
            ))}
            {hiddenSourceCount > 0 && (
              <button
                type='button'
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedSourceTags((prev) => ({
                    ...prev,
                    [item.key]: true,
                  }));
                }}
                className='inline-flex shrink-0 items-center rounded-full border border-green-200 bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700 transition-colors hover:bg-green-100 dark:border-green-800 dark:bg-green-900/30 dark:text-green-300 dark:hover:bg-green-900/50'
                aria-label={`展开剩余${hiddenSourceCount}个来源`}
              >
                +{hiddenSourceCount}
              </button>
            )}
          </div>
        )}
      </article>
    );
  };

  // 监听选项卡切换，自动执行搜索
  useEffect(() => {
    // 如果切换到网盘搜索选项卡，且有搜索关键词，且已显示结果，则触发搜索
    if (activeTab === 'pansou' && searchQuery.trim() && showResults) {
      setTriggerPansouSearch((prev) => !prev);
    }
    // 如果切换到 ACG 磁力搜索选项卡，且有搜索关键词，且已显示结果，则触发搜索
    if (activeTab === 'acg' && searchQuery.trim() && showResults) {
      setTriggerAcgSearch((prev) => !prev);
    }
  }, [activeTab]);

  useEffect(() => {
    // 获取用户权限
    const authInfo = getAuthInfoFromBrowserCookie();
    setUserRole(authInfo?.role || null);
    const runtimeConfig = (window as any).RUNTIME_CONFIG || {};
    setNetdiskSearchEnabled(!!runtimeConfig.NETDISK_SEARCH_ENABLED);
    setMagnetSearchEnabled(!!runtimeConfig.MAGNET_SEARCH_ENABLED);
    // 与首页口径一致：未显式关闭即为启用
    setSourceSearchEnabled(runtimeConfig.ENABLE_SOURCE_SEARCH !== false);
    setAiEnabled(!!runtimeConfig.AI_ENABLED && !!runtimeConfig.AI_ENABLE_HOMEPAGE_ENTRY);
    const hasPrivateLibrary = !!runtimeConfig.PRIVATE_LIBRARY_ENABLED;
    setPrivateLibrarySearchEnabled(hasPrivateLibrary);
    // 无私人影库权限时，强制关闭"只搜私人影库"（防止 localStorage 残留旧设置继续过滤）
    if (!hasPrivateLibrary) {
      setPrivateLibraryOnly(false);
    }
    setFeatureFlagsReady(true);

    // 初始化繁体转简体转换器
    if (typeof window !== 'undefined') {
      loadTraditionalToSimplifiedConverter()
        .then((converter) => {
          converterRef.current = converter;
          setConverterReady(true);
        })
        .catch(() => {
          setConverterReady(true); // 即使失败也设置为 true，避免阻塞
        });
    } else {
      setConverterReady(true);
    }

    // 初始加载搜索历史
    getSearchHistory().then(setSearchHistory);

    // 读取流式搜索设置
    if (typeof window !== 'undefined') {
      setUseFluidSearch(readLocalSetting('fluidSearch'));

      const savedPrivateLibraryOnly = localStorage.getItem(
        'searchPrivateLibraryOnly'
      );
      // /under 特殊源入口只搜影视源，一律关掉「只搜私人影库」（跳过 localStorage 恢复）
      if (!isSpecialEntry && savedPrivateLibraryOnly !== null) {
        setPrivateLibraryOnly(savedPrivateLibraryOnly === 'true');
      }
      privateLibraryOnlyLoadedRef.current = true;
      setPrivateLibraryOnlyReady(true);
    }

    // 监听搜索历史更新事件
    const unsubscribe = subscribeToDataUpdates(
      'searchHistoryUpdated',
      (newHistory: string[]) => {
        setSearchHistory(newHistory);
      }
    );

    // 获取滚动位置的函数（兼容 body 与 window 滚动容器）
    const getScrollTop = () => {
      return (
        document.body.scrollTop ||
        document.documentElement.scrollTop ||
        window.scrollY ||
        0
      );
    };

    // 仅通过 passive scroll 监听更新回到顶部按钮显隐
    const handleScroll = () => {
      const shouldShow = getScrollTop() > 300;
      setShowBackToTop((prev) => (prev === shouldShow ? prev : shouldShow));
    };

    handleScroll();
    document.body.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      unsubscribe();
      document.body.removeEventListener('scroll', handleScroll);
      window.removeEventListener('scroll', handleScroll);
    };
  }, []);

  useEffect(() => {
    if (!featureFlagsReady) return;

    const typeParam = searchParams.get('type');
    const query = searchParams.get('q');

    if (isSpecialEntry) {
      // /under 特殊源入口只有影视搜索；忽略 URL 里的 type
      setActiveTab('video');
    } else if (typeParam === 'pansou') {
      if (netdiskSearchEnabled) {
        setActiveTab('pansou');
      } else {
        setActiveTab('video');
      }
    } else if (typeParam === 'acg') {
      if (magnetSearchEnabled) {
        setActiveTab('acg');
      } else {
        setActiveTab('video');
      }
    } else {
      setActiveTab('video');
    }


  }, [
    searchParams,
    netdiskSearchEnabled,
    magnetSearchEnabled,
    featureFlagsReady,
  ]);

  const resetSearchState = useCallback(() => {
    currentQueryRef.current = '';
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
    if (flushTimerRef.current) clearTimeout(flushTimerRef.current);
    flushTimerRef.current = null;
    pendingResultsRef.current = [];
    groupRefs.current.clear();
    groupStatsRef.current.clear();
    setSearchQuery('');
    setSearchResults([]);
    setSearchError('');
    setFilterAgg({ source: 'all', title: 'all', year: 'all', yearOrder: 'none' });
    setFilterAll({ source: 'all', title: 'all', year: 'all', yearOrder: 'none' });
    setShowResults(false);
    setShowSuggestions(false);
    setShowHistoryDropdown(false);
    setIsLoading(false);
    setIsFromCache(false);
    setTotalSources(0);
    setCompletedSources(0);
    setAdvancedOpen(false);
    setExpandedSourceTags({});
  }, []);

  const clearSearch = () => {
    resetSearchState();
    router.replace(activeTab === 'video' ? searchBase : searchBase + '?type=' + activeTab, { scroll: false });
    document.getElementById('searchInput')?.focus();
    setShowHistoryDropdown(true);
  };

  useEffect(() => {
    // 等待转换器和私人影库搜索设置初始化完成
    if (!converterReady || !privateLibraryOnlyReady) {
      return;
    }

    // 当搜索参数变化时更新搜索状态
    let query = searchParams.get('q') || '';

    // 如果开启了繁体转简体，进行转换
    if (query && typeof window !== 'undefined') {
      const searchTraditionalToSimplified = localStorage.getItem(
        'searchTraditionalToSimplified'
      );

      if (searchTraditionalToSimplified === 'true' && converterRef.current) {
        try {
          const originalQuery = query;
          query = converterRef.current(query);

          // 如果转换后的文本与原文本不同，更新 URL
          if (originalQuery !== query) {
            const trimmedConverted = query.trim();
            // 使用 replace 而不是 push，避免在历史记录中留下繁体版本
            router.replace(
              `${searchBase}?q=${encodeURIComponent(trimmedConverted)}${
                searchParams.get('type')
                  ? `&type=${searchParams.get('type')}`
                  : ''
              }`
            );
            return; // 等待 URL 更新后重新触发此 effect
          }
        } catch (error) {
          console.error('[URL参数监听] 繁体转简体转换失败:', error);
        }
      }
    }

    currentQueryRef.current = query.trim();
    const isForcedRefresh = refreshToken !== handledRefreshTokenRef.current;
    handledRefreshTokenRef.current = refreshToken;

    const typeParam = searchParams.get('type');
    const isVideoSearchType = !typeParam || typeParam === 'video';

    if (!isVideoSearchType) {
      if (eventSourceRef.current) {
        try {
          eventSourceRef.current.close();
        } catch {}
        eventSourceRef.current = null;
      }
      pendingResultsRef.current = [];
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      setIsLoading(false);
      setSearchResults([]);
      setTotalSources(0);
      setCompletedSources(0);
      setIsFromCache(false);
      if (query) {
        setSearchQuery(query);
        setShowResults(true);
        setShowSuggestions(false);
        addSearchHistory(query);
      } else {
        setShowResults(false);
        setShowSuggestions(false);
      }
      return;
    }

    if (query) {
      setSearchQuery(query);

      const trimmed = query.trim();

      // 检查是否有缓存且不是强制刷新
      if (!isForcedRefresh) {
        const cachedResults = getCachedResults(trimmed);
        if (cachedResults && cachedResults.length > 0) {
          // 使用缓存的结果
          setIsLoading(false); // 先设置加载状态为 false
          setSearchResults(cachedResults);
          setShowResults(true);
          setTotalSources(1);
          setCompletedSources(1);
          setShowSuggestions(false);
          setIsFromCache(true); // 标记为缓存结果
          // 保存到搜索历史
          addSearchHistory(query);
          return;
        }
      }

      // 如果是强制刷新，清除缓存
      if (isForcedRefresh) {
        clearCachedResults(trimmed);
      }

      // 开始新搜索时，重置缓存标记
      setIsFromCache(false);

      // 新搜索：关闭旧连接并清空结果
      if (eventSourceRef.current) {
        try {
          eventSourceRef.current.close();
        } catch {}
        eventSourceRef.current = null;
      }
      setSearchError('');
      // 先设置加载状态，再清空结果，避免短暂显示"暂无搜索结果"
      setIsLoading(true);
      setShowResults(true);
      setSearchResults([]);
      setTotalSources(0);
      setCompletedSources(0);
      // 清理缓冲
      pendingResultsRef.current = [];
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }

      // 每次搜索时重新读取设置，确保使用最新的配置
      let currentFluidSearch = useFluidSearch;
      if (typeof window !== 'undefined') {
        const savedFluidSearch = localStorage.getItem('fluidSearch');
        if (savedFluidSearch !== null) {
          currentFluidSearch = readLocalSetting('fluidSearch');
        } else {
          const defaultFluidSearch =
            (window as any).RUNTIME_CONFIG?.FLUID_SEARCH !== false;
          currentFluidSearch = defaultFluidSearch;
        }
      }

      // 如果读取的配置与当前状态不同，更新状态
      if (currentFluidSearch !== useFluidSearch) {
        setUseFluidSearch(currentFluidSearch);
      }

      if (currentFluidSearch) {
        // 流式搜索：打开新的流式连接
        const searchUrl = `/api/search/ws?q=${encodeURIComponent(trimmed)}${
          privateLibraryOnly ? '&privateOnly=1' : ''
        }`;
        const es = new EventSource(appendSpecialSourceParam(searchUrl));
        eventSourceRef.current = es;

        let sourceFailures = 0;
        es.onmessage = (event) => {
          if (!event.data) return;
          try {
            const payload = JSON.parse(event.data);
            if (currentQueryRef.current !== trimmed) return;
            switch (payload.type) {
              case 'start':
                setTotalSources(payload.totalSources || 0);
                setCompletedSources(0);
                break;
              case 'source_result': {
                setCompletedSources((prev) => prev + 1);
                if (
                  Array.isArray(payload.results) &&
                  payload.results.length > 0
                ) {
                  // 缓冲新增结果，节流刷入，避免频繁重渲染导致闪烁
                  const activeYearOrder =
                    viewMode === 'agg'
                      ? filterAgg.yearOrder
                      : filterAll.yearOrder;
                  const incoming: SearchResult[] =
                    activeYearOrder === 'none'
                      ? sortBatchForNoOrder(payload.results as SearchResult[])
                      : (payload.results as SearchResult[]);
                  pendingResultsRef.current.push(...incoming);
                  if (!flushTimerRef.current) {
                    flushTimerRef.current = window.setTimeout(() => {
                      const toAppend = pendingResultsRef.current;
                      pendingResultsRef.current = [];
                      startTransition(() => {
                        setSearchResults((prev) => prev.concat(toAppend));
                      });
                      flushTimerRef.current = null;
                    }, 80);
                  }
                }
                break;
              }
              case 'source_error':
                sourceFailures += 1;
                reportAppError(new Error('视频源请求失败'), '搜索视频源');
                setSearchError(formatAppError(new Error('部分视频源请求失败，请重试或更换视频源'), '搜索视频源'));
                setCompletedSources((prev) => prev + 1);
                break;
              case 'complete':
                setCompletedSources(payload.completedSources || totalSources);
                // 完成前确保将缓冲写入
                if (pendingResultsRef.current.length > 0) {
                  const toAppend = pendingResultsRef.current;
                  pendingResultsRef.current = [];
                  if (flushTimerRef.current) {
                    clearTimeout(flushTimerRef.current);
                    flushTimerRef.current = null;
                  }
                  startTransition(() => {
                    setSearchResults((prev) => {
                      const newResults = prev.concat(toAppend);
                      // 缓存完整的搜索结果
                      if (!sourceFailures) setCachedResults(trimmed, newResults);
                      return newResults;
                    });
                  });
                } else {
                  // 即使没有待写入的缓冲，也缓存当前结果
                  setSearchResults((prev) => {
                    if (!sourceFailures) setCachedResults(trimmed, prev);
                    return prev;
                  });
                }
                setIsLoading(false);
                try {
                  es.close();
                } catch {}
                if (eventSourceRef.current === es) {
                  eventSourceRef.current = null;
                }
                break;
            }
          } catch {}
        };

        es.onerror = () => {
          if (currentQueryRef.current !== trimmed || eventSourceRef.current !== es) return;
          const error = new Error('NetworkError');
          reportAppError(error, '搜索视频');
          setSearchError(formatAppError(error, '搜索视频'));
          setIsLoading(false);
          // 错误时也清空缓冲
          if (pendingResultsRef.current.length > 0) {
            const toAppend = pendingResultsRef.current;
            pendingResultsRef.current = [];
            if (flushTimerRef.current) {
              clearTimeout(flushTimerRef.current);
              flushTimerRef.current = null;
            }
            startTransition(() => {
              setSearchResults((prev) => prev.concat(toAppend));
            });
          }
          try {
            es.close();
          } catch {}
          if (eventSourceRef.current === es) {
            eventSourceRef.current = null;
          }
        };
      } else {
        // 传统搜索：使用普通接口
        const searchUrl = `/api/search?q=${encodeURIComponent(trimmed)}${
          privateLibraryOnly ? '&privateOnly=1' : ''
        }`;
        fetch(appendSpecialSourceParam(searchUrl))
          .then((response) => readJsonResponse<any>(response, '搜索视频'))
          .then((data) => {
            if (currentQueryRef.current !== trimmed) return;

            if (data.results && Array.isArray(data.results)) {
              const activeYearOrder =
                viewMode === 'agg' ? filterAgg.yearOrder : filterAll.yearOrder;
              const results: SearchResult[] =
                activeYearOrder === 'none'
                  ? sortBatchForNoOrder(data.results as SearchResult[])
                  : (data.results as SearchResult[]);

              setSearchResults(results);
              // 缓存搜索结果
              setCachedResults(trimmed, results);
              setTotalSources(1);
              setCompletedSources(1);
            }
            setIsLoading(false);
          })
          .catch((error) => {
            if (currentQueryRef.current === trimmed) {
              reportAppError(error, '搜索视频');
              setSearchError(formatAppError(error, '搜索视频'));
              setIsLoading(false);
            }
          });
      }
      setShowSuggestions(false);

      // 保存到搜索历史 (事件监听会自动更新界面)
      addSearchHistory(query);
    } else {
      resetSearchState();
    }
  }, [
    searchParams,
    refreshToken,
    converterReady,
    privateLibraryOnlyReady,
    privateLibraryOnly,
  ]);

  useEffect(() => {
    if (!featureFlagsReady) return;

    const typeParam = searchParams.get('type');
    const query = searchParams.get('q');
    if (!query || !query.trim()) return;

    if (typeParam === 'pansou' && netdiskSearchEnabled) {
      setSearchQuery(query);
      setShowResults(true);
      setTimeout(() => {
        setTriggerPansouSearch((prev) => !prev);
      }, 100);
    } else if (typeParam === 'acg' && magnetSearchEnabled) {
      setSearchQuery(query);
      setShowResults(true);
      setTimeout(() => {
        setTriggerAcgSearch((prev) => !prev);
      }, 100);
    }
  }, [
    searchParams,
    netdiskSearchEnabled,
    magnetSearchEnabled,
    featureFlagsReady,
  ]);

  // 组件卸载时，关闭可能存在的连接
  useEffect(() => {
    return () => {
      if (eventSourceRef.current) {
        try {
          eventSourceRef.current.close();
        } catch {}
        eventSourceRef.current = null;
      }
      if (flushTimerRef.current) {
        clearTimeout(flushTimerRef.current);
        flushTimerRef.current = null;
      }
      pendingResultsRef.current = [];
    };
  }, []);

  // 输入框内容变化时触发，显示搜索建议
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    if (!value.trim()) {
      clearSearch();
      return;
    }
    setSearchQuery(value);
    setShowHistoryDropdown(false);

    if (value.trim()) {
      setShowSuggestions(true);
    } else {
      setShowSuggestions(false);
    }
  };

  // 搜索框聚焦时触发，显示搜索建议
  const handleInputFocus = () => {
    setShowHistoryDropdown(true);
    setShowSuggestions(false);
  };

  const submitSearchQuery = (rawQuery: string) => {
    setShowHistoryDropdown(false);
    let trimmed = rawQuery.trim().replace(/\s+/g, ' ');
    if (!trimmed) return;

    // 如果开启了繁体转简体，进行转换
    if (typeof window !== 'undefined') {
      const searchTraditionalToSimplified = localStorage.getItem(
        'searchTraditionalToSimplified'
      );
      if (searchTraditionalToSimplified === 'true' && converterRef.current) {
        try {
          trimmed = converterRef.current(trimmed);
        } catch (error) {
          console.error('繁体转简体转换失败:', error);
        }
      }
    }

    // 回显搜索框
    setSearchQuery(trimmed);
    setShowResults(true);
    setShowSuggestions(false);
    // 立即设置加载状态，避免显示"未找到相关结果"
    setIsLoading(true);

    // 同一个关键词重复提交时 URL 不会变化，主动刷新状态并清理旧缓存，
    // 否则 effect 不会重新执行，播放页还可能继续读取上一轮结果。
    if (activeTab === 'video' && trimmed === searchParams.get('q')?.trim()) {
      clearCachedResults(trimmed);
      setRefreshToken((prev) => prev + 1);
    }

    // 根据当前选项卡执行不同的搜索
    if (activeTab === 'video') {
      // 影视搜索
      router.push(`${searchBase}?q=${encodeURIComponent(trimmed)}&type=video`);
      // 其余由 searchParams 变化的 effect 处理
    } else if (activeTab === 'pansou') {
      // 网盘搜索 - 触发搜索
      router.push(`${searchBase}?q=${encodeURIComponent(trimmed)}&type=pansou`);
      setTriggerPansouSearch((prev) => !prev); // 切换状态来触发搜索
    } else if (activeTab === 'acg') {
      // ACG 磁力搜索 - 触发搜索
      router.push(`${searchBase}?q=${encodeURIComponent(trimmed)}&type=acg`);
      setTriggerAcgSearch((prev) => !prev);
    }
  };

  // 搜索表单提交时触发，处理搜索逻辑
  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    submitSearchQuery(searchQuery);
  };

  const handleSuggestionSelect = (suggestion: string) => {
    setShowHistoryDropdown(false);
    let processedSuggestion = suggestion;

    // 如果开启了繁体转简体，进行转换
    if (typeof window !== 'undefined') {
      const searchTraditionalToSimplified = localStorage.getItem(
        'searchTraditionalToSimplified'
      );
      if (searchTraditionalToSimplified === 'true' && converterRef.current) {
        try {
          processedSuggestion = converterRef.current(suggestion);
        } catch (error) {
          console.error('繁体转简体转换失败:', error);
        }
      }
    }

    setSearchQuery(processedSuggestion);
    setShowSuggestions(false);

    // 自动执行搜索
    setShowResults(true);
    // 立即设置加载状态，避免显示"未找到相关结果"
    setIsLoading(true);

    if (
      activeTab === 'video' &&
      processedSuggestion.trim() === searchParams.get('q')?.trim()
    ) {
      clearCachedResults(processedSuggestion);
      setRefreshToken((prev) => prev + 1);
    }

    // 根据当前选项卡执行不同的搜索
    if (activeTab === 'video') {
      // 影视搜索
      router.push(
        `${searchBase}?q=${encodeURIComponent(processedSuggestion)}&type=video`
      );
      // 其余由 searchParams 变化的 effect 处理
    } else if (activeTab === 'pansou') {
      // 网盘搜索 - 触发搜索
      router.push(
        `${searchBase}?q=${encodeURIComponent(processedSuggestion)}&type=pansou`
      );
      setTriggerPansouSearch((prev) => !prev);
    } else if (activeTab === 'acg') {
      // ACG 磁力搜索 - 触发搜索
      router.push(
        `${searchBase}?q=${encodeURIComponent(processedSuggestion)}&type=acg`
      );
      setTriggerAcgSearch((prev) => !prev);
    }
  };

  const togglePansouCloudType = (cloudType: string) => {
    setSelectedPansouCloudTypes((prev) =>
      prev.includes(cloudType)
        ? prev.filter((type) => type !== cloudType)
        : [...prev, cloudType]
    );
  };

  const calculatePansouCloudFilterPosition = () => {
    const element = pansouCloudFilterButtonRef.current;
    if (!element) return;

    const rect = element.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const padding = 16;
    const width = Math.min(320, viewportWidth - padding * 2);
    let x = rect.left;

    if (x + width > viewportWidth - padding) {
      x = viewportWidth - width - padding;
    }
    if (x < padding) {
      x = padding;
    }

    setPansouCloudFilterPosition({ x, y: rect.bottom + 8, width });
  };

  const selectedPansouCloudTypeLabels = selectedPansouCloudTypes
    .map((type) => CLOUD_TYPE_NAMES[type] || type)
    .filter(Boolean);

  const renderPansouCloudTypeFilter = () => {
    const hasFilter = selectedPansouCloudTypes.length > 0;
    const displayText = hasFilter
      ? selectedPansouCloudTypes.length === 1
        ? selectedPansouCloudTypeLabels[0]
        : `网盘类型 · ${selectedPansouCloudTypes.length}`
      : '网盘类型';

    return (
      <div className='ptv-content-in apex-search-options f1-search-mode-controls'>
        <ApexButton
          ref={pansouCloudFilterButtonRef}
          type='button'
          tone={hasFilter || pansouCloudFilterOpen ? 'primary' : 'surface'}
          size='sm'
          pull={false}
          onClick={() => {
            if (!pansouCloudFilterOpen) {
              calculatePansouCloudFilterPosition();
            }
            setPansouCloudFilterOpen((prev) => !prev);
          }}
          className='f1-search-advanced-trigger relative z-10'
          aria-expanded={pansouCloudFilterOpen}
          aria-haspopup='listbox'
          icon={
            <ChevronUp
              className={`transition-transform duration-200 ${
                pansouCloudFilterOpen ? '' : 'rotate-180'
              }`}
              aria-hidden='true'
            />
          }
          iconPosition='end'
        >
          {displayText}
        </ApexButton>
      </div>
    );
  };

  useEffect(() => {
    if (!pansouCloudFilterOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        pansouCloudFilterButtonRef.current?.contains(target) ||
        pansouCloudFilterDropdownRef.current?.contains(target)
      ) {
        return;
      }
      setPansouCloudFilterOpen(false);
    };

    const handleScroll = () => setPansouCloudFilterOpen(false);
    const handleResize = () => calculatePansouCloudFilterPosition();

    document.addEventListener('mousedown', handleClickOutside);
    document.body.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.body.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
    };
  }, [pansouCloudFilterOpen]);

  // 返回顶部功能
  const scrollToTop = () => {
    try {
      // 根据调试结果，真正的滚动容器是 document.body
      document.body.scrollTo({
        top: 0,
        behavior: smoothScrollBehavior(),
      });
    } catch (error) {
      // 如果平滑滚动完全失败，使用立即滚动
      document.body.scrollTop = 0;
    }
  };

  // 处理标签切换
  const handleTabChange = (newTab: 'video' | 'pansou' | 'acg') => {
    setActiveTab(newTab);

    // 如果有搜索关键词，更新 URL
    const currentQuery = searchParams.get('q');
    if (currentQuery) {
      router.push(
        `${searchBase}?q=${encodeURIComponent(currentQuery)}&type=${newTab}`
      );
    }
  };

  const activeFilters = viewMode === 'agg' ? filterAgg : filterAll;
  const currentFilterCategories = viewMode === 'agg' ? filterOptions.categoriesAgg : filterOptions.categoriesAll;
  const selectedFilterChips = (['source', 'title', 'year', 'yearOrder'] as const)
    .filter((key) => activeFilters[key] !== (key === 'yearOrder' ? 'none' : 'all'))
    .map((key) => {
      const value = activeFilters[key];
      const label = key === 'yearOrder'
        ? value === 'desc' ? '年份由新到旧' : '年份由旧到新'
        : currentFilterCategories.find((category) => category.key === key)?.options.find((option) => option.value === value)?.label || value;
      return { key, label };
    });
  const clearFilterChip = (key: 'source' | 'title' | 'year' | 'yearOrder') => {
    const next = { ...activeFilters };
    if (key === 'yearOrder') next.yearOrder = 'none';
    else next[key] = 'all';
    if (viewMode === 'agg') setFilterAgg(next);
    else setFilterAll(next);
  };
  const resetSearchFilters = () => {
    setFilterAgg({ source: 'all', title: 'all', year: 'all', yearOrder: 'none' });
    setFilterAll({ source: 'all', title: 'all', year: 'all', yearOrder: 'none' });
  };
  return (
    <PageLayout activePath={searchBase}>
      <div className='ptv-search-page f1-search-page overflow-visible' data-search-state={showResults ? 'results' : 'idle'}>
        {/* 搜索框 */}
        <div className='apex-search-controls f1-search-console'>
          {!showResults && (
            <div className='f1-search-intro'>
              <div className='f1-search-intro-brand' aria-hidden='true'>
                <span>APEX TV</span>
                <span>SEARCH &amp; DISCOVER</span>
              </div>
              <span className='f1-search-intro-hint'>
                {isSpecialEntry
                  ? '特殊源全站影视检索'
                  : activeTab === 'pansou'
                  ? '多网盘资源聚合检索'
                  : activeTab === 'acg'
                  ? '动漫磁力与字幕组检索'
                  : privateLibraryOnly
                  ? '仅检索私人影库资源'
                  : '片名 · 剧集 · 动漫 · 综艺全站检索'}
              </span>
            </div>
          )}
          <h1 className='sr-only'>搜索影片</h1>
          <form onSubmit={handleSearch} role='search' aria-label='搜索影片' className='ptv-search-form mx-auto'>
            <div className='f1-search-field relative' ref={searchFieldRef}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setShowHistoryDropdown(false);
              }}>
              <Search className='absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-400 dark:text-gray-500' />
              <input
                id='searchInput'
                type='text'
                value={searchQuery}
                onChange={handleInputChange}
                onFocus={handleInputFocus}
                onClick={handleInputFocus}
                aria-expanded={showHistoryDropdown || showSuggestions}
                aria-controls={showHistoryDropdown ? 'search-history-dropdown' : showSuggestions ? 'search-suggestions-list' : undefined}
                placeholder={activeTab === 'pansou' ? '搜索网盘资源、片名…' : activeTab === 'acg' ? '搜索动漫、磁力资源…' : privateLibraryOnly ? '搜索私人影库中的片名…' : '搜索电影、剧集、演唱会…'}
                role='combobox'
                aria-haspopup={showHistoryDropdown ? 'dialog' : 'listbox'}
                aria-autocomplete='list'
                aria-activedescendant={showSuggestions && !showHistoryDropdown ? activeSuggestionId : undefined}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && event.nativeEvent.isComposing) { event.preventDefault(); return; }
                  if (showHistoryDropdown && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
                    const entries = searchFieldRef.current?.querySelectorAll<HTMLButtonElement>('.f1-history-query');
                    if (entries?.length) { event.preventDefault(); entries[event.key === 'ArrowDown' ? 0 : entries.length - 1].focus(); }
                  }
                  if (event.key === 'Escape') { setShowHistoryDropdown(false); setShowSuggestions(false); }
                }}
                aria-label={activeTab === 'pansou' ? '搜索网盘资源' : activeTab === 'acg' ? '搜索动漫磁力资源' : '搜索片名、剧集或演唱会'}
                autoComplete='off'
                className="w-full h-12 rounded-lg bg-gray-50/80 py-3 pl-10 pr-12 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-apex-accent focus:bg-white border border-gray-200/50 shadow-sm dark:bg-gray-800 dark:text-gray-300 dark:placeholder-gray-500 dark:focus:bg-gray-700 dark:border-gray-700"
              />

              {/* 清除按钮 */}
              {searchQuery && (
                <button
                  type='button'
                  onClick={clearSearch}
                  className='ptv-search-clear absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors dark:text-gray-500 dark:hover:text-gray-300'
                  aria-label='清除搜索内容'
                >
                  <X className='h-5 w-5' />
                </button>
              )}

              {/* 搜索建议 */}
              <SearchSuggestions
                query={searchQuery}
                onActiveChange={setActiveSuggestionId}
                isVisible={showSuggestions && !showHistoryDropdown}
                onSelect={handleSuggestionSelect}
                onClose={() => setShowSuggestions(false)}
                onEnterKey={() => {
                  // 当用户按回车键时，复用表单提交逻辑（包含繁简转换与同词刷新清缓存）
                  submitSearchQuery(searchQuery);
                }}
              />
              {historyDropdownPresence.mounted && (
                <section id='search-history-dropdown' ref={(element) => { element?.toggleAttribute('inert', !showHistoryDropdown); }} className={`f1-search-history-dropdown ${historyDropdownPresence.closing ? 'ptv-pop-out' : 'ptv-pop-in'}`} aria-label='搜索历史' role='dialog' aria-hidden={!showHistoryDropdown} onKeyDown={(event) => {
                  if (event.key === 'Escape') { event.preventDefault(); document.getElementById('searchInput')?.focus(); setShowHistoryDropdown(false); }
                  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                    const entries = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.f1-history-query'));
                    if (entries.length) { event.preventDefault(); const index = entries.indexOf(document.activeElement as HTMLButtonElement); entries[(index + (event.key === 'ArrowDown' ? 1 : entries.length - 1) + entries.length) % entries.length]?.focus(); }
                  }
                }}>
                  <header>
                    <h2><History size={16} aria-hidden />搜索历史</h2>
                    {searchHistory.length > 0 && <button type='button' onClick={() => { clearSearchHistory(); setShowAllHistory(false); }}>清空历史</button>}
                  </header>
                  {searchHistory.length === 0 ? <p className='f1-search-history-empty'>暂无搜索记录，搜索后会自动保存在这里。</p> : (
                    <ul>
                      {(showAllHistory ? searchHistory : searchHistory.slice(0, 8)).map((item) => (
                        <li key={item}>
                          <button type='button' className='f1-history-query' onClick={() => handleSuggestionSelect(item)}>
                            <History size={14} aria-hidden /><span>{item}</span>
                          </button>
                          <button type='button' className='f1-history-remove' aria-label={`删除历史：${item}`} onClick={() => deleteSearchHistory(item)}><X size={14} aria-hidden /></button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {searchHistory.length > 8 && (
                    <button
                      type='button'
                      className='f1-history-expand'
                      aria-expanded={showAllHistory}
                      onClick={() => setShowAllHistory((value) => !value)}
                    >
                      {showAllHistory ? (
                        '收起历史'
                      ) : (
                        <>
                          查看全部 <AnimatedNumber value={searchHistory.length} /> 条历史
                        </>
                      )}
                    </button>
                  )}
                </section>
              )}
            </div>
            <ApexButton
              type='submit'
              tone='primary'
              size='lg'
              icon={<Search aria-hidden='true' />}
              iconPosition='start'
              aria-label='搜索'
              className='f1-search-submit-btn w-12 !px-0 md:w-auto md:!px-6'
            >
              <span className='hidden md:inline'>搜索</span>
            </ApexButton>
          </form>

          <div className='f1-search-mode-bar'>
          {/* 选项卡：特殊源入口（/under）只有影视搜索，整块隐藏 */}
          {!isSpecialEntry && (
            <div className='f1-search-source-tabs'>
              <CapsuleSwitch
                ariaLabel='切换搜索类型'
                options={[
                  {
                    label: '影视搜索',
                    value: 'video',
                    icon: <Film size={16} />,
                  },
                  ...(netdiskSearchEnabled
                    ? [
                        {
                          label: '网盘搜索',
                          value: 'pansou' as const,
                          icon: <HardDrive size={16} />,
                        },
                      ]
                    : []),
                  ...(magnetSearchEnabled
                    ? [
                        {
                          label: '动漫磁力',
                          value: 'acg' as const,
                          icon: <Magnet size={16} />,
                        },
                      ]
                    : []),
                ]}
                active={activeTab}
                onChange={(value) =>
                  handleTabChange(value as 'video' | 'pansou' | 'acg')
                }
              />
            </div>
          )}

          {/* 特殊源入口（/under）：不挂网盘/磁力 tab，改为提供一个「源站寻片」
              特殊源版本的入口；进入后只浏览/搜索特殊源。
              href 直接写死 special=1：本块只在 /under 渲染，用
              appendSpecialSourceParam 会在 SSR（无 window）与客户端首帧不一致 */}
          {isSpecialEntry && sourceSearchEnabled && (
            <div className='f1-search-entry-link'>
              <ApexButton
                asChild
                tone='surface'
                size='sm'
                pull={false}
                icon={<ListVideo aria-hidden='true' />}
                iconPosition='start'
              >
                <Link href='/source-search?special=1' prefetch={false}>
                  源站寻片
                </Link>
              </ApexButton>
            </div>
          )}

          {activeTab === 'pansou' &&
            netdiskSearchEnabled &&
            renderPansouCloudTypeFilter()}

          {activeTab === 'acg' && magnetSearchEnabled && (
            <div className='f1-search-mode-controls ptv-content-in'>
              <AcgSearch keyword={searchQuery} controlsOnly />
            </div>
          )}

          {activeTab === 'video' && !showResults && (
            <div className='ptv-content-in apex-search-options f1-search-mode-controls'>
              <div className='relative'>
                <ApexButton
                  ref={(el) => {
                    if (el) advancedButtonRefs.current[0] = el;
                  }}
                  type='button'
                  tone={advancedOpen ? 'primary' : 'surface'}
                  size='sm'
                  pull={false}
                  onClick={() => setAdvancedOpen((prev) => !prev)}
                  className='f1-search-advanced-trigger'
                  aria-expanded={advancedOpen}
                  aria-haspopup='dialog'
                  aria-label='高级搜索选项'
                  icon={
                    <ChevronUp
                      className={`transition-transform ${
                        advancedOpen ? '' : 'rotate-180'
                      }`}
                      aria-hidden='true'
                    />
                  }
                  iconPosition='end'
                >
                  高级
                </ApexButton>
                {advancedPresence.mounted && (
                  <div
                    ref={(el) => {
                      if (el) {
                        advancedDropdownRefs.current[0] = el;
                        el.toggleAttribute('inert', !advancedOpen);
                      }
                    }}
                    aria-hidden={!advancedOpen}
                    className={`f1-search-advanced-panel ptv-popover ${advancedPresence.closing ? 'ptv-pop-out' : 'ptv-pop-in'} origin-top-right absolute right-0 z-[200] mt-2 w-56 p-3`}
                  >
                    <label className='flex cursor-pointer select-none items-center justify-between gap-3 rounded-lg px-1.5 py-2 hover:bg-apex-soft/60'>
                      <span className='text-sm text-apex-text'>
                        聚合
                      </span>
                      <div className='relative'>
                        <input
                          type='checkbox'
                          className='peer sr-only'
                          checked={viewMode === 'agg'}
                          onChange={() =>
                            setViewMode(viewMode === 'agg' ? 'all' : 'agg')
                          }
                        />
                        <div className='h-5 w-9 rounded-full bg-apex-soft border border-apex-line transition-colors peer-checked:bg-apex-action peer-checked:border-transparent'></div>
                        <div data-switch-thumb='' className='absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-4'></div>
                      </div>
                    </label>
                    {privateLibrarySearchEnabled && !isSpecialEntry && (
                      <label className='flex cursor-pointer select-none items-center justify-between gap-3 rounded-lg px-1.5 py-2 hover:bg-apex-soft/60'>
                        <span className='text-sm text-apex-text'>
                          只搜私人影库
                        </span>
                        <div className='relative'>
                          <input
                            type='checkbox'
                            className='peer sr-only'
                            checked={privateLibraryOnly}
                            onChange={(e) =>
                              setPrivateLibraryOnly(e.target.checked)
                            }
                          />
                          <div className='h-5 w-9 rounded-full bg-apex-soft border border-apex-line transition-colors peer-checked:bg-apex-action peer-checked:border-transparent'></div>
                          <div data-switch-thumb='' className='absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-4'></div>
                        </div>
                      </label>
                    )}
                    
                  </div>
                )}
              </div>
            </div>
          )}

          </div>

          {!showResults && searchHistory.length > 0 && (
            <div className='f1-search-recent-strip' aria-label='最近搜索'>
              <span className='f1-search-recent-label'>
                <History size={13} aria-hidden />
                <span>最近</span>
              </span>
              <div className='f1-search-recent-list'>
                {searchHistory.slice(0, 6).map((item) => (
                  <span key={item} className='f1-search-recent-chip'>
                    <button
                      type='button'
                      className='f1-search-recent-query'
                      onClick={() => handleSuggestionSelect(item)}
                      title={item}
                    >
                      {item}
                    </button>
                    <button
                      type='button'
                      className='f1-search-recent-remove'
                      aria-label={`删除历史：${item}`}
                      onClick={() => deleteSearchHistory(item)}
                    >
                      <X size={12} aria-hidden />
                    </button>
                  </span>
                ))}
              </div>
              <div className='f1-search-recent-actions'>
                {searchHistory.length > 6 && (
                  <button
                    ref={historyMoreBtnRef}
                    type='button'
                    className='f1-search-recent-more'
                    aria-expanded={showHistoryDropdown}
                    onClick={() => {
                      setShowSuggestions(false);
                      setShowAllHistory(true);
                      setShowHistoryDropdown((prev) => !prev);
                    }}
                  >
                    全部 (<AnimatedNumber value={searchHistory.length} />)
                  </button>
                )}
                <button
                  type='button'
                  className='f1-search-recent-clear'
                  onClick={() => {
                    clearSearchHistory();
                    setShowAllHistory(false);
                    setShowHistoryDropdown(false);
                  }}
                >
                  清空
                </button>
              </div>
            </div>
          )}

                  {activeTab === 'video' && showResults && <div className='f1-search-tools'>
                  {/* 影视搜索结果 */}
                  {/* 标题 */}
                  <div className='f1-search-results-head'>
                    <div className='min-w-0'>
                      <h2 className='flex flex-wrap items-start gap-x-3 gap-y-1 text-xl font-bold text-gray-800 dark:text-gray-200'>
                        <span className='inline-flex items-center gap-2'>
                          <span className='f1-search-term'>{submittedSearchQuery || searchQuery}</span>
                          {isFromCache && (
                            <span className='rounded-md bg-apex-selected px-2 py-0.5 text-xs font-semibold text-apex-accent'>
                              缓存
                            </span>
                          )}
                        </span>
                        <span className='flex flex-col text-xs font-medium leading-5 text-gray-500 dark:text-gray-400'>
                          <NumberFlowGroup>
                            <span>
                              <AnimatedNumber value={resultCountMeta.visibleCount} />{' '}
                              {viewMode === 'agg' ? '部作品' : '条资源'}
                              {resultCountMeta.isFiltered && (
                                <span className='ml-1 text-gray-400 dark:text-gray-500'>
                                  / 筛选前{' '}
                                  <AnimatedNumber value={resultCountMeta.totalCount} />{' '}
                                  {resultCountMeta.unit}
                                </span>
                              )}
                            </span>
                          </NumberFlowGroup>
                          <AnimatePresence initial={false}>
                            {!isFromCache && totalSources > 0 && useFluidSearch && (
                              <m.span
                                key='streaming-status'
                                initial={{ opacity: 0, y: -4 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: -4 }}
                                transition={{ duration: F1_DUR.base, ease: F1_EASE.enter }}
                                className='inline-flex items-center gap-1'
                              >
                                <NumberFlowGroup>
                                  <span className='inline-flex items-center gap-1'>
                                    <span>
                                      源 <AnimatedNumber value={completedSources} />/
                                      <AnimatedNumber value={totalSources} />
                                    </span>
                                    {isLoading && (
                                      <span className='inline-block h-3 w-3 animate-spin rounded-full border-2 border-apex-line border-t-apex-accent'></span>
                                    )}
                                  </span>
                                </NumberFlowGroup>
                              </m.span>
                            )}
                          </AnimatePresence>
                        </span>
                      </h2>
                    </div>
                    <div className='f1-search-result-actions flex shrink-0 items-center gap-2'>
                      <GlassTabs<'card' | 'list'>
                        size='sm'
                        aria-label='结果显示方式'
                        value={resultDisplayMode}
                        onValueChange={setResultDisplayMode}
                        className='f1-search-view-tabs'
                        options={[
                          {
                            value: 'card',
                            label: '卡片',
                            icon: <Grid2x2 aria-hidden='true' />,
                            'aria-label': '切换为卡片视图',
                          },
                          {
                            value: 'list',
                            label: '列表',
                            icon: <List aria-hidden='true' />,
                            'aria-label': '切换为列表视图',
                          },
                        ]}
                      />
                      {searchQuery && (
                        <ApexButton
                          type='button'
                          tone='surface'
                          size='sm'
                          onClick={() => {
                            setRefreshToken((prev) => prev + 1);
                          }}
                          disabled={isLoading}
                          icon={
                            <RefreshCw
                              aria-hidden='true'
                              className={isLoading ? 'animate-spin' : ''}
                            />
                          }
                          iconPosition='start'
                          className='f1-search-refresh-btn w-8 !px-0 md:w-auto md:!px-4'
                          aria-label='强制刷新搜索结果'
                        >
                          <span className='hidden md:inline'>刷新</span>
                        </ApexButton>
                      )}
                    </div>
                  </div>
                  <div className='f1-search-refinements'>
                    <div className='min-w-0 flex-1'>
                      {viewMode === 'agg' ? (
                        <SearchResultFilter
                          categories={filterOptions.categoriesAgg}
                          values={filterAgg}
                          onChange={(v) => setFilterAgg(v as any)}
                        />
                      ) : (
                        <SearchResultFilter
                          categories={filterOptions.categoriesAll}
                          values={filterAll}
                          onChange={(v) => setFilterAll(v as any)}
                        />
                      )}
                    </div>
                    <div className='f1-search-advanced relative'>
                      <ApexButton
                        ref={(el) => {
                          if (el) advancedButtonRefs.current[1] = el;
                        }}
                        type='button'
                        tone={advancedOpen ? 'primary' : 'surface'}
                        size='sm'
                        pull={false}
                        onClick={() => setAdvancedOpen((prev) => !prev)}
                        className='f1-search-advanced-trigger'
                        aria-expanded={advancedOpen}
                        aria-haspopup='dialog'
                        aria-label='高级搜索选项'
                        icon={
                          <ChevronUp
                            className={`transition-transform ${
                              advancedOpen ? '' : 'rotate-180'
                            }`}
                            aria-hidden='true'
                          />
                        }
                        iconPosition='end'
                      >
                        高级
                      </ApexButton>
                      {advancedPresence.mounted && (
                        <div
                          ref={(el) => {
                            if (el) {
                              advancedDropdownRefs.current[1] = el;
                              el.toggleAttribute('inert', !advancedOpen);
                            }
                          }}
                          aria-hidden={!advancedOpen}
                          className={`f1-search-advanced-panel ptv-popover ${advancedPresence.closing ? 'ptv-pop-out' : 'ptv-pop-in'} origin-top-right absolute right-0 top-full z-[200] mt-2 w-56 p-3`}
                        >
                          <label className='flex cursor-pointer select-none items-center justify-between gap-3 rounded-lg px-1.5 py-2 hover:bg-apex-soft/60'>
                            <span className='text-sm text-apex-text'>
                              聚合
                            </span>
                            <div className='relative'>
                              <input
                                type='checkbox'
                                className='peer sr-only'
                                checked={viewMode === 'agg'}
                                onChange={() =>
                                  setViewMode(viewMode === 'agg' ? 'all' : 'agg')
                                }
                              />
                              <div className='h-5 w-9 rounded-full bg-apex-soft border border-apex-line transition-colors peer-checked:bg-apex-action peer-checked:border-transparent'></div>
                              <div data-switch-thumb='' className='absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-4'></div>
                            </div>
                          </label>
                          {privateLibrarySearchEnabled && !isSpecialEntry && (
                            <label className='flex cursor-pointer select-none items-center justify-between gap-3 rounded-lg px-1.5 py-2 hover:bg-apex-soft/60'>
                              <span className='text-sm text-apex-text'>
                                只搜私人影库
                              </span>
                              <div className='relative'>
                                <input
                                  type='checkbox'
                                  className='peer sr-only'
                                  checked={privateLibraryOnly}
                                  onChange={(e) =>
                                    setPrivateLibraryOnly(e.target.checked)
                                  }
                                />
                                <div className='h-5 w-9 rounded-full bg-apex-soft border border-apex-line transition-colors peer-checked:bg-apex-action peer-checked:border-transparent'></div>
                                <div data-switch-thumb='' className='absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform peer-checked:translate-x-4'></div>
                              </div>
                            </label>
                          )}
                          
                        </div>
                      )}
                    </div>
                  </div>

            <AnimatePresence initial={false}>
              {selectedFilterChips.length > 0 && (
                <m.div
                  key='active-filter-chips'
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: F1_DUR.base, ease: F1_EASE.enter }}
                  className='f1-search-filter-chips'
                  aria-label='已应用筛选'
                >
                  {selectedFilterChips.map((chip) => (
                    <button
                      type='button'
                      key={chip.key}
                      onClick={() => clearFilterChip(chip.key)}
                      aria-label={'移除筛选：' + chip.label}
                    >
                      <span>{chip.label}</span>
                      <X size={13} aria-hidden />
                    </button>
                  ))}
                  <button
                    type='button'
                    className='f1-search-reset-filters'
                    onClick={resetSearchFilters}
                  >
                    重置筛选
                  </button>
                </m.div>
              )}
            </AnimatePresence>
            <AnimatePresence initial={false}>
              {!isFromCache && totalSources > 0 && useFluidSearch && isLoading && (
                <m.div
                  key='source-progress'
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: F1_DUR.fast, ease: F1_EASE.enter }}
                  className='f1-search-source-progress'
                  role='progressbar'
                  aria-label='来源检索进度'
                  aria-valuemin={0}
                  aria-valuemax={totalSources}
                  aria-valuenow={Math.min(completedSources, totalSources)}
                >
                  <m.div
                    className='h-full w-full'
                    style={{
                      transformOrigin: 'left center',
                      background: 'var(--ptv-action)',
                    }}
                    initial={{ scaleX: 0 }}
                    animate={{
                      scaleX: Math.min(1, completedSources / totalSources),
                    }}
                    transition={{ duration: F1_DUR.enter, ease: F1_EASE.enter }}
                  />
                </m.div>
              )}
            </AnimatePresence>
          </div>}
</div>



        {pansouCloudFilterPresence.mounted &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              ref={pansouCloudFilterDropdownRef}
              className={`ptv-popover ${pansouCloudFilterPresence.closing ? 'ptv-pop-out' : 'ptv-pop-in'} origin-top-left fixed z-[200] max-h-[50vh] overflow-y-auto p-2`}
              style={{
                left: `${pansouCloudFilterPosition.x}px`,
                top: `${pansouCloudFilterPosition.y}px`,
                width: `${pansouCloudFilterPosition.width}px`,
              }}
            >
              <div className='grid grid-cols-3 gap-1.5 sm:grid-cols-4'>
                <button
                  type='button'
                  onClick={() => setSelectedPansouCloudTypes([])}
                  className={`rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors duration-150 ${
                    selectedPansouCloudTypes.length === 0
                      ? 'border border-apex-accent/40 bg-apex-selected text-apex-accent'
                      : 'border border-transparent text-apex-text hover:bg-apex-soft'
                  }`}
                  aria-pressed={selectedPansouCloudTypes.length === 0}
                >
                  全部类型
                </button>
                {PANSOU_CLOUD_TYPE_OPTIONS.map(({ value, label }) => {
                  const selected = selectedPansouCloudTypes.includes(value);
                  return (
                    <button
                      key={value}
                      type='button'
                      onClick={() => togglePansouCloudType(value)}
                      className={`rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors duration-150 ${
                        selected
                          ? 'border border-apex-accent/40 bg-apex-selected text-apex-accent'
                          : 'border border-transparent text-apex-text hover:bg-apex-soft'
                      }`}
                      aria-pressed={selected}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>,
            document.body
          )}

        {activeTab === 'video' && showResults && searchError && searchResults.length > 0 && <div className='f1-search-error' role='alert'>{searchError}</div>}
        {!showResults && !isSpecialEntry && activeTab === 'video' && featureFlagsReady && privateLibraryOnlyReady && !privateLibraryOnly && (
          <SearchDiscovery
            onSelect={handleSuggestionSelect}
            sourceSearchEnabled={sourceSearchEnabled}
            aiEnabled={aiEnabled}
          />
        )}
        {/* 搜索结果 */}
        <div
          className={`apex-search-results overflow-visible ${
            activeTab === 'video' && !showResults
              ? 'mt-2'
              : activeTab === 'pansou'
              ? 'mt-4'
              : 'mt-12'
          }`}
        >
          {showResults ? (
            <section key={activeTab} className='ptv-content-in mb-12'>
              {activeTab === 'video' ? (
                <>
                  {searchResults.length === 0 ? (
                    isLoading ? (
                      <div className='f1-search-empty' role='status'><div className='f1-search-busy-mark' /><h2>正在寻找匹配内容</h2><p>各来源依次返回结果，找到的内容会显示在这里。</p></div>
                    ) : (
                      <div className='f1-search-empty' role={searchError ? 'alert' : 'status'}>
                        <Search size={28} aria-hidden />
                        <h2>{searchError ? '暂时无法完成检索' : '暂未找到匹配内容'}</h2>
                        <p>{searchError || '可以缩短片名、尝试其他译名，或切换搜索方式。'}</p>
                        <ApexButton
                          type='button'
                          tone='surface'
                          size='md'
                          onClick={() => {
                            if (searchError) setRefreshToken((prev) => prev + 1);
                            else document.getElementById('searchInput')?.focus();
                          }}
                        >
                          {searchError ? '重新检索' : '调整关键词'}
                        </ApexButton>
                      </div>
                    )
                  ) : (
                    (() => {
                      const gridClassName =
                        'apex-poster-grid';

                      const listClassName = 'f1-search-result-list';

                      const resultChildren =
                        viewMode === 'agg'
                          ? filteredAggResults.map(([mapKey, group]) => {
                              const title = group[0]?.title || '';
                              const poster = group[0]?.poster || '';
                              const year = group[0]?.year || 'unknown';
                              const desc =
                                group.find((entry) => entry.desc?.trim())
                                  ?.desc || '';
                              const vodRemarks =
                                group.find((entry) => entry.vod_remarks?.trim())
                                  ?.vod_remarks || '';
                              const { episodes, source_names, douban_id } =
                                computeGroupStats(group);

                              const lastDashIndex = mapKey.lastIndexOf('-');
                              const secondLastDashIndex = mapKey.lastIndexOf(
                                '-',
                                lastDashIndex - 1
                              );
                              const type =
                                secondLastDashIndex > 0
                                  ? (mapKey.substring(
                                      secondLastDashIndex + 1,
                                      lastDashIndex
                                    ) as 'movie' | 'tv')
                                  : episodes === 1
                                  ? 'movie'
                                  : 'tv';

                              if (!groupStatsRef.current.has(mapKey)) {
                                groupStatsRef.current.set(mapKey, {
                                  episodes,
                                  source_names,
                                  douban_id,
                                });
                              }

                              if (resultDisplayMode === 'list') {
                                return renderListItem({
                                  key: `agg-${mapKey}`,
                                  title,
                                  poster,
                                  year,
                                  type,
                                  episodes,
                                  sourceNames: source_names,
                                  doubanId: douban_id,
                                  desc,
                                  vodRemarks,
                                  isAggregate: true,
                                  query:
                                    searchQuery.trim() !== title
                                      ? searchQuery.trim()
                                      : '',
                                });
                              }

                              return (
                                <div key={`agg-${mapKey}`} className='w-full'>
                                  <VideoCard
                                    ref={getGroupRef(mapKey)}
                                    from='search'
                                    onBeforeNavigate={
                                      savePartialCacheForPlayback
                                    }
                                    isAggregate={true}
                                    title={title}
                                    poster={poster}
                                    year={year}
                                    episodes={episodes}
                                    source_names={source_names}
                                    douban_id={douban_id}
                                    query={
                                      searchQuery.trim() !== title
                                        ? searchQuery.trim()
                                        : ''
                                    }
                                    type={type}
                                    isAnime={group.some((g) =>
                                      isAnimeCategoryText(g.type_name, g.class)
                                    )}
                                    typeName={
                                      group.find((g) => g.type_name || g.class)
                                        ?.type_name ||
                                      group.find((g) => g.class)?.class
                                    }
                                  />
                                </div>
                              );
                            })
                          : filteredAllResults.map((item) => {
                              const type =
                                item.episodes.length > 1 ? 'tv' : 'movie';
                              const itemIsAnime = isAnimeCategoryText(
                                item.type_name,
                                item.class
                              );

                              if (resultDisplayMode === 'list') {
                                return renderListItem({
                                  key: `all-${item.source}-${item.id}`,
                                  id: item.id,
                                  title: item.title,
                                  poster: item.poster,
                                  episodes: item.episodes.length,
                                  source: item.source,
                                  sourceName: item.source_name,
                                  doubanId: item.douban_id,
                                  query:
                                    searchQuery.trim() !== item.title
                                      ? searchQuery.trim()
                                      : '',
                                  year: item.year,
                                  type,
                                  desc: item.desc,
                                  vodRemarks: item.vod_remarks,
                                });
                              }

                              return (
                                <div
                                  key={`all-${item.source}-${item.id}`}
                                  className='w-full'
                                >
                                  <VideoCard
                                    id={item.id}
                                    onBeforeNavigate={
                                      savePartialCacheForPlayback
                                    }
                                    title={item.title}
                                    poster={item.poster}
                                    episodes={item.episodes.length}
                                    source={item.source}
                                    source_name={item.source_name}
                                    douban_id={item.douban_id}
                                    query={
                                      searchQuery.trim() !== item.title
                                        ? searchQuery.trim()
                                        : ''
                                    }
                                    year={item.year}
                                    from='search'
                                    type={type}
                                    isAnime={itemIsAnime}
                                    typeName={item.type_name || item.class}
                                  />
                                </div>
                              );
                            });

                      if (resultChildren.length === 0) return (
                        <div className='f1-search-empty' role='status'>
                          <Search size={28} aria-hidden />
                          <h2>{isLoading ? '正在等待符合筛选的内容' : '当前筛选下没有匹配内容'}</h2>
                          <p>可以清除筛选，查看已经找到的其他资源。</p>
                          <ApexButton type='button' tone='surface' size='md' onClick={resetSearchFilters}>
                            重置筛选
                          </ApexButton>
                        </div>
                      );

                      return (
                        <div
                          key={`search-results-${submittedSearchQuery}-${viewMode}-${resultDisplayMode}`}
                          className='ptv-content-in'
                        >
                          {useVirtualGrid ? (
                            <VirtualScrollableGrid
                              key={`search-results-virtual-${viewMode}`}
                              gridClassName={gridClassName}
                            >
                              {resultChildren}
                            </VirtualScrollableGrid>
                          ) : (
                            <div
                              className={
                                resultDisplayMode === 'list'
                                  ? listClassName
                                  : gridClassName
                              }
                            >
                              {resultChildren}
                            </div>
                          )}
                        </div>
                      );
                    })()
                  )}
                </>
              ) : activeTab === 'pansou' ? (
                <>
                  {/* 网盘搜索结果 */}
                  <div className='mb-4'>
                    <h2 className='text-xl font-bold text-gray-800 dark:text-gray-200'>
                      网盘搜索结果
                    </h2>
                  </div>
                  <PansouSearch
                    keyword={searchQuery}
                    triggerSearch={triggerPansouSearch}
                    cloudTypes={selectedPansouCloudTypes}
                  />
                </>
              ) : (
                <>
                  {/* ACG 磁力搜索结果 */}
                  <div className='mb-4'>
                    <h2 className='text-xl font-bold text-gray-800 dark:text-gray-200'>
                      动漫磁力搜索结果
                    </h2>
                  </div>
                  <AcgSearch
                    keyword={searchQuery}
                    triggerSearch={triggerAcgSearch}
                    showSourceSwitch={false}
                  />
                </>
              )}
            </section>
          ) : (
            <>
              {/* /under 入口下展示特殊源的继续观看（播放记录按入口隔离） */}
              {searchBase === SPECIAL_SOURCE_PATH && activeTab === 'video' && (
                <ContinueWatching />
              )}

            </>
          )}
        </div>
      </div>

      {previewImage && (
        <ImageViewer
          isOpen={!!previewImage}
          onClose={() => setPreviewImage(null)}
          imageUrl={previewImage.url}
          alt={previewImage.alt}
        />
      )}

      {/* 返回顶部悬浮按钮 */}
      <div
        className={`fixed bottom-[calc(var(--apex-nav-mobile,56px)+env(safe-area-inset-bottom)+28px)] md:bottom-6 right-3.5 md:right-6 z-[75] transition-[opacity,transform] duration-200 ease-[var(--f1-ease-enter)] ${
          showBackToTop
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-2.5 pointer-events-none'
        }`}
      >
        <ApexButton
          type='button'
          tone='surface'
          iconOnly
          size='md'
          pull={false}
          touchExpand
          onClick={scrollToTop}
          tabIndex={showBackToTop ? 0 : -1}
          aria-hidden={!showBackToTop}
          className='group'
          aria-label='返回顶部'
          title='返回顶部'
          icon={
            <ChevronUp
              aria-hidden='true'
              className='transition-transform duration-150 group-hover:-translate-y-0.5'
            />
          }
        />
      </div>
    </PageLayout>
  );
}

