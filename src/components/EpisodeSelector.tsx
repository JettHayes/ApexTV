'use client';

/* eslint-disable @next/next/no-img-element */

import {
  AlertTriangle,
  LayoutGrid,
  Link as LinkIcon,
  List as ListIcon,
  Lock,
  MoreVertical,
  Settings,
  Tv,
  Wand2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { useLocalSetting } from '@/hooks/useLocalSetting';
import { useLongPress } from '@/hooks/useLongPress';
import type { DanmakuOffsets } from '@/lib/danmaku/offsets';
import type {
  DanmakuComment,
  DanmakuEpisode,
  DanmakuSelection,
} from '@/lib/danmaku/types';
import {
  generateStorageKey,
  getCachedPlayRecordsSnapshot,
} from '@/lib/db.client';
import { isEpisodeHiddenByFilter } from '@/lib/episode-filter';
import { loadAllLocalEpisodeProgressRecords } from '@/lib/episode-progress';
import { smoothScrollBehavior } from '@/lib/motion';
import { isNetdiskSource } from '@/lib/netdisk/source';
import type { OnlineSubtitleCandidate } from '@/lib/online-subtitles';
import { EpisodeFilterConfig, SearchResult } from '@/lib/types';
import {
  getVideoResolutionFromM3u8,
  SpeedTestError,
  type SpeedTestErrorType,
} from '@/lib/utils';

import DanmakuPanel from '@/components/DanmakuPanel';
import EpisodeFilterSettings from '@/components/EpisodeFilterSettings';
import EpisodeTitleCorrectDialog from '@/components/EpisodeTitleCorrectDialog';
import {
  type GlassTabOption,
  GlassTabs,
} from '@/components/liquid-glass/glass-tabs';
import {
  AnimatedNumber,
  AnimatedRefreshIcon,
  AnimatedSortIcon,
} from '@/components/motion';
import ProxyImage from '@/components/ProxyImage';
import SubtitlePanel, {
  type SubtitlePanelSourceItem,
} from '@/components/SubtitlePanel';
import { ApexButton } from '@/components/ui/ApexButton';

/** 选集按钮上显示的短标签（数字等）；全名仍保留在 originalTitle 供长按查看 */
function getEpisodeDisplayLabel(
  title: string | undefined,
  episodeNumber: number
): string {
  if (!title) {
    return String(episodeNumber);
  }
  // OVA 单独展示
  const ovaMatch = title.match(/OVA\s*(\d+(?:\.\d+)?)/i);
  if (ovaMatch) {
    return `OVA ${ovaMatch[1]}`;
  }
  // S01E05 / s01e05 → 5
  const sxxexxMatch = title.match(/[Ss]\d+[Ee](\d{1,4}(?:\.\d+)?)/);
  if (sxxexxMatch) {
    return sxxexxMatch[1];
  }
  // 第12集 / 12话 → 12
  const zhMatch = title.match(/(?:第)?(\d+(?:\.\d+)?)(?:集|话)/);
  if (zhMatch) {
    return zhMatch[1];
  }
  // [01] / (01) → 1（网盘常见）
  const bracketMatch = title.match(/[[(【](\d+(?:\.\d+)?)[\])】]/);
  if (bracketMatch) {
    return bracketMatch[1];
  }
  // E01 / EP01 / ep.01 → 1
  const epMatch = title.match(/(?:^|[^a-zA-Z])(?:EP|E|ep|e)[.\s_-]*(\d+(?:\.\d+)?)/);
  if (epMatch) {
    return epMatch[1];
  }
  // _01_ / -01- → 1
  const sepMatch = title.match(/[_-](\d+(?:\.\d+)?)[_-]/);
  if (sepMatch) {
    return sepMatch[1];
  }
  // 纯数字开头：01.xxx / 01 xxx
  const leadingNum = title.match(/^(\d+(?:\.\d+)?)[^\d.]/);
  if (leadingNum) {
    return leadingNum[1];
  }
  // 整串就是数字
  if (/^\d+(?:\.\d+)?$/.test(title.trim())) {
    return title.trim();
  }
  return title;
}

interface EpisodeNamePopupState {
  title: string;
  x: number;
  y: number;
  placement: 'top' | 'bottom';
}

interface EpisodeButtonProps {
  episodeNumber: number;
  isActive: boolean;
  isWatched: boolean;
  originalTitle?: string;
  inactiveEpisodeClass: string;
  /** 仅 netdisk 源启用长按/右键查看全名 */
  enableOriginalNamePopup?: boolean;
  onSelect: (zeroBasedIndex: number) => void;
  onShowOriginalName: (title: string, rect: DOMRect) => void;
}

/** 单集按钮：点击选集；netdisk 时移动端长按 / 桌面右键显示原集名 popup */
const EpisodeButton: React.FC<EpisodeButtonProps> = ({
  episodeNumber,
  isActive,
  isWatched,
  originalTitle,
  inactiveEpisodeClass,
  enableOriginalNamePopup = false,
  onSelect,
  onShowOriginalName,
}) => {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const displayLabel = getEpisodeDisplayLabel(originalTitle, episodeNumber);
  // 只要返回了原始集名就允许右键/长按。即使短标签与原名相同，
  // 也不能把按钮设为 disabled，否则 PC 端不会触发 contextmenu。
  const canShowOriginalName =
    enableOriginalNamePopup && !!originalTitle && originalTitle.trim() !== '';

  const showOriginalName = useCallback(() => {
    if (!canShowOriginalName || !buttonRef.current) return;
    onShowOriginalName(originalTitle!, buttonRef.current.getBoundingClientRect());
  }, [canShowOriginalName, onShowOriginalName, originalTitle]);

  const longPressProps = useLongPress({
    onLongPress: showOriginalName,
    onClick: () => {
      if (!isActive) {
        onSelect(episodeNumber - 1);
      }
    },
    longPressDelay: 500,
  });

  return (
    <button
      ref={buttonRef}
      type='button'
      // 仅在可显示原名时保持可交互，否则当前集恢复禁用状态。
      disabled={canShowOriginalName ? undefined : isActive || undefined}
      aria-disabled={isActive || undefined}
      aria-current={isActive ? 'true' : undefined}
      onClick={() => {
        if (!isActive) {
          onSelect(episodeNumber - 1);
        }
      }}
      onContextMenu={
        canShowOriginalName
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              showOriginalName();
            }
          : undefined
      }
      {...(canShowOriginalName ? longPressProps : {})}
      className={`relative h-10 w-full min-w-10 px-2.5 py-2 flex items-center justify-center text-sm font-medium rounded-lg active:scale-[0.97] transition-[transform,background-color,color,border-color] duration-150 whitespace-nowrap tabular-nums border ${
        canShowOriginalName ? 'select-none' : ''
      }
        ${isActive
          ? 'bg-[var(--ptv-action)] text-[color:var(--ptv-action-ink)] border-transparent cursor-default'
          : isWatched
            ? "bg-apex-selected text-apex-accent-on-soft border-apex-line hover:bg-apex-selected dark:bg-apex-selected/20 dark:text-apex-accent-on-soft dark:border-apex-accent/60 dark:hover:bg-apex-selected/30"
            : inactiveEpisodeClass
        }`.trim()}
      style={
        canShowOriginalName
          ? ({
              WebkitUserSelect: 'none',
              userSelect: 'none',
              WebkitTouchCallout: 'none',
            } as React.CSSProperties)
          : undefined
      }
      title={isWatched && !isActive ? '已观看过' : undefined}
    >
      {isWatched && !isActive && (
        <span
          aria-hidden='true'
          className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-apex-action dark:bg-apex-action"
        />
      )}
      {displayLabel}
    </button>
  );
};

interface EpisodeListItemProps {
  episodeNumber: number;
  isActive: boolean;
  isWatched: boolean;
  /** 弹幕/TMDB 提供的分集名称或网盘真实文件名 */
  name: string;
  /** 网盘长文件名模式：最多展示两行完整名称并支持长英文串自然折行 */
  multiline?: boolean;
  inactiveRowClass: string;
  onSelect: (zeroBasedIndex: number) => void;
}

/** 单集列表行：有分集名称（弹幕/TMDB）或网盘真实文件名时用横向列表形式展示，序号 + 名称 */
const EpisodeListItem: React.FC<EpisodeListItemProps> = ({
  episodeNumber,
  isActive,
  isWatched,
  name,
  multiline = false,
  inactiveRowClass,
  onSelect,
}) => {
  return (
    <button
      type='button'
      disabled={isActive || undefined}
      aria-current={isActive ? 'true' : undefined}
      onClick={() => {
        if (!isActive) {
          onSelect(episodeNumber - 1);
        }
      }}
      title={name}
      className={`flex ${multiline ? 'items-start gap-2.5 px-3 py-2.5' : 'items-center gap-3 px-3 py-2.5'} w-full min-w-0 rounded-xl border text-left active:scale-[0.985] transition-[transform,background-color,color,border-color] duration-150 ${
        isActive
          ? 'bg-[var(--ptv-action)] text-[color:var(--ptv-action-ink)] border-transparent cursor-default shadow-sm'
          : isWatched
            ? "bg-apex-selected text-apex-accent-on-soft border-apex-line hover:bg-apex-selected dark:bg-apex-selected/20 dark:text-apex-accent-on-soft dark:border-apex-accent/60 dark:hover:bg-apex-selected/30"
            : inactiveRowClass
      }`.trim()}
    >
      <span
        className={`flex-shrink-0 ${multiline ? 'mt-0.5 h-6 min-w-[1.6rem]' : 'h-7 min-w-[1.75rem]'} px-1.5 flex items-center justify-center rounded-md text-xs tabular-nums font-semibold ${
          isActive
            ? 'bg-black/15 text-inherit'
            : isWatched
              ? "bg-apex-selected/15 text-apex-accent-on-soft dark:text-apex-accent-on-soft"
              : 'bg-black/5 dark:bg-white/10'
        }`}
      >
        {multiline ? String(episodeNumber).padStart(2, '0') : episodeNumber}
      </span>
      <span
        className={
          multiline
            ? 'flex-1 min-w-0 line-clamp-2 break-all text-[13px] leading-snug font-medium'
            : 'flex-1 min-w-0 truncate text-sm font-medium'
        }
      >
        {name}
      </span>
      {isWatched && !isActive && (
        <span
          aria-hidden='true'
          className={`flex-shrink-0 ${multiline ? 'mt-2' : ''} h-1.5 w-1.5 rounded-full bg-apex-action dark:bg-apex-action`}
        />
      )}
    </button>
  );
};

// 定义视频信息类型
interface VideoInfo {
  quality: string;
  loadSpeed: string;
  pingTime: number;
  bitrate: string; // 视频码率
  hasError?: boolean; // 添加错误状态标识
  errorType?: SpeedTestErrorType; // 失败类型：超时 / 无法访问
}

interface EpisodeSelectorProps {
  /** 总集数 */
  totalEpisodes: number;
  /** 剧集标题 */
  episodes_titles: string[];
  /** 弹幕/TMDB 提供的分集名称（按 episodeNumber-1 索引）；存在时选集以列表形式展示 */
  richEpisodeNames?: (string | undefined)[];
  /** 每页显示多少集，默认 50 */
  episodesPerPage?: number;
  /** 当前选中的集数（1 开始） */
  value?: number;
  /** 用户点击选集后的回调 */
  onChange?: (episodeNumber: number) => void;
  /** 换源相关 */
  onSourceChange?: (source: string, id: string, title: string) => void;
  onSmartSourceCandidatesChange?: (candidates: SearchResult[]) => void;
  currentSource?: string;
  currentId?: string;
  episodeProgressContentKey?: string;
  videoTitle?: string;
  videoYear?: string;
  availableSources?: SearchResult[];
  sourceSearchLoading?: boolean;
  sourceSearchError?: string | null;
  /** 后台源加载状态 */
  backgroundSourcesLoading?: boolean;
  /** 预计算的测速结果，避免重复测速 */
  precomputedVideoInfo?: Map<string, VideoInfo>;
  /** 弹幕相关 */
  onDanmakuSelect?: (selection: DanmakuSelection) => void;
  currentDanmakuSelection?: DanmakuSelection | null;
  danmakuOffsets?: DanmakuOffsets;
  onDanmakuOffsetChange?: (field: keyof DanmakuOffsets, value: number) => void;
  onUploadDanmaku?: (comments: DanmakuComment[]) => void;
  /** 手动选集弹幕时回传该源的完整分集列表，供刷新分集标题 */
  onDanmakuEpisodesLoaded?: (episodes: DanmakuEpisode[]) => void;
  /** 观影室房员状态 - 禁用选集和换源，但保留弹幕 */
  isRoomMember?: boolean;
  /** 集数过滤配置 */
  episodeFilterConfig?: EpisodeFilterConfig | null;
  onFilterConfigUpdate?: (config: EpisodeFilterConfig) => void;
  /** 外部请求切换到指定标签（如播放器菜单点击「在线搜字幕」） */
  requestedTab?: { tab: 'episodes' | 'sources' | 'danmaku' | 'subtitles'; seq: number } | null;
  /** 在线字幕面板联动 props */
  subtitlePanelProps?: {
    videoYear?: string;
    episodeFileName?: string;
    mediaType?: 'movie' | 'tv';
    seasonNumber?: number;
    episodeNumber?: number;
    tmdbId?: number;
    sourceSubtitles: SubtitlePanelSourceItem[];
    activeSubtitleLabel: string;
    subtitleOffset: number;
    canAdjustOffset: boolean;
    onSelectSourceSubtitle: (subtitle: SubtitlePanelSourceItem) => Promise<void> | void;
    onSelectOnlineSubtitle: (subtitle: OnlineSubtitleCandidate) => Promise<void> | void;
    onCloseSubtitle: () => void;
    onUploadLocalSubtitle: () => void;
    onAdjustSubtitleOffset: (nextOffset: number) => void;
  };
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

/**
 * 选集组件，支持分页、自动滚动聚焦当前分页标签，以及换源功能。
 */
const EpisodeSelector: React.FC<EpisodeSelectorProps> = ({
  totalEpisodes,
  episodes_titles,
  richEpisodeNames,
  episodesPerPage = 50,
  value = 1,
  onChange,
  onSourceChange,
  onSmartSourceCandidatesChange,
  currentSource,
  currentId,
  episodeProgressContentKey,
  videoTitle,
  availableSources = [],
  sourceSearchLoading = false,
  sourceSearchError = null,
  backgroundSourcesLoading = false,
  precomputedVideoInfo,
  onDanmakuSelect,
  currentDanmakuSelection,
  danmakuOffsets,
  onDanmakuOffsetChange,
  onUploadDanmaku,
  onDanmakuEpisodesLoaded,
  isRoomMember = false,
  episodeFilterConfig = null,
  onFilterConfigUpdate,
  requestedTab = null,
  subtitlePanelProps,
  onShowToast,
}) => {
  const router = useRouter();
  const mutedTextClass = 'text-[color:var(--ptv-muted)]';
  const faintTextClass = 'text-[color:var(--ptv-muted)]';
  const inactiveActionTextClass = 'text-[color:var(--ptv-muted)] hover:text-[color:var(--ptv-accent)]';
  const inactiveEpisodeClass = 'bg-[var(--ptv-soft)] text-[color:var(--ptv-text)] border-transparent hover:bg-[var(--ptv-surface)]';
  const inactiveEpisodeRowClass = 'bg-[var(--ptv-soft)] text-[color:var(--ptv-text)] border-transparent hover:bg-[var(--ptv-surface)]';
  const sourceTitleClass = 'text-[color:var(--ptv-text)]';
  const sourcePillTextClass = 'text-[color:var(--ptv-text)]';

  const parseSxxExxTitle = useCallback((title?: string) => {
    const match = title?.match(/[Ss](\d+)[Ee](\d{1,4}(?:\.\d+)?)/);
    if (!match) {
      return null;
    }

    const seasonNumber = Number.parseInt(match[1], 10);
    if (!Number.isFinite(seasonNumber)) {
      return null;
    }

    return { season: seasonNumber };
  }, []);

  const episodeGroupsAsc = useMemo(() => {
    const sxxexxMatchCount = episodes_titles.reduce((count, title) => {
      return count + (parseSxxExxTitle(title) ? 1 : 0);
    }, 0);

    if (sxxexxMatchCount >= 2) {
      const seasons = new Map<number, number[]>();
      const otherEpisodes: number[] = [];

      for (let episodeNumber = 1; episodeNumber <= totalEpisodes; episodeNumber += 1) {
        const parsed = parseSxxExxTitle(episodes_titles?.[episodeNumber - 1]);
        if (!parsed) {
          otherEpisodes.push(episodeNumber);
          continue;
        }

        const episodes = seasons.get(parsed.season) ?? [];
        episodes.push(episodeNumber);
        seasons.set(parsed.season, episodes);
      }

      const seasonGroups = Array.from(seasons.entries())
        .sort(([seasonA], [seasonB]) => seasonA - seasonB)
        .map(([season, episodes]) => ({
          label: `S${String(season).padStart(2, '0')}`,
          episodes,
        }));

      if (otherEpisodes.length > 0) {
        seasonGroups.push({ label: '其他', episodes: otherEpisodes });
      }

      return seasonGroups;
    }

    const pageCount = Math.ceil(totalEpisodes / episodesPerPage);
    return Array.from({ length: pageCount }, (_, i) => {
      const start = i * episodesPerPage + 1;
      const end = Math.min(start + episodesPerPage - 1, totalEpisodes);
      return {
        label: `${start}-${end}`,
        episodes: Array.from({ length: end - start + 1 }, (_, idx) => start + idx),
      };
    });
  }, [episodesPerPage, episodes_titles, parseSxxExxTitle, totalEpisodes]);

  const pageCount = episodeGroupsAsc.length;

  // 存储每个源的视频信息
  const [videoInfoMap, setVideoInfoMap] = useState<Map<string, VideoInfo>>(
    new Map()
  );
  const [attemptedSources, setAttemptedSources] = useState<Set<string>>(
    new Set()
  );
  // 存储正在重新测试的源
  const [retestingSources, setRetestingSources] = useState<Set<string>>(
    new Set()
  );
  // 标记初始测速是否已完成
  const [initialTestingCompleted, setInitialTestingCompleted] = useState(false);
  // 标记是否正在进行全部重测
  const [isRetestingAll, setIsRetestingAll] = useState(false);
  // 标记是否正在进行初始测速
  const [isInitialTesting, setIsInitialTesting] = useState(false);
  const [watchedEpisodes, setWatchedEpisodes] = useState<Set<number>>(new Set());
  // 选集按钮长按/右键：原集名 popup（样式参考标题上方 aka 提示）
  const [episodeNamePopup, setEpisodeNamePopup] =
    useState<EpisodeNamePopupState | null>(null);
  const episodeNamePopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const clearEpisodeNamePopupTimer = useCallback(() => {
    if (episodeNamePopupTimerRef.current) {
      clearTimeout(episodeNamePopupTimerRef.current);
      episodeNamePopupTimerRef.current = null;
    }
  }, []);

  const hideEpisodeNamePopup = useCallback(() => {
    clearEpisodeNamePopupTimer();
    setEpisodeNamePopup(null);
  }, [clearEpisodeNamePopupTimer]);

  const showEpisodeNamePopup = useCallback(
    (title: string, rect: DOMRect) => {
      const gap = 8;
      const estimatedHeight = 40;
      const spaceAbove = rect.top;
      const placement: 'top' | 'bottom' =
        spaceAbove < estimatedHeight + gap ? 'bottom' : 'top';
      const x = rect.left + rect.width / 2;
      const y =
        placement === 'top' ? rect.top - gap : rect.bottom + gap;

      clearEpisodeNamePopupTimer();
      setEpisodeNamePopup({ title, x, y, placement });
      // 自动消失，避免遮挡后续操作
      episodeNamePopupTimerRef.current = setTimeout(() => {
        setEpisodeNamePopup(null);
        episodeNamePopupTimerRef.current = null;
      }, 2500);
    },
    [clearEpisodeNamePopupTimer]
  );

  useEffect(() => {
    if (!episodeNamePopup) return;

    const handleDismiss = () => hideEpisodeNamePopup();
    // 下一帧再绑定，避免触发本次的右键/触摸立即关闭
    const bindId = window.setTimeout(() => {
      window.addEventListener('scroll', handleDismiss, true);
      window.addEventListener('touchstart', handleDismiss, { passive: true });
      window.addEventListener('mousedown', handleDismiss);
      window.addEventListener('keydown', handleDismiss);
    }, 0);

    return () => {
      window.clearTimeout(bindId);
      window.removeEventListener('scroll', handleDismiss, true);
      window.removeEventListener('touchstart', handleDismiss);
      window.removeEventListener('mousedown', handleDismiss);
      window.removeEventListener('keydown', handleDismiss);
    };
  }, [episodeNamePopup, hideEpisodeNamePopup]);

  useEffect(() => {
    return () => clearEpisodeNamePopupTimer();
  }, [clearEpisodeNamePopupTimer]);

  // 使用 ref 来避免闭包问题
  const attemptedSourcesRef = useRef<Set<string>>(new Set());
  const videoInfoMapRef = useRef<Map<string, VideoInfo>>(new Map());

  // 同步状态到 ref
  useEffect(() => {
    attemptedSourcesRef.current = attemptedSources;
  }, [attemptedSources]);

  useEffect(() => {
    videoInfoMapRef.current = videoInfoMap;
  }, [videoInfoMap]);

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !currentSource ||
      !currentId ||
      !episodeProgressContentKey
    ) {
      setWatchedEpisodes(new Set());
      return;
    }

    const watched = new Set<number>();

    try {
      const records = getCachedPlayRecordsSnapshot();
      const record = records[generateStorageKey(currentSource, currentId)];
      if (record && record.index > 0 && record.play_time > 1) {
        watched.add(record.index);
      }
    } catch (error) {
      console.warn('[EpisodeSelector] Failed to read cached play records:', error);
    }

    try {
      const episodeRecords = loadAllLocalEpisodeProgressRecords(
        episodeProgressContentKey
      );

      for (const [episodeIndex, record] of Object.entries(episodeRecords)) {
        if (Number(record?.playTime) > 1) {
          const episodeNumber = Number(episodeIndex) + 1;
          if (episodeNumber >= 1 && episodeNumber <= totalEpisodes) {
            watched.add(episodeNumber);
          }
        }
      }
    } catch (error) {
      console.warn('[EpisodeSelector] Failed to read local episode progress:', error);
    }

    setWatchedEpisodes(watched);
  }, [currentSource, currentId, episodeProgressContentKey, totalEpisodes, value]);

  // 主要的 tab 状态：'danmaku' | 'episodes' | 'sources' | 'subtitles'
  // 默认显示选集选项卡，但如果是房员则显示弹幕
  const [activeTab, setActiveTab] = useState<'danmaku' | 'episodes' | 'sources' | 'subtitles'>(
    isRoomMember ? 'danmaku' : 'episodes'
  );

  // 当房员状态变化时，自动切换到弹幕选项卡（允许保留在字幕页）
  useEffect(() => {
    if (isRoomMember && (activeTab === 'episodes' || activeTab === 'sources')) {
      setActiveTab('danmaku');
    }
  }, [isRoomMember, activeTab]);

  // 响应外部请求切换标签页（例如从播放器设置菜单进入在线搜字幕）
  useEffect(() => {
    if (!requestedTab) return;
    if (isRoomMember && (requestedTab.tab === 'episodes' || requestedTab.tab === 'sources')) {
      return;
    }
    if (requestedTab.tab === 'subtitles' && !subtitlePanelProps) {
      return;
    }
    setActiveTab(requestedTab.tab);
  }, [requestedTab, isRoomMember, subtitlePanelProps]);

  // 当前分组索引（0 开始）
  const initialPage = Math.max(
    0,
    episodeGroupsAsc.findIndex((group) => group.episodes.includes(value))
  );
  const [currentPage, setCurrentPage] = useState<number>(initialPage);

  // 是否倒序显示
  const [descending, setDescending] = useState<boolean>(false);

  // 集数过滤设置弹窗状态
  const [showFilterSettings, setShowFilterSettings] = useState<boolean>(false);

  // 手动矫正标题弹窗状态（矫正配置按 videoTitle 存 localStorage，由播放页消费）
  const [showTitleCorrect, setShowTitleCorrect] = useState<boolean>(false);

  // 集数视图模式（列表/网格）与三点菜单
  const [episodeViewMode, setEpisodeViewMode] = useState<'grid' | 'list'>(
    'grid'
  );
  // 用户是否手动切过视图（切过后不再随分集名自动切换）
  const userSetViewModeRef = useRef<boolean>(false);
  const [showEpisodeMenu, setShowEpisodeMenu] = useState<boolean>(false);
  const episodeMenuRef = useRef<HTMLDivElement>(null);

  // 读取本地"优选和测速"开关，默认开启
  const optimizationEnabled = useLocalSetting('enableOptimization');
  // 读取测速超时设置，默认4秒
  const speedTestTimeout = useLocalSetting('speedTestTimeout');
  // 集数过滤逻辑
  const isEpisodeFiltered = useCallback(
    (episodeNumber: number): boolean => {
      if (!episodeFilterConfig || episodeFilterConfig.rules.length === 0) {
        return false;
      }

      // 获取集数标题
      const title = episodes_titles?.[episodeNumber - 1];
      if (!title) return false;
      return isEpisodeHiddenByFilter(title, episodeFilterConfig);
    },
    [episodeFilterConfig, episodes_titles]
  );

  // 根据 descending 状态计算实际显示的分页索引
  const displayPage = useMemo(() => {
    if (descending) {
      return pageCount - 1 - currentPage;
    }
    return currentPage;
  }, [currentPage, descending, pageCount]);

  useEffect(() => {
    const currentEpisode = Math.max(1, Math.min(value, totalEpisodes));
    const nextPage = episodeGroupsAsc.findIndex((group) =>
      group.episodes.includes(currentEpisode)
    );

    if (nextPage >= 0) {
      setCurrentPage(nextPage);
    }
  }, [episodeGroupsAsc, totalEpisodes, value]);

  // 获取视频信息的函数 - 移除 attemptedSources 依赖避免不必要的重新创建
  const getVideoInfo = useCallback(async (source: SearchResult) => {
    const sourceKey = `${source.source}-${source.id}`;

    // 使用 ref 获取最新的状态，避免闭包问题
    if (attemptedSourcesRef.current.has(sourceKey)) {
      return;
    }

    // 获取第一集的URL
    if (!source.episodes || source.episodes.length === 0) {
      return;
    }
    const episodeUrl =
      source.episodes.length > 1 ? source.episodes[1] : source.episodes[0];

    // 标记为已尝试
    setAttemptedSources((prev) => new Set(prev).add(sourceKey));

    try {
      const info = await getVideoResolutionFromM3u8(episodeUrl, speedTestTimeout);
      setVideoInfoMap((prev) => new Map(prev).set(sourceKey, info));
    } catch (error) {
      // 失败时保存错误状态，并区分超时与无法访问
      const errorType: SpeedTestErrorType =
        error instanceof SpeedTestError ? error.type : 'unreachable';
      setVideoInfoMap((prev) =>
        new Map(prev).set(sourceKey, {
          quality: '错误',
          loadSpeed: '未知',
          pingTime: 0,
          bitrate: '未知',
          hasError: true,
          errorType,
        })
      );
    }
  }, [speedTestTimeout]);

  const isPrivateOrNetdiskSource = useCallback((sourceKey?: string) => {
    if (!sourceKey) return false;
    return (
      sourceKey === 'openlist' ||
      sourceKey === 'xiaoya' ||
      sourceKey === 'emby' ||
      sourceKey.startsWith('emby_') ||
      isNetdiskSource(sourceKey)
    );
  }, []);

  const shouldSkipSpeedTest = useCallback(
    (sourceKey?: string) =>
      !sourceKey ||
      isPrivateOrNetdiskSource(sourceKey) ||
      sourceKey.startsWith('script:'),
    [isPrivateOrNetdiskSource]
  );

  // 重测所有源的函数
  const retestAllSources = useCallback(async () => {
    if (!availableSources || availableSources.length === 0) return;

    setIsRetestingAll(true);

    // 清空之前的测速结果
    setVideoInfoMap(new Map());
    setAttemptedSources(new Set());
    attemptedSourcesRef.current = new Set();
    videoInfoMapRef.current = new Map();

    // 筛选需要测速的源（排除私人影库/网盘/脚本源）
    const sourcesToTest = availableSources.filter(
      (source) => !shouldSkipSpeedTest(source.source)
    );

    // 分批测速，每批最多5个
    const batchSize = 5;
    for (let i = 0; i < sourcesToTest.length; i += batchSize) {
      const batch = sourcesToTest.slice(i, i + batchSize);
      await Promise.all(batch.map(source => getVideoInfo(source)));
    }

    setIsRetestingAll(false);
  }, [availableSources, getVideoInfo, shouldSkipSpeedTest]);

  // 当有预计算结果时，先合并到videoInfoMap中
  useEffect(() => {
    if (precomputedVideoInfo && precomputedVideoInfo.size > 0) {
      // 原子性地更新两个状态，避免时序问题
      setVideoInfoMap((prev) => {
        const newMap = new Map(prev);
        precomputedVideoInfo.forEach((value, key) => {
          newMap.set(key, value);
        });
        return newMap;
      });

      setAttemptedSources((prev) => {
        const newSet = new Set(prev);
        precomputedVideoInfo.forEach((info, key) => {
          if (!info.hasError) {
            newSet.add(key);
          }
        });
        return newSet;
      });

      // 同步更新 ref，确保 getVideoInfo 能立即看到更新
      precomputedVideoInfo.forEach((info, key) => {
        if (!info.hasError) {
          attemptedSourcesRef.current.add(key);
        }
      });
    }
  }, [precomputedVideoInfo]);

  // 当切换到换源tab并且有源数据时，异步获取视频信息 - 移除 attemptedSources 依赖避免循环触发
  useEffect(() => {
    const fetchVideoInfosInBatches = async () => {
      if (
        !optimizationEnabled || // 若关闭测速则直接退出
        activeTab !== 'sources' ||
        availableSources.length === 0
      )
        return;

      // 筛选出尚未测速的播放源，并排除不需要测速的源（私人影库/网盘/脚本源）
      const pendingSources = availableSources.filter((source) => {
        const sourceKey = `${source.source}-${source.id}`;
        // 跳过已测速的源
        if (attemptedSourcesRef.current.has(sourceKey)) return false;
        // 跳过不需要测速的源
        return !shouldSkipSpeedTest(source.source);
      });

      if (pendingSources.length === 0) return;

      // 标记开始初始测速
      setIsInitialTesting(true);

      const batchSize = Math.ceil(pendingSources.length / 2);

      for (let start = 0; start < pendingSources.length; start += batchSize) {
        const batch = pendingSources.slice(start, start + batchSize);
        await Promise.all(batch.map(getVideoInfo));
      }

      // 初始测速完成后，标记为已完成
      setIsInitialTesting(false);
      if (!initialTestingCompleted) {
        setInitialTestingCompleted(true);
      }
    };

    fetchVideoInfosInBatches();
    // 依赖项保持与之前一致
  }, [activeTab, availableSources, getVideoInfo, optimizationEnabled, initialTestingCompleted, currentSource]);

  // 监听后台加载完成，触发自动测速
  const prevBackgroundLoadingRef = useRef<boolean>(false);
  useEffect(() => {
    // 当后台加载从 true 变为 false 时（即加载完成）
    if (prevBackgroundLoadingRef.current && !backgroundSourcesLoading) {
      // 如果当前选项卡在换源位置，触发测速
      if (activeTab === 'sources' && optimizationEnabled) {
        // 筛选出尚未测速的播放源，并排除不需要测速的源（私人影库/网盘/脚本源）
        const pendingSources = availableSources.filter((source) => {
          const sourceKey = `${source.source}-${source.id}`;
          // 跳过已测速的源
          if (attemptedSourcesRef.current.has(sourceKey)) return false;
          // 跳过不需要测速的源
          return !shouldSkipSpeedTest(source.source);
        });

        if (pendingSources.length > 0) {
          const batchSize = Math.ceil(pendingSources.length / 2);

          const fetchInBatches = async () => {
            for (let start = 0; start < pendingSources.length; start += batchSize) {
              const batch = pendingSources.slice(start, start + batchSize);
              await Promise.all(batch.map(getVideoInfo));
            }

            if (!initialTestingCompleted) {
              setInitialTestingCompleted(true);
            }
          };

          fetchInBatches();
        }
      }
    }

    // 更新前一次的加载状态
    prevBackgroundLoadingRef.current = backgroundSourcesLoading;
  }, [backgroundSourcesLoading, activeTab, availableSources, getVideoInfo, optimizationEnabled, initialTestingCompleted, currentSource]);

  // 根据 descending 状态决定分组标签的排序和内容
  const categories = useMemo(() => {
    const groups = descending ? [...episodeGroupsAsc].reverse() : episodeGroupsAsc;
    return groups.map((group) => group.label);
  }, [episodeGroupsAsc, descending]);

  const categoryContainerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // 添加鼠标悬停状态管理
  const [isCategoryHovered, setIsCategoryHovered] = useState(false);

  // 阻止页面竖向滚动
  const preventPageScroll = useCallback((e: WheelEvent) => {
    if (isCategoryHovered) {
      e.preventDefault();
    }
  }, [isCategoryHovered]);

  // 处理滚轮事件，实现横向滚动
  const handleWheel = useCallback((e: WheelEvent) => {
    if (isCategoryHovered && categoryContainerRef.current) {
      e.preventDefault(); // 阻止默认的竖向滚动

      const container = categoryContainerRef.current;
      const scrollAmount = e.deltaY * 2; // 调整滚动速度

      // 根据滚轮方向进行横向滚动
      container.scrollBy({
        left: scrollAmount,
        behavior: smoothScrollBehavior()
      });
    }
  }, [isCategoryHovered]);

  // 添加全局wheel事件监听器
  useEffect(() => {
    if (isCategoryHovered) {
      // 鼠标悬停时阻止页面滚动
      document.addEventListener('wheel', preventPageScroll, { passive: false });
      document.addEventListener('wheel', handleWheel, { passive: false });
    } else {
      // 鼠标离开时恢复页面滚动
      document.removeEventListener('wheel', preventPageScroll);
      document.removeEventListener('wheel', handleWheel);
    }

    return () => {
      document.removeEventListener('wheel', preventPageScroll);
      document.removeEventListener('wheel', handleWheel);
    };
  }, [isCategoryHovered, preventPageScroll, handleWheel]);

  // 当分页切换时，将激活的分页标签滚动到视口中间
  useEffect(() => {
    const btn = buttonRefs.current[displayPage];
    const container = categoryContainerRef.current;
    if (btn && container) {
      // 手动计算滚动位置，只滚动分页标签容器
      const containerRect = container.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      const scrollLeft = container.scrollLeft;

      // 计算按钮相对于容器的位置
      const btnLeft = btnRect.left - containerRect.left + scrollLeft;
      const btnWidth = btnRect.width;
      const containerWidth = containerRect.width;

      // 计算目标滚动位置，使按钮居中
      const targetScrollLeft = btnLeft - (containerWidth - btnWidth) / 2;

      // 平滑滚动到目标位置
      container.scrollTo({
        left: targetScrollLeft,
        behavior: smoothScrollBehavior(),
      });
    }
  }, [displayPage, pageCount]);

  // 处理换源tab点击，只在点击时才搜索
  const handleSourceTabClick = () => {
    setActiveTab('sources');
  };

  const handleCategoryClick = useCallback(
    (index: number) => {
      if (descending) {
        // 在倒序时，需要将显示索引转换为实际索引
        setCurrentPage(pageCount - 1 - index);
      } else {
        setCurrentPage(index);
      }
    },
    [descending, pageCount]
  );

  const handleEpisodeClick = useCallback(
    (episodeNumber: number) => {
      if (episodeNumber + 1 === value) {
        return;
      }

      onChange?.(episodeNumber);
    },
    [onChange, value]
  );

  const handleSourceClick = useCallback(
    (source: SearchResult) => {
      onSourceChange?.(source.source, source.id, source.title);
    },
    [onSourceChange]
  );

  // 解析网速字符串，转换为 KB/s 数值用于排序
  const parseSpeedToKBps = useCallback((speedStr: string): number => {
    if (!speedStr || speedStr === '未知' || speedStr === '测量中...') {
      return -1; // 无效速度返回 -1，排在最后
    }

    const match = speedStr.match(/^([\d.]+)\s*(KB\/s|MB\/s)$/);
    if (!match) {
      return -1;
    }

    const value = parseFloat(match[1]);
    const unit = match[2];

    // 统一转换为 KB/s
    return unit === 'MB/s' ? value * 1024 : value;
  }, []);

  // 按测速结果排序（供换源列表复用）
  const orderedSources = useMemo(() => {
    return [...availableSources].sort((a, b) => {
      const aIsCurrent =
        a.source?.toString() === currentSource?.toString() &&
        a.id?.toString() === currentId?.toString();
      const bIsCurrent =
        b.source?.toString() === currentSource?.toString() &&
        b.id?.toString() === currentId?.toString();

      // 当前源始终置顶
      if (aIsCurrent && !bIsCurrent) return -1;
      if (!aIsCurrent && bIsCurrent) return 1;

      // 如果初始测速已完成，按网速排序（快的在前）
      if (initialTestingCompleted) {
        const aKey = `${a.source}-${a.id}`;
        const bKey = `${b.source}-${b.id}`;
        const aInfo = videoInfoMap.get(aKey);
        const bInfo = videoInfoMap.get(bKey);

        const aSpeed = aInfo ? parseSpeedToKBps(aInfo.loadSpeed) : -1;
        const bSpeed = bInfo ? parseSpeedToKBps(bInfo.loadSpeed) : -1;

        return bSpeed - aSpeed;
      }

      return 0;
    });
  }, [
    availableSources,
    currentSource,
    currentId,
    initialTestingCompleted,
    videoInfoMap,
    parseSpeedToKBps,
  ]);

  // 智能切源候选顺序：
  // 1. 已测速可用的公网源（按网速降序）
  // 2. 未测速的公网源（按权重降序）
  // 3. 首测失败的公网源（测速测的是单集样本，当前集未必失效，留作公网兜底）
  // 4. 私人影库 / 网盘源（排在最后，避免公网故障时误刷网盘 API 限流/14分钟链接）
  const smartSourceCandidates = useMemo(() => {
    const testedPublic: Array<{ source: SearchResult; speed: number }> = [];
    const untestedPublic: SearchResult[] = [];
    const failedPublic: SearchResult[] = [];
    const privateSources: SearchResult[] = [];

    for (const source of availableSources) {
      const isCurrent =
        source.source?.toString() === currentSource?.toString() &&
        source.id?.toString() === currentId?.toString();
      if (isCurrent) continue;

      if (isPrivateOrNetdiskSource(source.source)) {
        privateSources.push(source);
        continue;
      }

      const info = videoInfoMap.get(`${source.source}-${source.id}`);
      if (!info) {
        untestedPublic.push(source);
      } else if (info.hasError) {
        failedPublic.push(source);
      } else {
        const speed = parseSpeedToKBps(info.loadSpeed);
        if (speed > 0) {
          testedPublic.push({ source, speed });
        } else {
          untestedPublic.push(source);
        }
      }
    }

    testedPublic.sort(
      (a, b) => b.speed - a.speed || (b.source.weight ?? 0) - (a.source.weight ?? 0)
    );
    untestedPublic.sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));
    failedPublic.sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));
    privateSources.sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));

    return [
      ...testedPublic.map((item) => item.source),
      ...untestedPublic,
      ...failedPublic,
      ...privateSources,
    ];
  }, [
    availableSources,
    currentSource,
    currentId,
    videoInfoMap,
    parseSpeedToKBps,
    isPrivateOrNetdiskSource,
  ]);

  const lastSmartCandidatesRef = useRef<{
    sources: SearchResult[];
    signature: string;
  } | null>(null);

  useEffect(() => {
    const signature = smartSourceCandidates
      .map((item) => `${item.source}-${item.id}`)
      .join('\0');
    const prev = lastSmartCandidatesRef.current;
    if (
      prev &&
      prev.sources === availableSources &&
      prev.signature === signature
    ) {
      return;
    }
    lastSmartCandidatesRef.current = { sources: availableSources, signature };
    onSmartSourceCandidatesChange?.(smartSourceCandidates);
  }, [onSmartSourceCandidatesChange, smartSourceCandidates, availableSources]);

  // 重新测试单个源
  const handleRetestSource = useCallback(
    async (source: SearchResult, e: React.MouseEvent) => {
      e.stopPropagation(); // 阻止事件冒泡，避免触发换源
      const sourceKey = `${source.source}-${source.id}`;

      // 标记为正在测试
      setRetestingSources((prev) => new Set(prev).add(sourceKey));

      // 从已尝试列表中移除，允许重新测试
      setAttemptedSources((prev) => {
        const newSet = new Set(prev);
        newSet.delete(sourceKey);
        return newSet;
      });

      // 同步更新 ref
      attemptedSourcesRef.current.delete(sourceKey);

      // 执行测试
      try {
        await getVideoInfo(source);
      } finally {
        // 无论成功或失败，都移除测试标记
        setRetestingSources((prev) => {
          const newSet = new Set(prev);
          newSet.delete(sourceKey);
          return newSet;
        });
      }
    },
    [getVideoInfo]
  );

  const currentEpisodeGroup = episodeGroupsAsc[currentPage] ?? {
    label: '',
    episodes: [],
  };

  // 网盘 / OpenList / 小雅源保留真实云盘文件名，默认以横向列表视图完整展示
  const isCloudFileSource =
    currentSource === 'openlist' ||
    currentSource === 'xiaoya' ||
    isNetdiskSource(currentSource);

  const hasCloudFileTitles = useMemo(
    () =>
      isCloudFileSource &&
      Array.isArray(episodes_titles) &&
      episodes_titles.some((t) => !!t && t.trim() !== ''),
    [isCloudFileSource, episodes_titles]
  );

  // 弹幕/TMDB 提供了分集名称，或网盘源有真实文件名时，选集默认改为横向列表形式展示
  const hasRichEpisodeNames = useMemo(
    () =>
      Array.isArray(richEpisodeNames) &&
      richEpisodeNames.some((n) => !!n && n.trim() !== ''),
    [richEpisodeNames]
  );

  const shouldPreferListView = hasCloudFileTitles || hasRichEpisodeNames;

  // 无有效名称时自动网格；有分集名或网盘真实文件名时自动切横向列表，且尊重用户手动切换
  useEffect(() => {
    if (!shouldPreferListView) {
      setEpisodeViewMode('grid');
      return;
    }
    if (userSetViewModeRef.current) return;
    setEpisodeViewMode('list');
  }, [shouldPreferListView]);

  // 点击菜单外部或按 Escape 关闭三点菜单
  useEffect(() => {
    if (!showEpisodeMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        episodeMenuRef.current &&
        !episodeMenuRef.current.contains(e.target as Node)
      ) {
        setShowEpisodeMenu(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowEpisodeMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showEpisodeMenu]);

  const episodeTabs = useMemo<GlassTabOption<'episodes' | 'sources' | 'danmaku' | 'subtitles'>[]>(() => {
    const tabs: GlassTabOption<'episodes' | 'sources' | 'danmaku' | 'subtitles'>[] = [
      {
        value: 'episodes',
        label: (
          <span className={`inline-flex items-center gap-1 ${isRoomMember ? 'opacity-50 cursor-not-allowed' : ''}`}>
            <span>选集</span>
            {isRoomMember && <Lock className='h-3 w-3' aria-hidden='true' />}
          </span>
        ),
        'aria-label': isRoomMember ? '选集（房员已锁定）' : '选集',
      },
      {
        value: 'sources',
        label: (
          <span className={`inline-flex items-center gap-1 ${isRoomMember ? 'opacity-50 cursor-not-allowed' : ''}`}>
            <span>换源</span>
            {isRoomMember && <Lock className='h-3 w-3' aria-hidden='true' />}
          </span>
        ),
        'aria-label': isRoomMember ? '换源（房员已锁定）' : '换源',
      },
      {
        value: 'danmaku',
        label: '弹幕',
      },
    ];
    if (subtitlePanelProps) {
      tabs.push({
        value: 'subtitles',
        label: '字幕',
      });
    }
    return tabs;
  }, [isRoomMember, subtitlePanelProps]);

  return (
    <div className='f1-episode-workspace px-4 py-0 h-full min-h-0 flex flex-col overflow-hidden'>
      {/* 主要的 Tab 切换 - 液态胶囊分段器 */}
      <div className='f1-episode-tabs flex-shrink-0'>
        <GlassTabs<'episodes' | 'sources' | 'danmaku' | 'subtitles'>
          aria-label={subtitlePanelProps ? '选集、换源、弹幕与字幕' : '选集、换源与弹幕'}
          size='sm'
          value={activeTab}
          options={episodeTabs}
          onValueChange={(next) => {
            if (isRoomMember && next !== 'danmaku' && next !== 'subtitles') return;
            if (next === 'sources') {
              handleSourceTabClick();
            } else {
              setActiveTab(next);
            }
          }}
          className='w-full'
        />
      </div>

      {/* 字幕 Tab 内容 */}
      {activeTab === 'subtitles' && subtitlePanelProps && (
        <div className='ptv-content-in flex-1 min-h-0 overflow-hidden'>
          <SubtitlePanel
            videoTitle={videoTitle || ''}
            {...subtitlePanelProps}
          />
        </div>
      )}

      {/* 弹幕 Tab 内容 */}
      {activeTab === 'danmaku' && onDanmakuSelect && (
        <div className='ptv-content-in flex-1 min-h-0 overflow-hidden'>
          <DanmakuPanel
            videoTitle={videoTitle || ''}
            currentEpisodeIndex={value - 1}
            onDanmakuSelect={onDanmakuSelect}
            currentSelection={currentDanmakuSelection || null}
            offsets={danmakuOffsets}
            onOffsetChange={onDanmakuOffsetChange}
            onUploadDanmaku={onUploadDanmaku}
            onEpisodesLoaded={onDanmakuEpisodesLoaded}
          />
        </div>
      )}

      {/* 选集 Tab 内容 */}
      {activeTab === 'episodes' && (
        <div className='ptv-content-in flex flex-col flex-1 min-h-0'>
          {/* 分类标签 */}
          <div className='f1-episode-range relative z-30 flex items-center gap-2 flex-shrink-0'>
            <div
              className='flex-1 min-w-0 overflow-x-auto scrollbar-hide'
              ref={categoryContainerRef}
              onMouseEnter={() => setIsCategoryHovered(true)}
              onMouseLeave={() => setIsCategoryHovered(false)}
            >
              <div className='flex gap-1.5 min-w-max'>
                {categories.map((label, idx) => {
                  const isActive = idx === displayPage;
                  return (
                    <button
                      type='button'
                      key={label}
                      ref={(el) => {
                        buttonRefs.current[idx] = el;
                      }}
                      aria-pressed={isActive}
                      onClick={() => handleCategoryClick(idx)}
                      className={`min-w-[4.5rem] px-3 relative py-2 text-sm font-medium transition-colors whitespace-nowrap flex-shrink-0 text-center
                        ${isActive
                          ? 'text-apex-accent font-semibold'
                          : inactiveActionTextClass
                        }
                      `.trim()}
                    >
                      {label}
                      <div className={`absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-apex-accent origin-center transition-transform duration-200 ${isActive ? 'scale-x-100' : 'scale-x-0'}`} />
                    </button>
                  );
                })}
              </div>
            </div>
            {/* 向上/向下按钮 */}
            <ApexButton
              tone={descending ? 'primary' : 'surface'}
              size='sm'
              iconOnly
              pull={false}
              aria-label={descending ? '切换为正序' : '切换为倒序'}
              aria-pressed={descending}
              title={descending ? '切换为正序' : '切换为倒序'}
              onClick={() => {
                // 切换集数排序（正序/倒序）
                setDescending((prev) => !prev);
              }}
              icon={<AnimatedSortIcon descending={descending} size={16} />}
            />
            {/* 更多菜单（集数视图切换 / 集数屏蔽 / 手动矫正标题） */}
            <div
              className='relative flex-shrink-0'
              ref={episodeMenuRef}
            >
              <ApexButton
                tone={showEpisodeMenu ? 'primary' : 'surface'}
                size='sm'
                iconOnly
                pull={false}
                onClick={() => setShowEpisodeMenu((v) => !v)}
                title='更多选集选项'
                aria-label='更多选集选项'
                aria-haspopup='menu'
                aria-expanded={showEpisodeMenu}
                icon={<MoreVertical className='w-4 h-4' aria-hidden='true' />}
              />
              {showEpisodeMenu && (
                <div
                  className='ptv-menu ptv-pop-in origin-top-right absolute right-0 top-11 z-50 min-w-[10rem] p-1.5'
                  role='menu'
                >
                  <button
                    type='button'
                    role='menuitem'
                    className='w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-left text-apex-text hover:bg-apex-soft transition-colors'
                    onClick={() => {
                      userSetViewModeRef.current = true;
                      setEpisodeViewMode((m) =>
                        m === 'list' ? 'grid' : 'list'
                      );
                      setShowEpisodeMenu(false);
                    }}
                  >
                    {episodeViewMode === 'list' ? (
                      <LayoutGrid className='w-4 h-4 text-apex-muted' />
                    ) : (
                      <ListIcon className='w-4 h-4 text-apex-muted' />
                    )}
                    <span>
                      {episodeViewMode === 'list' ? '网格视图' : '列表视图'}
                    </span>
                  </button>
                  <button
                    type='button'
                    role='menuitem'
                    className='w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-left text-apex-text hover:bg-apex-soft transition-colors'
                    onClick={() => {
                      setShowFilterSettings(true);
                      setShowEpisodeMenu(false);
                    }}
                  >
                    <Settings className='w-4 h-4 text-apex-muted' />
                    <span>集数屏蔽</span>
                  </button>
                  <button
                    type='button'
                    role='menuitem'
                    className='w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-left text-apex-text hover:bg-apex-soft transition-colors'
                    onClick={() => {
                      setShowTitleCorrect(true);
                      setShowEpisodeMenu(false);
                    }}
                  >
                    <Wand2 className='w-4 h-4 text-apex-muted' />
                    <span>手动矫正标题</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 集数列表（列表视图）/ 网格 */}
          {episodeViewMode === 'list' ? (
            <div
              key={`list-${currentPage}-${descending ? 'desc' : 'asc'}`}
              className='ptv-fade-in flex flex-col gap-2 overflow-y-auto overscroll-contain flex-1 min-h-0 content-start pb-[max(1rem,env(safe-area-inset-bottom))]'
            >
              {(() => {
                const episodes = descending
                  ? [...currentEpisodeGroup.episodes].reverse()
                  : currentEpisodeGroup.episodes;
                // 过滤掉被屏蔽的集数，但保持原有索引
                return episodes
                  .filter(episodeNumber => !isEpisodeFiltered(episodeNumber))
                  .map((episodeNumber) => {
                    const cloudTitle = isCloudFileSource
                      ? episodes_titles?.[episodeNumber - 1]?.trim()
                      : '';
                    const rawName = richEpisodeNames?.[episodeNumber - 1]?.trim();
                    const fallbackTitle = episodes_titles?.[episodeNumber - 1]?.trim();
                    const name =
                      cloudTitle ||
                      rawName ||
                      fallbackTitle ||
                      `第 ${episodeNumber} 集`;
                    return (
                      <EpisodeListItem
                        key={episodeNumber}
                        episodeNumber={episodeNumber}
                        isActive={episodeNumber === value}
                        isWatched={watchedEpisodes.has(episodeNumber)}
                        name={name}
                        multiline={isCloudFileSource}
                        inactiveRowClass={inactiveEpisodeRowClass}
                        onSelect={handleEpisodeClick}
                      />
                    );
                  });
              })()}
            </div>
          ) : (
            <div
              key={`grid-${currentPage}-${descending ? 'desc' : 'asc'}`}
              className='ptv-fade-in grid grid-cols-[repeat(auto-fill,minmax(56px,1fr))] gap-2 overflow-y-auto overscroll-contain flex-1 min-h-0 content-start pb-[max(1rem,env(safe-area-inset-bottom))]'
            >
              {(() => {
                const episodes = descending
                  ? [...currentEpisodeGroup.episodes].reverse()
                  : currentEpisodeGroup.episodes;
                // 过滤掉被屏蔽的集数，但保持原有索引
                return episodes
                  .filter(episodeNumber => !isEpisodeFiltered(episodeNumber))
                  .map((episodeNumber) => (
                    <EpisodeButton
                      key={episodeNumber}
                      episodeNumber={episodeNumber}
                      isActive={episodeNumber === value}
                      isWatched={watchedEpisodes.has(episodeNumber)}
                      originalTitle={episodes_titles?.[episodeNumber - 1]}
                      inactiveEpisodeClass={inactiveEpisodeClass}
                      enableOriginalNamePopup={isCloudFileSource}
                      onSelect={handleEpisodeClick}
                      onShowOriginalName={showEpisodeNamePopup}
                    />
                  ));
              })()}
            </div>
          )}
        </div>
      )}

      {/* 换源 Tab 内容 */}
      {activeTab === 'sources' && (
        <div className='ptv-content-in flex flex-1 min-h-0 flex-col overflow-hidden'>
          {/* 全部重测按钮 - 右上角 */}
          {!sourceSearchLoading && !sourceSearchError && availableSources.length > 0 && (
            <div className='flex flex-shrink-0 items-center justify-between gap-2 mb-2 px-1 pb-2 border-b border-apex-line'>
              <span className={`text-xs ${mutedTextClass}`}>
                共 <AnimatedNumber value={availableSources.length} /> 个播放源
              </span>
              <ApexButton
                tone='surface'
                size='sm'
                pull={false}
                icon={
                  <AnimatedRefreshIcon
                    spinning={isRetestingAll || isInitialTesting}
                    size={14}
                  />
                }
                iconPosition='start'
                onClick={retestAllSources}
                disabled={isRetestingAll || retestingSources.size > 0 || isInitialTesting}
              >
                {isRetestingAll ? '重测中...' : isInitialTesting ? '测速中...' : '全部重测'}
              </ApexButton>
            </div>
          )}

          {sourceSearchLoading && (
            <div className='flex items-center justify-center py-8'>
              <div className='animate-spin rounded-full h-7 w-7 border-2 border-apex-accent border-t-transparent'></div>
              <span className={`ml-2.5 text-sm ${mutedTextClass}`}>
                搜索中...
              </span>
            </div>
          )}

          {sourceSearchError && (
            <div className='flex items-center justify-center py-8'>
              <div className='flex flex-col items-center text-center gap-2'>
                <AlertTriangle className='h-6 w-6 text-apex-error' aria-hidden='true' />
                <p className='text-sm text-apex-error'>
                  {sourceSearchError}
                </p>
              </div>
            </div>
          )}

          {!sourceSearchLoading &&
            !sourceSearchError &&
            availableSources.length === 0 && (
              <div className='flex items-center justify-center py-8'>
                <div className='flex flex-col items-center text-center gap-2'>
                  <Tv className='h-6 w-6 text-apex-muted' aria-hidden='true' />
                  <p className={`text-sm ${mutedTextClass}`}>
                    暂无可用的换源
                  </p>
                </div>
              </div>
            )}

          {!sourceSearchLoading &&
            !sourceSearchError &&
            availableSources.length > 0 && (
              <div className='flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-2 px-1 -mx-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]'>
                {orderedSources.map((source, index) => {
                    const isCurrentSource =
                      source.source?.toString() === currentSource?.toString() &&
                      source.id?.toString() === currentId?.toString();
                    return (
                      <div
                        key={`${source.source}-${source.id}`}
                        role='button'
                        tabIndex={0}
                        aria-current={isCurrentSource ? 'true' : undefined}
                        onClick={() =>
                          !isCurrentSource && handleSourceClick(source)
                        }
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter' && e.key !== ' ') return;
                          if (e.key === ' ') e.preventDefault();
                          if (!isCurrentSource) {
                            handleSourceClick(source);
                          }
                        }}
                        className={`flex items-start gap-3 px-2.5 py-3 rounded-xl transition-colors select-none duration-150 relative border
                      ${isCurrentSource
                         ? 'bg-apex-selected border-apex-accent/40'
                          : 'border-transparent hover:bg-apex-soft cursor-pointer'
                          }`.trim()}
                      >
                        {/* 封面 */}
                        <div className='flex-shrink-0 w-12 h-20 bg-gray-300 dark:bg-gray-600 rounded overflow-hidden flex items-center justify-center'>
                          {source.source === 'directplay' ? (
                            <LinkIcon className='w-6 h-6 text-blue-500' />
                          ) : source.poster ? (
                            <ProxyImage
                              originalSrc={source.poster}
                              alt={source.title}
                              className='w-full h-full object-cover'
                              retryOnError={false}
                              onError={(e) => {
                                const target = e.target as HTMLImageElement;
                                target.style.display = 'none';
                              }}
                            />
                          ) : null}
                        </div>

                        {/* 信息区域 */}
                        <div className='flex-1 min-w-0 flex flex-col justify-between min-h-20 gap-1.5'>
                          {/* 标题和分辨率 - 顶部 */}
                          <div className='flex items-start justify-between gap-3 h-6'>
                            <div className='flex-1 min-w-0 relative group/title'>
                              <h3 className={`font-medium text-base truncate ${sourceTitleClass} leading-none`}>
                                {source.title}
                              </h3>
                              {/* 标题级别的 tooltip - 第一个元素不显示 */}
                              {index !== 0 && (
                                <div className='absolute bottom-full left-1/2 transform -translate-x-1/2 mb-2 px-3 py-1 bg-gray-800 text-white text-xs rounded-md shadow-lg opacity-0 invisible group-hover/title:opacity-100 group-hover/title:visible transition-[opacity,visibility] duration-200 ease-out delay-100 whitespace-nowrap z-[500] pointer-events-none'>
                                  {source.title}
                                  <div className='absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-800'></div>
                                </div>
                              )}
                            </div>
                            {(() => {
                              const sourceKey = `${source.source}-${source.id}`;
                              const videoInfo = videoInfoMap.get(sourceKey);

                              if (videoInfo && videoInfo.quality !== '未知') {
                                if (videoInfo.hasError) {
                                  return (
                                    <div className='bg-gray-500/10 dark:bg-gray-400/20 text-red-600 dark:text-red-400 px-1.5 py-0 rounded text-xs flex-shrink-0 min-w-[50px] text-center'>
                                      {videoInfo.errorType === 'timeout'
                                        ? '超时'
                                        : '无法访问'}
                                    </div>
                                  );
                                } else {
                                  // 根据分辨率设置不同颜色：2K、4K为紫色，1080p、720p为绿色，其他为黄色
                                  const isUltraHigh = ['4K', '2K'].includes(
                                    videoInfo.quality
                                  );
                                  const isHigh = ['1080p', '720p'].includes(
                                    videoInfo.quality
                                  );
                                  const textColorClasses = isUltraHigh
                                    ? "text-apex-accent-on-soft dark:text-apex-accent-on-soft"
                                    : isHigh
                                      ? 'text-green-600 dark:text-green-400'
                                      : 'text-yellow-600 dark:text-yellow-400';

                                  return (
                                    <div
                                      className={`bg-gray-500/10 dark:bg-gray-400/20 ${textColorClasses} px-1.5 py-0 rounded text-xs flex-shrink-0 min-w-[50px] text-center`}
                                    >
                                      {videoInfo.quality}
                                    </div>
                                  );
                                }
                              }

                              return null;
                            })()}
                          </div>

                          {/* 源名称和集数信息 - 垂直居中 */}
                          <div className='flex items-center justify-between'>
                            <span className={`text-xs px-2 py-1 border rounded ${sourcePillTextClass} ${
                              source.source === 'xiaoya' ? 'border-blue-500' : isNetdiskSource(source.source) ? "border-apex-accent" : source.source === 'openlist' || source.source === 'emby' || source.source?.startsWith('emby_')
                           ? 'border-yellow-500'
                                : 'border-gray-500/60'
                      }`}>
                              {source.source_name}
                            </span>
                            {source.episodes.length > 1 && (
                              <span className={`text-xs ${faintTextClass} font-medium`}>
                                {source.episodes.length} 集
                              </span>
                            )}
                          </div>

                          {/* 网络信息 - 底部 */}
                          <div className='flex items-center justify-between gap-2 min-h-6'>
                            <div className='flex items-end gap-3'>
                              {(() => {
                                const sourceKey = `${source.source}-${source.id}`;
                                const videoInfo = videoInfoMap.get(sourceKey);
                                if (videoInfo) {
                                  if (!videoInfo.hasError) {
                                    return (
                                      <div className='flex items-end gap-3 text-xs'>
                                        <div className='text-green-600 dark:text-green-400 font-medium text-xs'>
                                          {videoInfo.loadSpeed}
                                        </div>
                                        <div className='text-orange-600 dark:text-orange-400 font-medium text-xs'>
                                          {Number.isFinite(videoInfo.pingTime) ? (
                                            <AnimatedNumber
                                              value={videoInfo.pingTime}
                                              suffix='ms'
                                            />
                                          ) : (
                                            '--'
                                          )}
                                        </div>
                                        {videoInfo.bitrate && videoInfo.bitrate !== '未知' && (
                                          <div className="text-apex-accent-on-soft dark:text-apex-accent-on-soft font-medium text-xs">
                                            {videoInfo.bitrate}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  } else {
                                    return (
                                      <div className='text-red-500/90 dark:text-red-400 font-medium text-xs'>
                                        {videoInfo.errorType === 'timeout'
                                          ? '测速超时'
                                          : '源无法访问'}
                                      </div>
                                    );
                                  }
                                }
                                return null;
                              })()}
                            </div>
                            {/* 重新测试按钮 */}
                            {(() => {
                              // 私人影库、网盘及脚本源不显示重新测试按钮
                              if (shouldSkipSpeedTest(source.source)) {
                                return null;
                              }

                              const sourceKey = `${source.source}-${source.id}`;
                              const isTesting = retestingSources.has(sourceKey);
                              const videoInfo = videoInfoMap.get(sourceKey);

                              // 只有第一次测试完成后（有测速数据）才显示重新测试按钮
                              if (videoInfo) {
                                return (
                                  <ApexButton
                                    tone='surface'
                                    size='sm'
                                    pull={false}
                                    touchExpand
                                    icon={<AnimatedRefreshIcon spinning={isTesting} size={13} />}
                                    iconPosition='start'
                                    onClick={(e) => handleRetestSource(source, e)}
                                    disabled={isTesting}
                                    className='f1-compact-btn !h-7 !px-2.5 !text-xs'
                                  >
                                    {isTesting ? '测试中...' : '重新测试'}
                                  </ApexButton>
                                );
                              }
                              return null;
                            })()}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                {/* 后台加载提示 */}
                {backgroundSourcesLoading && (
                  <div className='flex items-center justify-center py-6 border-t border-gray-300 dark:border-gray-700'>
                    <div className='animate-spin rounded-full h-6 w-6 border-b-2 border-green-500'></div>
                    <span className={`ml-2 text-sm ${mutedTextClass}`}>
                      正在加载更多播放源...
                    </span>
                  </div>
                )}
                <div className='flex-shrink-0 mt-auto pt-2 border-t border-apex-line'>
                  <ApexButton
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => {
                      if (videoTitle) {
                        router.push(
                          `/search?q=${encodeURIComponent(videoTitle)}`
                        );
                      }
                    }}
                    className='w-full !text-xs'
                  >
                    影片匹配有误？点击去搜索
                  </ApexButton>
                </div>
              </div>
            )}
        </div>
      )}

      {/* 集数过滤设置弹窗 */}
      <EpisodeFilterSettings
        isOpen={showFilterSettings}
        onClose={() => setShowFilterSettings(false)}
        onConfigUpdate={(config) => {
          onFilterConfigUpdate?.(config);
        }}
        onShowToast={onShowToast}
      />

      {/* 手动矫正标题弹窗 */}
      <EpisodeTitleCorrectDialog
        isOpen={showTitleCorrect}
        onClose={() => setShowTitleCorrect(false)}
        videoTitle={videoTitle || ''}
        totalEpisodes={totalEpisodes}
      />

      {/* 原集名 popup：移动端长按 / 桌面右键，样式对齐标题上方 aka 提示 */}
      {episodeNamePopup &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className='ptv-pop-in fixed z-[1000] px-3 py-2 bg-gray-800 dark:bg-gray-900 text-white text-sm rounded-lg shadow-xl pointer-events-none max-w-[min(80vw,20rem)]'
            style={{
              left: episodeNamePopup.x,
              top: episodeNamePopup.y,
              transform:
                episodeNamePopup.placement === 'top'
                  ? 'translate(-50%, -100%)'
                  : 'translate(-50%, 0)',
            }}
            role='tooltip'
          >
            <div className='text-sm break-words whitespace-normal'>
              {episodeNamePopup.title}
            </div>
            {episodeNamePopup.placement === 'top' ? (
              <div className='absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-800 dark:border-t-gray-900' />
            ) : (
              <div className='absolute bottom-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-b-4 border-transparent border-b-gray-800 dark:border-b-gray-900' />
            )}
          </div>,
          document.body
        )}
    </div>
  );
};

export default EpisodeSelector;
