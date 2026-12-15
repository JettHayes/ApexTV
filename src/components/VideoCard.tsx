/* eslint-disable @typescript-eslint/no-explicit-any,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

import {
  Cloud,
  ExternalLink,
  Heart,
  Info,
  Link,
  ListPlus,
  MoreHorizontal,
  PlayCircleIcon,
  Radio,
  Sparkles,
  Trash2,
  Youtube,
} from 'lucide-react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react';

import { isAnimeCategoryText } from '@/lib/anime-keyword-expr';
import { formatAIWelcomeMessage } from '@/lib/ai-welcome';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { getBangumiSubjectUrl } from '@/lib/bangumi.client';
import {
  deleteFavorite,
  deletePlayRecord,
  generateStorageKey,
  isFavorited,
  saveFavorite,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { isDuanjuVerticalDisabled } from '@/lib/duanju.client';
import { motionDuration } from '@/lib/motion';
import { isNetdiskSource } from '@/lib/netdisk/source';
import { appendSpecialSourceParam } from '@/lib/special-source.client';
import type { TMDBVideoItem } from '@/lib/tmdb.client';
import {
  base58Decode,
  clearBangumiImageFallbackCacheIfFailed,
  ensureBangumiImagePrimaryProbed,
  getBangumiImageFallbackUrl,
  getDoubanImageFallbackUrl,
  processImageUrl,
  tryApplyBangumiImageFallback,
  tryApplyDoubanImageFallback,
} from '@/lib/utils';
import { useLongPress } from '@/hooks/useLongPress';

import AIChatPanel from '@/components/AIChatPanel';
import AnimeSubscribeModal from '@/components/AnimeSubscribeModal';
import DetailPanel from '@/components/DetailPanel';
import { ImagePlaceholder } from '@/components/ImagePlaceholder';
import ImageViewer from '@/components/ImageViewer';
import MobileActionSheet from '@/components/MobileActionSheet';
import TrailerPickerDialog from '@/components/TrailerPickerDialog';
import { useWatchRoomContextSafe } from '@/components/WatchRoomProvider';

const OrganizeVideoDialog = dynamic(() => import('./OrganizeVideoDialog'), { ssr: false });

export interface VideoCardProps {
  id?: string;
  source?: string;
  title?: string;
  query?: string;
  poster?: string;
  posterCaption?: string;
  episodes?: number;
  source_name?: string;
  source_names?: string[];
  progress?: number;
  year?: string;
  from:
    | 'playrecord'
    | 'favorite'
    | 'search'
    | 'douban'
    | 'tmdb'
    | 'source-search';
  currentEpisode?: number;
  douban_id?: number;
  tmdb_id?: number;
  onDelete?: () => void;
  rate?: string;
  type?: string;
  isBangumi?: boolean;
  /** 明确标记为动漫（豆瓣动漫页 / CMS 等） */
  isAnime?: boolean;
  /** CMS 分类名，用于启发式识别动漫 */
  typeName?: string;
  isAggregate?: boolean;
  origin?: 'vod' | 'live';
  releaseDate?: string; // 上映日期，格式：YYYY-MM-DD
  isUpcoming?: boolean; // 是否为即将上映
  seasonNumber?: number; // 季度编号
  seasonName?: string; // 季度名称
  orientation?: 'vertical' | 'horizontal'; // 卡片方向
  playTime?: number; // 当前播放时间（秒）
  totalTime?: number; // 总时长（秒）
  cmsData?: {
    desc?: string;
    episodes?: string[];
    episodes_titles?: string[];
  };
  onBeforeNavigate?: () => void;
  isDuanju?: boolean; // 短剧标识，用于播放页跳过"上次播放到"提示
}

export type VideoCardHandle = {
  setEpisodes: (episodes?: number) => void;
  setSourceNames: (names?: string[]) => void;
  setDoubanId: (id?: number) => void;
};

const VideoCard = forwardRef<VideoCardHandle, VideoCardProps>(
  function VideoCard(
    {
      id,
      title = '',
      query = '',
      poster = '',
      posterCaption,
      episodes,
      source,
      source_name,
      source_names,
      progress = 0,
      year,
      from,
      currentEpisode,
      douban_id,
      tmdb_id,
      onDelete,
      rate,
      type = '',
      isBangumi = false,
      isAnime = false,
      typeName,
      isAggregate = false,
      origin = 'vod',
      releaseDate,
      isUpcoming = false,
      seasonNumber,
      seasonName,
      orientation = 'vertical',
      playTime,
      totalTime,
      cmsData,
      onBeforeNavigate,
      isDuanju,
    }: VideoCardProps,
    ref
  ) {
    const router = useRouter();
    const watchRoomContext = useWatchRoomContextSafe();
    // 观影室状态下短剧不走竖屏沉浸播放页（/duanju/play 不支持房间同步）
    const isInWatchRoom = Boolean(watchRoomContext?.currentRoom);
    const [showOrganizeVideo, setShowOrganizeVideo] = useState(false);
    const [showAnimeSubscribe, setShowAnimeSubscribe] = useState(false);
    const [animeSubscribeToast, setAnimeSubscribeToast] = useState('');
    const isAdminUser = useMemo(() => {
      const auth = getAuthInfoFromBrowserCookie();
      return auth?.role === 'admin' || auth?.role === 'owner';
    }, []);
    const resolvedIsAnime = useMemo(
      () =>
        Boolean(isBangumi || isAnime || isAnimeCategoryText(typeName)),
      [isBangumi, isAnime, typeName]
    );
    const actualTitle = title;
    const actualPoster = poster;
    const netdiskPosterPlaceholder = '/placeholder-cloud.svg';
    const processedPoster = useMemo(
      () =>
        actualPoster
          ? processImageUrl(actualPoster)
          : isNetdiskSource(source)
          ? netdiskPosterPlaceholder
          : '',
      [actualPoster, source, netdiskPosterPlaceholder]
    );
    const [favorited, setFavorited] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [placeholderHidden, setPlaceholderHidden] = useState(false);
    const [showMobileActions, setShowMobileActions] = useState(false);
    const [mobileActionsLoaded, setMobileActionsLoaded] = useState(false);
    const [searchFavorited, setSearchFavorited] = useState<boolean | null>(
      null
    ); // 搜索结果的收藏状态
    const [showAIChat, setShowAIChat] = useState(false);
    const [isAIStreaming, setIsAIStreaming] = useState(false);
    const [aiEnabled, setAiEnabled] = useState(false);
    const [rateBadgeStyle, setRateBadgeStyle] = useState<
      'default' | 'flag' | 'medal'
    >('flag');
    const [aiDefaultMessageWithVideo, setAiDefaultMessageWithVideo] =
      useState('');
    const [showDetailPanel, setShowDetailPanel] = useState(false);
    const [showImageViewer, setShowImageViewer] = useState(false);
    const [showUpcomingInfo, setShowUpcomingInfo] = useState(false); // 控制即将上映倒计时的显示
    const [showTrailerPicker, setShowTrailerPicker] = useState(false);
    const [trailerPickerLoaded, setTrailerPickerLoaded] = useState(false);
    const [animeSubscribeLoaded, setAnimeSubscribeLoaded] = useState(false);
    const [trailerLoading, setTrailerLoading] = useState(false);
    const [trailerError, setTrailerError] = useState<string | null>(null);
    const [trailerVideos, setTrailerVideos] = useState<TMDBVideoItem[]>([]);
    const [displayPoster, setDisplayPoster] = useState(processedPoster);

    const openMobileActions = useCallback(() => {
      setMobileActionsLoaded(true);
      setShowMobileActions(true);
    }, []);

    // 图片淡入完成后再卸载骨架屏，避免 onLoad 瞬间撤掉占位层导致一帧闪白
    useEffect(() => {
      if (!isLoading) {
        setPlaceholderHidden(false);
        return;
      }
      const delay = motionDuration(340);
      if (delay <= 0) {
        setPlaceholderHidden(true);
        return;
      }
      const timer = window.setTimeout(() => setPlaceholderHidden(true), delay);
      return () => window.clearTimeout(timer);
    }, [isLoading]);

    // 检查AI功能是否启用
    useEffect(() => {
      if (typeof window !== 'undefined') {
        const enabled =
          (window as any).RUNTIME_CONFIG?.AI_ENABLED &&
          (window as any).RUNTIME_CONFIG?.AI_ENABLE_VIDEOCARD_ENTRY;
        setAiEnabled(enabled);

        // 加载AI默认消息配置
        const defaultMsg = (window as any).RUNTIME_CONFIG
          ?.AI_DEFAULT_MESSAGE_WITH_VIDEO;
        if (defaultMsg) {
          setAiDefaultMessageWithVideo(defaultMsg);
        }

        // 评分星标样式
        const badgeStyle = (window as any).RUNTIME_CONFIG?.RATE_BADGE_STYLE;
        if (
          badgeStyle === 'default' ||
          badgeStyle === 'flag' ||
          badgeStyle === 'medal'
        ) {
          setRateBadgeStyle(badgeStyle);
        }
      }
    }, []);

    // 可外部修改的可控字段
    const [dynamicEpisodes, setDynamicEpisodes] = useState<number | undefined>(
      episodes
    );
    const [dynamicSourceNames, setDynamicSourceNames] = useState<
      string[] | undefined
    >(source_names);
    const [dynamicDoubanId, setDynamicDoubanId] = useState<number | undefined>(
      douban_id
    );

    useEffect(() => {
      setDynamicEpisodes(episodes);
    }, [episodes]);

    useEffect(() => {
      setDynamicSourceNames(source_names);
    }, [source_names]);

    useEffect(() => {
      setDynamicDoubanId(douban_id);
    }, [douban_id]);

    useEffect(() => {
      setDisplayPoster(processedPoster);
    }, [processedPoster]);

    useEffect(() => {
      if (!actualPoster) return;
      let cancelled = false;
      void ensureBangumiImagePrimaryProbed().then((reachable) => {
        if (cancelled || reachable) return;
        const fallback = getBangumiImageFallbackUrl(actualPoster);
        if (fallback) setDisplayPoster(fallback);
      });
      return () => { cancelled = true; };
    }, [actualPoster]);

    useImperativeHandle(ref, () => ({
      setEpisodes: (eps?: number) => setDynamicEpisodes(eps),
      setSourceNames: (names?: string[]) => setDynamicSourceNames(names),
      setDoubanId: (id?: number) => setDynamicDoubanId(id),
    }));

    const actualSource = source;
    const actualId = id;
    const actualDoubanId = dynamicDoubanId;
    const actualEpisodes = dynamicEpisodes;
    const actualYear = year;
    const actualQuery = query || '';
    const actualSearchType = type;
    const isDirectPlaySource = actualSource === 'directplay';
    const directLinkUrl = useMemo(() => {
      if (!isDirectPlaySource || !actualId) return '';
      try {
        return base58Decode(actualId);
      } catch {
        return '';
      }
    }, [isDirectPlaySource, actualId]);
    const displayYear = useMemo(() => {
      if (!actualYear) return '';
      const normalized = actualYear.trim();
      if (!normalized || normalized === 'unknown') return '';
      const digits = normalized.replace(/\D/g, '');
      if (!digits) return normalized;
      return digits.slice(-2).padStart(2, '0');
    }, [actualYear]);

    // 获取收藏状态（搜索结果页面不检查）
    useEffect(() => {
      if (from === 'douban' || from === 'search' || !actualSource || !actualId)
        return;

      const fetchFavoriteStatus = async () => {
        try {
          const fav = await isFavorited(actualSource, actualId);
          setFavorited(fav);
        } catch (err) {
          throw new Error('检查收藏状态失败');
        }
      };

      fetchFavoriteStatus();

      // 监听收藏状态更新事件
      const storageKey = generateStorageKey(actualSource, actualId);
      const unsubscribe = subscribeToDataUpdates(
        'favoritesUpdated',
        (newFavorites: Record<string, any>) => {
          // 检查当前项目是否在新的收藏列表中
          const isNowFavorited = !!newFavorites[storageKey];
          setFavorited(isNowFavorited);
        }
      );

      return unsubscribe;
    }, [from, actualSource, actualId]);

    const handleToggleFavorite = useCallback(
      async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (from === 'douban' || !actualSource || !actualId) return;

        try {
          // 确定当前收藏状态
          const currentFavorited =
            from === 'search' ? searchFavorited : favorited;

          if (currentFavorited) {
            // 如果已收藏，删除收藏
            await deleteFavorite(actualSource, actualId);
            if (from === 'search') {
              setSearchFavorited(false);
            } else {
              setFavorited(false);
            }
          } else {
            // 如果未收藏，添加收藏
            await saveFavorite(actualSource, actualId, {
              title: actualTitle,
              source_name: source_name || '',
              year: actualYear || '',
              cover: actualPoster,
              total_episodes: actualEpisodes ?? 1,
              save_time: Date.now(),
            });
            if (from === 'search') {
              setSearchFavorited(true);
            } else {
              setFavorited(true);
            }
          }
        } catch (err) {
          throw new Error('切换收藏状态失败');
        }
      },
      [
        from,
        actualSource,
        actualId,
        actualTitle,
        source_name,
        actualYear,
        actualPoster,
        actualEpisodes,
        favorited,
        searchFavorited,
      ]
    );

    const handleDeleteRecord = useCallback(
      async (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        if (from !== 'playrecord' || !actualSource || !actualId) return;
        try {
          await deletePlayRecord(actualSource, actualId);
          onDelete?.();
        } catch (err) {
          throw new Error('删除播放记录失败');
        }
      },
      [from, actualSource, actualId, onDelete]
    );

    const handleClick = useCallback(() => {
      // 即将上映的电影：单击显示上映倒计时提示，不跳转
      if (isUpcoming) {
        setShowUpcomingInfo(true);
        // 2秒后自动隐藏
        setTimeout(() => {
          setShowUpcomingInfo(false);
        }, 2000);
        return;
      }

      onBeforeNavigate?.();

      if (origin === 'live' && actualSource && actualId) {
        // 直播内容跳转到直播页面
        const url = `/live?source=${actualSource.replace(
          'live_',
          ''
        )}&id=${actualId.replace('live_', '')}`;
        router.push(url);
      } else if (
        from === 'douban' ||
        from === 'tmdb' ||
        (isAggregate && !actualSource && !actualId)
      ) {
        // 检测当前是否在 play 页面
        const isCurrentlyOnPlayPage =
          typeof window !== 'undefined' && window.location.pathname === '/play';

        let url = appendSpecialSourceParam(
          `/play?title=${encodeURIComponent(actualTitle.trim())}${
            actualYear ? `&year=${actualYear}` : ''
          }${actualSearchType ? `&stype=${actualSearchType}` : ''}${
            isAggregate ? '&prefer=true' : ''
          }${
            actualQuery
              ? `&stitle=${encodeURIComponent(actualQuery.trim())}`
              : ''
          }`
        );

        if (isCurrentlyOnPlayPage) {
          // 在 play 页面内，添加 _reload 参数强制刷新
          url += `&_reload=${Date.now()}`;
          window.location.href = url;
        } else {
          // 不在 play 页面，正常跳转
          router.push(url);
        }
      } else if (actualSource && actualId) {
        // 短剧走竖屏沉浸播放页，其余走普通播放页（本地设置可禁用竖屏模式；观影室内也禁用）
        const playPath =
          isDuanju && !isDuanjuVerticalDisabled() && !isInWatchRoom
            ? '/duanju/play'
            : '/play';
        // 检测当前是否已在目标播放页面
        const isCurrentlyOnPlayPage =
          typeof window !== 'undefined' && window.location.pathname === playPath;

        let url = appendSpecialSourceParam(
          `${playPath}?source=${actualSource}&id=${actualId}&title=${encodeURIComponent(
            actualTitle
          )}${actualYear ? `&year=${actualYear}` : ''}${
            isAggregate ? '&prefer=true' : ''
          }${
            actualQuery
              ? `&stitle=${encodeURIComponent(actualQuery.trim())}`
              : ''
          }${actualSearchType ? `&stype=${actualSearchType}` : ''}`
        );

        if (isCurrentlyOnPlayPage) {
          // 在 play 页面内，添加 _reload 参数强制刷新
          url += `&_reload=${Date.now()}`;
          window.location.href = url;
        } else {
          // 不在 play 页面，正常跳转
          router.push(url);
        }
      }
    }, [
      isUpcoming,
      origin,
      from,
      actualSource,
      actualId,
      router,
      actualTitle,
      actualYear,
      isAggregate,
      actualQuery,
      actualSearchType,
      onBeforeNavigate,
      isDuanju,
      isInWatchRoom,
    ]);

    // 新标签页播放处理函数
    const handlePlayInNewTab = useCallback(() => {
      // 即将上映的电影不跳转
      if (isUpcoming) {
        return;
      }

      onBeforeNavigate?.();

      if (origin === 'live' && actualSource && actualId) {
        // 直播内容跳转到直播页面
        const url = `/live?source=${actualSource.replace(
          'live_',
          ''
        )}&id=${actualId.replace('live_', '')}`;
        window.open(url, '_blank');
      } else if (
        from === 'douban' ||
        from === 'tmdb' ||
        (isAggregate && !actualSource && !actualId)
      ) {
        const url = appendSpecialSourceParam(
          `/play?title=${encodeURIComponent(actualTitle.trim())}${
            actualYear ? `&year=${actualYear}` : ''
          }${actualSearchType ? `&stype=${actualSearchType}` : ''}${
            isAggregate ? '&prefer=true' : ''
          }${
            actualQuery
              ? `&stitle=${encodeURIComponent(actualQuery.trim())}`
              : ''
          }`
        );
        window.open(url, '_blank');
      } else if (actualSource && actualId) {
        const url = appendSpecialSourceParam(
          `${
            isDuanju && !isDuanjuVerticalDisabled() && !isInWatchRoom
              ? '/duanju/play'
              : '/play'
          }?source=${actualSource}&id=${actualId}&title=${encodeURIComponent(
            actualTitle
          )}${actualYear ? `&year=${actualYear}` : ''}${
            isAggregate ? '&prefer=true' : ''
          }${
            actualQuery
              ? `&stitle=${encodeURIComponent(actualQuery.trim())}`
              : ''
          }${actualSearchType ? `&stype=${actualSearchType}` : ''}`
        );
        window.open(url, '_blank');
      }
    }, [
      isUpcoming,
      origin,
      from,
      actualSource,
      actualId,
      actualTitle,
      actualYear,
      isAggregate,
      actualQuery,
      actualSearchType,
      onBeforeNavigate,
      isDuanju,
      isInWatchRoom,
    ]);

    // 检查搜索结果的收藏状态
    const checkSearchFavoriteStatus = useCallback(async () => {
      if (
        from === 'search' &&
        !isAggregate &&
        actualSource &&
        actualId &&
        searchFavorited === null
      ) {
        try {
          const fav = await isFavorited(actualSource, actualId);
          setSearchFavorited(fav);
        } catch (err) {
          setSearchFavorited(false);
        }
      }
    }, [from, isAggregate, actualSource, actualId, searchFavorited]);

    // 长按操作
    const handleLongPress = useCallback(() => {
      if (!showMobileActions) {
        // 防止重复触发
        // 立即显示菜单，避免等待数据加载导致动画卡顿
        openMobileActions();

        // 异步检查收藏状态，不阻塞菜单显示
        if (
          from === 'search' &&
          !isAggregate &&
          actualSource &&
          actualId &&
          searchFavorited === null
        ) {
          checkSearchFavoriteStatus();
        }
      }
    }, [
      showMobileActions,
      openMobileActions,
      from,
      isAggregate,
      actualSource,
      actualId,
      searchFavorited,
      checkSearchFavoriteStatus,
    ]);

    // 长按手势hook
    const longPressProps = useLongPress({
      onLongPress: handleLongPress,
      onClick: handleClick, // 保持点击播放功能
      longPressDelay: 500,
    });

    // 计算距离上映的天数（使用本地时区）
    const daysUntilRelease = useMemo(() => {
      if (!isUpcoming || !releaseDate) return null;

      // 获取今天的本地日期（午夜）
      const today = new Date();
      const todayStr = `${today.getFullYear()}-${String(
        today.getMonth() + 1
      ).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

      // 将日期字符串解析为本地时区的日期对象
      // 使用 'YYYY-MM-DD' 格式直接构造，避免 UTC 解析问题
      const [releaseYear, releaseMonth, releaseDay] = releaseDate
        .split('-')
        .map(Number);
      const release = new Date(releaseYear, releaseMonth - 1, releaseDay);

      const [todayYear, todayMonth, todayDay] = todayStr.split('-').map(Number);
      const todayDate = new Date(todayYear, todayMonth - 1, todayDay);

      const diffTime = release.getTime() - todayDate.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      return diffDays;
    }, [isUpcoming, releaseDate]);

    const config = useMemo(() => {
      const configs = {
        playrecord: {
          showSourceName: true,
          showProgress: true,
          showPlayButton: true,
          showHeart: true,
          showCheckCircle: true,
          showDoubanLink: false,
          showRating: false,
          showYear: false,
        },
        favorite: {
          showSourceName: true,
          showProgress: false,
          showPlayButton: true,
          showHeart: true,
          showCheckCircle: false,
          showDoubanLink: false,
          showRating: false,
          showYear: false,
        },
        search: {
          showSourceName: true,
          showProgress: false,
          showPlayButton: true,
          showHeart: true, // 移动端菜单中需要显示收藏选项
          showCheckCircle: false,
          showDoubanLink: true, // 移动端菜单中显示豆瓣链接
          showRating: !!rate,
          showYear: true,
        },
        douban: {
          showSourceName: false,
          showProgress: false,
          showPlayButton: !isUpcoming, // 即将上映不显示播放按钮
          showHeart: false,
          showCheckCircle: false,
          showDoubanLink: false,
          showRating: !!rate,
          showYear: false,
        },
        tmdb: {
          showSourceName: false,
          showProgress: false,
          showPlayButton: !isUpcoming, // 即将上映不显示播放按钮
          showHeart: false,
          showCheckCircle: false,
          showDoubanLink: false,
          showRating: !!rate,
          showYear: false,
        },
        'source-search': {
          showSourceName: false,
          showProgress: false,
          showPlayButton: true,
          showHeart: true,
          showCheckCircle: false,
          showDoubanLink: true,
          showRating: !!rate,
          showYear: true,
        },
      };
      return configs[from] || configs.search;
    }, [from, isAggregate, douban_id, rate, isUpcoming]);
    const hasPosterRating = Boolean(config.showRating && rate);

    const upcomingReleaseText = useMemo(() => {
      if (!isUpcoming || daysUntilRelease === null) return undefined;
      if (daysUntilRelease > 0) return `${daysUntilRelease}天后上映`;
      if (daysUntilRelease === 0) return '今日上映';
      return '已上映';
    }, [isUpcoming, daysUntilRelease]);

    // 评分档位：高分暖金 / 中分主题色 / 低分冷灰（豆瓣 10 分制）
    const rateTier = useMemo(() => {
      const n = parseFloat(rate || '');
      if (!Number.isFinite(n)) return 'mid';
      if (n >= 8) return 'hi';
      if (n >= 6.5) return 'mid';
      return 'lo';
    }, [rate]);


    const openTrailerPicker = useCallback(async () => {
      if (!actualTitle) return;
      setShowMobileActions(false);
      setTrailerError(null);
      setTrailerLoading(true);
      setTrailerPickerLoaded(true);
      setShowTrailerPicker(true);

      try {
        const params = new URLSearchParams();
        if (tmdb_id) params.set('id', String(tmdb_id));
        if (actualSearchType) params.set('type', actualSearchType);
        if (actualTitle) params.set('title', actualTitle);
        if (actualYear) params.set('year', actualYear);

        const res = await fetch(`/api/tmdb/videos?${params.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || '获取预告片失败');
        }

        setTrailerVideos(data.videos || []);
      } catch (err) {
        setTrailerVideos([]);
        setTrailerError(err instanceof Error ? err.message : '获取预告片失败');
      } finally {
        setTrailerLoading(false);
      }
    }, [actualSearchType, actualTitle, actualYear, tmdb_id]);

    // 移动端操作菜单配置
    const mobileActions = useMemo(() => {
      const actions = [];

      // 播放操作
      if (config.showPlayButton) {
        actions.push({
          id: 'play',
          label: origin === 'live' ? '观看直播' : '播放',
          icon: <PlayCircleIcon size={20} />,
          onClick: handleClick,
          color: 'primary' as const,
        });

        // 新标签页播放
        actions.push({
          id: 'play-new-tab',
          label: origin === 'live' ? '新标签页观看' : '新标签页播放',
          icon: <ExternalLink size={20} />,
          onClick: handlePlayInNewTab,
          color: 'default' as const,
        });
      }

      // 聚合源信息 - 直接在菜单中展示，不需要单独的操作项

      // 收藏/取消收藏操作
      if (
        config.showHeart &&
        from !== 'douban' &&
        from !== 'tmdb' &&
        actualSource &&
        actualId
      ) {
        const currentFavorited =
          from === 'search' ? searchFavorited : favorited;

        if (from === 'search') {
          // 搜索结果：根据加载状态显示不同的选项
          if (searchFavorited !== null) {
            // 已加载完成，显示实际的收藏状态
            actions.push({
              id: 'favorite',
              label: currentFavorited ? '取消收藏' : '添加收藏',
              icon: currentFavorited ? (
                <Heart size={20} className='fill-red-600 stroke-red-600' />
              ) : (
                <Heart size={20} className='fill-transparent stroke-red-500' />
              ),
              onClick: () => {
                const mockEvent = {
                  preventDefault: () => {},
                  stopPropagation: () => {},
                } as React.MouseEvent;
                handleToggleFavorite(mockEvent);
              },
              color: currentFavorited
                ? ('danger' as const)
                : ('default' as const),
            });
          } else {
            // 正在加载中，显示占位项
            actions.push({
              id: 'favorite-loading',
              label: '收藏加载中...',
              icon: <Heart size={20} />,
              onClick: () => {}, // 加载中时不响应点击
              disabled: true,
            });
          }
        } else {
          // 非搜索结果：直接显示收藏选项
          actions.push({
            id: 'favorite',
            label: currentFavorited ? '取消收藏' : '添加收藏',
            icon: currentFavorited ? (
              <Heart size={20} className='fill-red-600 stroke-red-600' />
            ) : (
              <Heart size={20} className='fill-transparent stroke-red-500' />
            ),
            onClick: () => {
              const mockEvent = {
                preventDefault: () => {},
                stopPropagation: () => {},
              } as React.MouseEvent;
              handleToggleFavorite(mockEvent);
            },
            color: currentFavorited
              ? ('danger' as const)
              : ('default' as const),
          });
        }
      }

      // 删除播放记录操作
      if (
        config.showCheckCircle &&
        from === 'playrecord' &&
        actualSource &&
        actualId
      ) {
        actions.push({
          id: 'delete',
          label: '删除记录',
          icon: <Trash2 size={20} />,
          onClick: () => {
            const mockEvent = {
              preventDefault: () => {},
              stopPropagation: () => {},
            } as React.MouseEvent;
            handleDeleteRecord(mockEvent);
          },
          color: 'danger' as const,
        });
      }

      // 豆瓣链接操作
      if (config.showDoubanLink && actualDoubanId && actualDoubanId !== 0) {
        actions.push({
          id: 'douban',
          label: isBangumi ? 'Bangumi 详情' : '豆瓣详情',
          icon: <Link size={20} />,
          onClick: () => {
            const url = isBangumi
              ? getBangumiSubjectUrl(actualDoubanId.toString())
              : `https://movie.douban.com/subject/${actualDoubanId.toString()}`;
            window.open(url, '_blank', 'noopener,noreferrer');
          },
          color: 'default' as const,
        });
      }

      // 预告片操作：仅即将上映卡片显示
      if (origin !== 'live' && isUpcoming && actualTitle) {
        actions.push({
          id: 'trailer',
          label: '预告片',
          icon: <Youtube size={20} />,
          onClick: openTrailerPicker,
          color: 'default' as const,
        });
      }

      // 详情页面按钮（直播源不显示详情）
      if (origin !== 'live') {
        actions.push({
          id: 'detail',
          label: '详情',
          icon: <Info size={20} />,
          onClick: () => {
            setShowMobileActions(false);
            // 延迟打开 DetailPanel，确保 MobileActionSheet 完全清理完成
            setTimeout(() => {
              setShowDetailPanel(true);
            }, 250);
          },
          color: 'default' as const,
        });
      }

      // AI问片功能
      if (aiEnabled && actualTitle) {
        actions.push({
          id: 'ai-chat',
          label: 'AI问片',
          icon: <Sparkles size={20} />,
          onClick: () => {
            setShowMobileActions(false);
            // 延迟打开 AIChatPanel，确保 MobileActionSheet 完全清理完成
            setTimeout(() => {
              setShowAIChat(true);
            }, 250);
          },
          color: 'default' as const,
        });
      }

      if (actualTitle && origin !== 'live') {
        actions.push({ id: 'organize-video', label: '整理影片 / 稍后观看', icon: <ListPlus size={20} />,
          onClick: () => { setShowMobileActions(false); window.setTimeout(() => setShowOrganizeVideo(true), 220); }, color: 'default' as const });
      }

      // 添加追番订阅（仅管理员 + 判定为动漫）
      if (
        isAdminUser &&
        resolvedIsAnime &&
        origin !== 'live' &&
        actualTitle
      ) {
        actions.push({
          id: 'anime-subscribe',
          label: '添加追番订阅',
          icon: <ListPlus size={20} />,
          onClick: () => {
            setShowMobileActions(false);
            setTimeout(() => {
              setAnimeSubscribeLoaded(true);
              setShowAnimeSubscribe(true);
            }, 250);
          },
          color: 'primary' as const,
        });
      }

      return actions;
    }, [
      config,
      from,
      actualSource,
      actualId,
      favorited,
      searchFavorited,
      actualDoubanId,
      isBangumi,
      isAggregate,
      dynamicSourceNames,
      handleClick,
      handleToggleFavorite,
      handleDeleteRecord,
      handlePlayInNewTab,
      aiEnabled,
      actualTitle,
      actualSearchType,
      isUpcoming,
      origin,
      tmdb_id,
      openTrailerPicker,
      isAdminUser,
      resolvedIsAnime,
    ]);

    return (
      <>
        <div
          className={`ptv-video-card f1-poster-card group relative w-full rounded-lg bg-transparent ${
            isUpcoming ? 'cursor-default' : 'cursor-pointer'
          } ${showUpcomingInfo ? 'z-[500]' : ''}`}
          onClick={handleClick}
          {...longPressProps}
          role='group'
          data-orientation={orientation}
          data-has-rating={hasPosterRating || undefined}
          aria-label={actualTitle}
          style={
            {
              // 禁用所有默认的长按和选择效果
              WebkitUserSelect: 'none',
              userSelect: 'none',
              WebkitTouchCallout: 'none',
              WebkitTapHighlightColor: 'transparent',
              touchAction: 'manipulation',
              // 禁用右键菜单和长按菜单
              pointerEvents: 'auto',
            } as React.CSSProperties
          }
          onContextMenu={(e) => {
            // 阻止默认右键菜单
            e.preventDefault();
            e.stopPropagation();

            // 右键弹出操作菜单
            openMobileActions();

            // 异步检查收藏状态，不阻塞菜单显示
            if (
              from === 'search' &&
              !isAggregate &&
              actualSource &&
              actualId &&
              searchFavorited === null
            ) {
              checkSearchFavoriteStatus();
            }

            return false;
          }}
          onDragStart={(e) => {
            // 阻止拖拽
            e.preventDefault();
            return false;
          }}
        >
          <button
            type='button'
            className='ptv-card-open absolute inset-0 rounded-xl'
            aria-label={`${isUpcoming ? '查看' : '播放'} ${actualTitle}`}
            onClick={(event) => { event.stopPropagation(); handleClick(); }}
          />
          {/* 海报容器：不在外层 overflow-hidden，避免裁切来源数量浮层 */}
          <div
            className={`f1-poster-art relative rounded-xl ${
              origin === 'live'
                ? 'ring-1 ring-apex-line'
                : ''
            } ${
              orientation === 'horizontal' ? 'aspect-video' : 'aspect-[2/3]'
            }`}
            style={
              {
                WebkitUserSelect: 'none',
                userSelect: 'none',
                WebkitTouchCallout: 'none',
              } as React.CSSProperties
            }
            onContextMenu={(e) => {
              e.preventDefault();
              return false;
            }}
          >
            {/* 仅图片层做圆角裁剪 */}
            <div className='absolute inset-0 overflow-hidden rounded-xl'>
              {/* 骨架屏：保持垫底直至图片淡入完成，避免 onLoad 瞬间闪白 */}
              {!placeholderHidden &&
                !isDirectPlaySource &&
                !(
                  isNetdiskSource(actualSource) &&
                  !actualPoster &&
                  displayPoster === netdiskPosterPlaceholder
                ) && (
                  <ImagePlaceholder
                    className='absolute inset-0'
                    aspectRatio={
                      orientation === 'horizontal'
                        ? 'aspect-video'
                        : 'aspect-[2/3]'
                    }
                  />
                )}
              {isDirectPlaySource ? (
                <div className='absolute inset-0 flex items-center justify-center bg-apex-soft'>
                  <Link className='w-8 h-8 text-apex-accent' />
                </div>
              ) : isNetdiskSource(actualSource) &&
                !actualPoster &&
                displayPoster === netdiskPosterPlaceholder ? (
                <div className='absolute inset-0 flex flex-col items-center justify-center bg-apex-soft text-apex-muted'>
                  <Cloud className='w-10 h-10 opacity-80' />
                </div>
              ) : (
                <Image
                  src={displayPoster}
                  alt={actualTitle}
                  fill
                  className={`transition-[opacity,transform] duration-300 ease-out group-hover:scale-[1.03] ${
                    isLoading ? 'opacity-100' : 'opacity-0'
                  } ${
                    origin === 'live'
                      ? 'object-contain'
                      : orientation === 'horizontal'
                      ? 'object-cover object-center'
                      : 'object-cover'
                  }`}
                  referrerPolicy='no-referrer'
                  loading='lazy'
                  onLoad={() => {
                    setIsLoading(true);
                  }}
                  onTransitionEnd={(e) => {
                    if (e.propertyName === 'opacity' && isLoading) {
                      setPlaceholderHidden(true);
                    }
                  }}
                  onError={(e) => {
                    const img = e.currentTarget as HTMLImageElement;
                    const doubanFallbackPoster =
                      getDoubanImageFallbackUrl(actualPoster);
                    if (
                      doubanFallbackPoster &&
                      tryApplyDoubanImageFallback(img, actualPoster)
                    ) {
                      setDisplayPoster(doubanFallbackPoster);
                      return;
                    }

                    const bangumiFallbackPoster =
                      getBangumiImageFallbackUrl(actualPoster);
                    if (
                      bangumiFallbackPoster &&
                      tryApplyBangumiImageFallback(img, actualPoster)
                    ) {
                      setDisplayPoster(bangumiFallbackPoster);
                      return;
                    }

                    if (
                      clearBangumiImageFallbackCacheIfFailed(img, actualPoster)
                    ) {
                      setDisplayPoster(processedPoster);
                      return;
                    }

                    // 图片加载失败时的重试机制
                    if (!img.dataset.retried) {
                      img.dataset.retried = 'true';
                      setTimeout(() => {
                        setDisplayPoster(processedPoster);
                        img.src = processedPoster;
                      }, 2000);
                    }
                  }}
                  style={
                    {
                      // 禁用图片的默认长按效果
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                      pointerEvents: 'none', // 海报点击交给卡片外层处理，确保点击播放
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                  onDragStart={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                />
              )}

              {/* 悬浮遮罩 */}
              <div
                className='absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent transition-opacity duration-200 ease-[cubic-bezier(.16,1,.3,1)] opacity-0 group-hover:opacity-100'
                style={
                  {
                    WebkitUserSelect: 'none',
                    userSelect: 'none',
                    WebkitTouchCallout: 'none',
                  } as React.CSSProperties
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  return false;
                }}
              />
            </div>

            {/* 播放按钮或上映倒计时 */}
            {isUpcoming && daysUntilRelease !== null ? (
              <div
                className={`absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-200 ease-[var(--f1-ease-enter)] ${
                  showUpcomingInfo
                    ? 'opacity-100 scale-100'
                    : 'opacity-0 scale-90 pointer-events-none'
                }`}
                style={
                  {
                    WebkitUserSelect: 'none',
                    userSelect: 'none',
                    WebkitTouchCallout: 'none',
                  } as React.CSSProperties
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  return false;
                }}
              >
                <div
                  className='border border-white/15 bg-black/82 text-white px-4 py-2 rounded-lg text-xs md:text-sm font-medium shadow-md'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                >
                  {upcomingReleaseText}
                </div>
              </div>
            ) : (
              config.showPlayButton && (
                <div
                  className='pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 scale-90 transition-[opacity,transform] duration-200 ease-[var(--f1-ease-enter)] group-hover:opacity-100 group-hover:scale-100'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  <span className='f1-card-play-badge flex h-12 w-12 items-center justify-center rounded-full border border-white/25 bg-black/78 text-white shadow-md transition-transform duration-200 ease-out group-hover:scale-105'>
                    <PlayCircleIcon
                      size={28}
                      strokeWidth={1.6}
                      className='text-white'
                      style={
                        {
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                          WebkitTouchCallout: 'none',
                        } as React.CSSProperties
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        return false;
                      }}
                    />
                  </span>
                </div>
              )
            )}

            {/* 操作按钮 - 继续观看不显示桌面端悬停按钮 */}
            {(config.showHeart || config.showCheckCircle) &&
              from !== 'playrecord' && (
                <div
                  data-button='true'
                  className='absolute bottom-3 right-3 flex gap-3 opacity-0 translate-y-2 transition-[opacity,transform] duration-200 ease-[cubic-bezier(.16,1,.3,1)] sm:group-hover:opacity-100 sm:group-hover:translate-y-0'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  {config.showCheckCircle && (
                    <button
                      type='button'
                      onClick={handleDeleteRecord}
                      aria-label='删除记录'
                      className='inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/80 text-white transition-[color,background-color,transform] duration-150 hover:bg-black/92 hover:text-apex-error hover:scale-105'
                      onContextMenu={(e) => {
                        e.preventDefault();
                        return false;
                      }}
                    >
                      <Trash2 size={15} aria-hidden='true' />
                    </button>
                  )}
                  {config.showHeart && from !== 'search' && (
                    <button
                      type='button'
                      onClick={handleToggleFavorite}
                      aria-label={favorited ? '取消收藏' : '加入收藏'}
                      aria-pressed={favorited}
                      className='inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/80 text-white transition-[color,background-color,transform] duration-150 hover:bg-black/92 hover:scale-105'
                      onContextMenu={(e) => {
                        e.preventDefault();
                        return false;
                      }}
                    >
                      <Heart
                        size={15}
                        aria-hidden='true'
                        className={
                          favorited
                            ? 'fill-apex-error stroke-apex-error'
                            : 'fill-transparent stroke-white'
                        }
                      />
                    </button>
                  )}
                </div>
              )}

            {/* 季度徽章 */}
            {seasonNumber && (
              <div
                className='absolute top-2 left-2 rounded-md border border-apex-accent/45 bg-black/82 px-2 py-0.5 text-[11px] font-semibold text-white shadow-sm transition-opacity duration-200 group-hover:opacity-95'
                style={
                  {
                    WebkitUserSelect: 'none',
                    userSelect: 'none',
                    WebkitTouchCallout: 'none',
                  } as React.CSSProperties
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  return false;
                }}
                title={seasonName || `第${seasonNumber}季`}
              >
                S{seasonNumber}
              </div>
            )}

            {/* 评分徽章 */}
            {hasPosterRating &&
              (rateBadgeStyle === 'flag' ? (
                <div
                  className={`ptv-poster-score mtv-rate mtv-rate-flag ${rateTier}`}
                  style={
                    {
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  <span className='mtv-rate-stars'>
                    {[0, 1, 2].map((i) => (
                      <svg key={i} viewBox='0 0 24 24'>
                        <path d='M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z' />
                      </svg>
                    ))}
                  </span>
                  {rate}
                </div>
              ) : rateBadgeStyle === 'medal' ? (
                <div
                  className={`ptv-poster-score mtv-rate mtv-rate-medal ${rateTier}`}
                  style={
                    {
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  <span className='mtv-rate-ribbons'>
                    <i className='l' />
                    <i className='r' />
                  </span>
                  <span className='mtv-rate-disc'>
                    <span className='mtv-rate-stars'>
                      <span className='srow'>
                        <svg viewBox='0 0 24 24'>
                          <path d='M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z' />
                        </svg>
                      </span>
                      <span className='srow'>
                        {[0, 1].map((i) => (
                          <svg key={i} viewBox='0 0 24 24'>
                            <path d='M12 2l2.9 6.3 6.9.7-5.1 4.6 1.4 6.8L12 17.8 5.9 20.4l1.4-6.8L2.2 9l6.9-.7z' />
                          </svg>
                        ))}
                      </span>
                    </span>
                    {rate}
                  </span>
                </div>
              ) : (
                <div
                  className='ptv-poster-score absolute top-2 right-2 flex h-7 min-w-[28px] items-center justify-center rounded-full border border-white/15 bg-black/84 px-1.5 text-[11px] font-bold text-[var(--ptv-media-rating)] shadow-sm transition-transform duration-200 group-hover:scale-105'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  {rate}
                </div>
              ))}

            {/* 竖向模式：顶部直链地址显示 */}
            {orientation === 'vertical' &&
              isDirectPlaySource &&
              directLinkUrl && (
                <div
                  className='ptv-poster-direct-link absolute top-1 left-1 right-1 sm:top-2 sm:left-2 sm:right-2 pt-1 px-1 sm:pt-2 sm:px-2'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  <div
                    className='text-[11px] leading-snug text-amber-300 line-clamp-2 break-all'
                    style={
                      {
                        WebkitUserSelect: 'none',
                        userSelect: 'none',
                        WebkitTouchCallout: 'none',
                      } as React.CSSProperties
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      return false;
                    }}
                    title={directLinkUrl}
                  >
                    {directLinkUrl}
                  </div>
                </div>
              )}

            {actualEpisodes &&
              actualEpisodes > 1 &&
              orientation === 'vertical' && (
                <div
                  className='ptv-poster-episodes absolute top-1 right-1 sm:top-2 sm:right-2 flex flex-col gap-0.5 sm:gap-1.5'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  {/* 集数显示 */}
                  <div
                    className='flex items-center justify-center rounded-full border border-white/15 bg-black/82 px-2.5 py-0.5 text-[11px] font-medium text-white shadow-sm transition-[opacity,transform] duration-200'
                    style={
                      {
                        WebkitUserSelect: 'none',
                        userSelect: 'none',
                        WebkitTouchCallout: 'none',
                      } as React.CSSProperties
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      return false;
                    }}
                  >
                    {currentEpisode !== undefined && currentEpisode !== null
                      ? `${currentEpisode}/${actualEpisodes}`
                      : `共${actualEpisodes}集`}
                  </div>

                  {/* 年份显示 */}
                  {displayYear && (
                    <div
                      className='flex items-center justify-center rounded-full border border-white/15 bg-black/82 px-2.5 py-0.5 text-[11px] font-medium text-white shadow-sm transition-[opacity,transform] duration-200'
                      style={
                        {
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                          WebkitTouchCallout: 'none',
                        } as React.CSSProperties
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        return false;
                      }}
                    >
                      {displayYear}年
                    </div>
                  )}
                </div>
              )}

            {/* 竖向模式：来源名称显示在海报右下角 */}
            {orientation === 'vertical' &&
              config.showSourceName &&
              source_name &&
              !cmsData && (
                <div
                  className='absolute bottom-1 right-1 sm:bottom-2 sm:right-2'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  <span
                    className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] leading-tight font-medium text-white/95 bg-black/82 ${
                      actualSource === 'xiaoya'
                        ? 'border-apex-info/70'
                        : isNetdiskSource(actualSource)
                        ? 'border-apex-accent/80'
                        : actualSource === 'openlist' ||
                          actualSource === 'emby' ||
                          actualSource?.startsWith('emby_')
                        ? 'border-amber-400/75'
                        : origin === 'live'
                        ? 'border-apex-error/80'
                        : 'border-white/30'
                    }`}
                    style={
                      {
                        WebkitUserSelect: 'none',
                        userSelect: 'none',
                        WebkitTouchCallout: 'none',
                      } as React.CSSProperties
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      return false;
                    }}
                  >
                    {origin === 'live' && (
                      <Radio
                        size={8}
                        className='inline-block text-white/90 mr-0.5'
                      />
                    )}
                    {source_name}
                  </span>
                </div>
              )}

            {/* 豆瓣链接 */}
            {config.showDoubanLink &&
              actualDoubanId &&
              actualDoubanId !== 0 && (
                <a
                  href={
                    isBangumi
                      ? getBangumiSubjectUrl(actualDoubanId.toString())
                      : `https://movie.douban.com/subject/${actualDoubanId.toString()}`
                  }
                  target='_blank'
                  rel='noopener noreferrer'
                  onClick={(e) => e.stopPropagation()}
                  className='absolute top-2 left-2 opacity-0 -translate-x-2 transition-[opacity,transform] duration-200 ease-[cubic-bezier(.16,1,.3,1)] sm:group-hover:opacity-100 sm:group-hover:translate-x-0'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  <div
                    className='flex h-7 w-7 items-center justify-center rounded-full bg-apex-action text-apex-action-ink text-xs font-bold shadow-md transition-[background-color,transform] duration-200 hover:bg-apex-action-hover hover:scale-105'
                    style={
                      {
                        WebkitUserSelect: 'none',
                        userSelect: 'none',
                        WebkitTouchCallout: 'none',
                      } as React.CSSProperties
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      return false;
                    }}
                  >
                    <Link
                      size={16}
                      style={
                        {
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                          WebkitTouchCallout: 'none',
                          pointerEvents: 'none',
                        } as React.CSSProperties
                      }
                    />
                  </div>
                </a>
              )}

            {/* 聚合播放源指示器 */}
            {isAggregate &&
              dynamicSourceNames &&
              dynamicSourceNames.length > 0 &&
              (() => {
                const uniqueSources = Array.from(new Set(dynamicSourceNames));
                const sourceCount = uniqueSources.length;

                return (
                  <div
                    data-button='true'
                    className={`absolute bottom-1 right-1 z-[55] sm:bottom-2 sm:right-2 transition-[opacity,transform] duration-200 ease-[cubic-bezier(.16,1,.3,1)] ${
                      from === 'search'
                        ? 'opacity-100'
                        : 'opacity-0 sm:group-hover:opacity-100'
                    }`}
                    style={
                      {
                        WebkitUserSelect: 'none',
                        userSelect: 'none',
                        WebkitTouchCallout: 'none',
                      } as React.CSSProperties
                    }
                    // 阻止冒泡到卡片：避免长按/右键同时弹出操作菜单
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onTouchStart={(e) => {
                      e.stopPropagation();
                    }}
                    onTouchMove={(e) => {
                      e.stopPropagation();
                    }}
                    onTouchEnd={(e) => {
                      e.stopPropagation();
                    }}
                    onMouseDown={(e) => {
                      // 右键/中键按下时也不要触发卡片手势
                      if (e.button !== 0) {
                        e.stopPropagation();
                      }
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                    }}
                  >
                    <div
                      className='relative group/sources'
                      style={
                        {
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                          WebkitTouchCallout: 'none',
                        } as React.CSSProperties
                      }
                    >
                      <div
                        className='flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-full border border-white/20 bg-black/85 text-white text-[11px] font-bold shadow-sm transition-[transform,background-color] duration-200 hover:bg-black/95 hover:scale-105 cursor-pointer'
                        style={
                          {
                            WebkitUserSelect: 'none',
                            userSelect: 'none',
                            WebkitTouchCallout: 'none',
                          } as React.CSSProperties
                        }
                      >
                        {sourceCount}
                      </div>

                      {/* 播放源详情悬浮框 */}
                      {(() => {
                        // 优先显示的播放源（常见的主流平台）
                        const prioritySources = [
                          '爱奇艺',
                          '腾讯视频',
                          '优酷',
                          '芒果TV',
                          '哔哩哔哩',
                          'Netflix',
                          'Disney+',
                        ];

                        // 按优先级排序播放源
                        const sortedSources = uniqueSources.sort((a, b) => {
                          const aIndex = prioritySources.indexOf(a);
                          const bIndex = prioritySources.indexOf(b);
                          if (aIndex !== -1 && bIndex !== -1)
                            return aIndex - bIndex;
                          if (aIndex !== -1) return -1;
                          if (bIndex !== -1) return 1;
                          return a.localeCompare(b);
                        });

                        const maxDisplayCount = 6; // 最多显示6个
                        const displaySources = sortedSources.slice(
                          0,
                          maxDisplayCount
                        );
                        const hasMore = sortedSources.length > maxDisplayCount;
                        const remainingCount =
                          sortedSources.length - maxDisplayCount;

                        return (
                          <div
                            className='absolute bottom-full right-0 z-[60] mb-2 -translate-x-0 opacity-0 invisible pointer-events-none transition-[opacity,visibility] duration-200 ease-out delay-100 group-hover/sources:opacity-100 group-hover/sources:visible sm:right-0 sm:translate-x-0'
                            style={
                              {
                                WebkitUserSelect: 'none',
                                userSelect: 'none',
                                WebkitTouchCallout: 'none',
                              } as React.CSSProperties
                            }
                            onContextMenu={(e) => {
                              e.preventDefault();
                              return false;
                            }}
                          >
                            <div
                              className='relative rounded-lg border border-white/10 bg-gray-900/95 p-1.5 text-xs text-white shadow-lg sm:p-2 sm:text-xs min-w-[100px] max-w-[140px] sm:min-w-[120px] sm:max-w-[200px]'
                              style={
                                {
                                  WebkitUserSelect: 'none',
                                  userSelect: 'none',
                                  WebkitTouchCallout: 'none',
                                } as React.CSSProperties
                              }
                              onContextMenu={(e) => {
                                e.preventDefault();
                                return false;
                              }}
                            >
                              {/* 单列布局 */}
                              <div className='space-y-0.5 sm:space-y-1'>
                                {displaySources.map((sourceName, index) => (
                                  <div
                                    key={index}
                                    className='flex items-center gap-1 sm:gap-1.5'
                                  >
                                    <div className='h-1 w-1 flex-shrink-0 rounded-full bg-apex-accent sm:h-1.5 sm:w-1.5'></div>
                                    <span
                                      className='truncate text-[11px] leading-tight sm:text-xs'
                                      title={sourceName}
                                    >
                                      {sourceName}
                                    </span>
                                  </div>
                                ))}
                              </div>

                              {/* 显示更多提示 */}
                              {hasMore && (
                                <div className='mt-1 border-t border-gray-700/50 pt-1 sm:mt-2 sm:pt-1.5'>
                                  <div className='flex items-center justify-center text-gray-400'>
                                    <span className='text-[10px] font-medium sm:text-xs'>
                                      +{remainingCount} 播放源
                                    </span>
                                  </div>
                                </div>
                              )}

                              {/* 小箭头：放在内容盒外侧，避免被裁切 */}
                              <div className='absolute top-full right-2 h-0 w-0 border-l-[4px] border-r-[4px] border-t-[4px] border-transparent border-t-gray-800/95 sm:right-3 sm:border-l-[6px] sm:border-r-[6px] sm:border-t-[6px]'></div>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })()}

            {/* 横向模式：标题和进度条在海报上 */}
            {orientation === 'horizontal' && (
              <>
                {/* 顶部轻遮罩 - 保持画幅通透同时确保标题可读 */}
                <div
                  className='ptv-poster-heading absolute top-0 left-0 right-0 rounded-t-xl bg-gradient-to-b from-black/70 via-black/25 to-transparent pt-2.5 pb-6 px-2.5'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  {/* 标题 */}
                  <div
                    className='mb-1'
                    style={
                      {
                        WebkitUserSelect: 'none',
                        userSelect: 'none',
                        WebkitTouchCallout: 'none',
                      } as React.CSSProperties
                    }
                  >
                    <span
                      className='block text-sm font-bold truncate text-white'
                      style={
                        {
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                          WebkitTouchCallout: 'none',
                        } as React.CSSProperties
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        return false;
                      }}
                      title={actualTitle}
                    >
                      {actualTitle}
                    </span>
                  </div>

                  {/* 集数信息 - 只有超过1集时才显示 */}
                  {currentEpisode && actualEpisodes && actualEpisodes > 1 && (
                    <div
                      className='text-xs text-white/90'
                      style={
                        {
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                          WebkitTouchCallout: 'none',
                        } as React.CSSProperties
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        return false;
                      }}
                    >
                      第{currentEpisode}集 · 共{actualEpisodes}集
                    </div>
                  )}

                  {/* 直链地址 */}
                  {isDirectPlaySource && directLinkUrl && (
                    <div
                      className='text-[10px] text-white/75 truncate'
                      style={
                        {
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                          WebkitTouchCallout: 'none',
                        } as React.CSSProperties
                      }
                      onContextMenu={(e) => {
                        e.preventDefault();
                        return false;
                      }}
                      title={directLinkUrl}
                    >
                      {directLinkUrl}
                    </div>
                  )}
                </div>

                {/* 底部进度条渐变遮罩 */}
                <div
                  className='absolute bottom-0 left-0 right-0 rounded-b-xl bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-7 pb-2.5 px-2.5'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  {/* 进度条 */}
                  {config.showProgress &&
                    progress !== undefined &&
                    origin !== 'live' && (
                      <div
                        style={
                          {
                            WebkitUserSelect: 'none',
                            userSelect: 'none',
                            WebkitTouchCallout: 'none',
                          } as React.CSSProperties
                        }
                      >
                        {/* 来源和时长显示 - 在进度条上方 */}
                        <div className='flex items-center justify-between mb-1'>
                          {/* 时长显示 - 左侧 */}
                          {from === 'playrecord' &&
                            playTime !== undefined &&
                            totalTime !== undefined && (
                              <div
                                className='text-[11px] font-medium tabular-nums text-white/85'
                                style={
                                  {
                                    WebkitUserSelect: 'none',
                                    userSelect: 'none',
                                    WebkitTouchCallout: 'none',
                                  } as React.CSSProperties
                                }
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  return false;
                                }}
                              >
                                {(() => {
                                  const formatTime = (seconds: number) => {
                                    const mins = Math.floor(seconds / 60);
                                    const secs = Math.floor(seconds % 60);
                                    // 0分钟时不显示分钟
                                    if (mins === 0) {
                                      return `${secs}秒`;
                                    }
                                    return `${mins}分${secs}秒`;
                                  };
                                  return formatTime(playTime);
                                })()}
                              </div>
                            )}

                          {/* 来源 - 右侧 */}
                          {config.showSourceName && source_name && !cmsData && (
                            <span
                              className={`inline-block rounded-md border px-1.5 py-0.5 text-[11px] leading-tight text-white/95 bg-black/80 ${
                                actualSource === 'xiaoya'
                                  ? 'border-apex-info/70'
                                  : isNetdiskSource(actualSource)
                                  ? 'border-apex-accent/80'
                                  : actualSource === 'openlist' ||
                                    actualSource === 'emby' ||
                                    actualSource?.startsWith('emby_')
                                  ? 'border-amber-400/75'
                                  : 'border-white/30'
                              }`}
                              style={
                                {
                                  WebkitUserSelect: 'none',
                                  userSelect: 'none',
                                  WebkitTouchCallout: 'none',
                                } as React.CSSProperties
                              }
                              onContextMenu={(e) => {
                                e.preventDefault();
                                return false;
                              }}
                            >
                              {source_name}
                            </span>
                          )}
                        </div>
                        <div
                          className='h-1 w-full bg-white/20 rounded-full overflow-hidden'
                          style={
                            {
                              WebkitUserSelect: 'none',
                              userSelect: 'none',
                              WebkitTouchCallout: 'none',
                            } as React.CSSProperties
                          }
                          onContextMenu={(e) => {
                            e.preventDefault();
                            return false;
                          }}
                        >
                          <div
                            className='h-full rounded-full bg-apex-action transition-[width] duration-300 ease-[cubic-bezier(.16,1,.3,1)]'
                            style={
                              {
                                width: `${progress}%`,
                                WebkitUserSelect: 'none',
                                userSelect: 'none',
                                WebkitTouchCallout: 'none',
                              } as React.CSSProperties
                            }
                            onContextMenu={(e) => {
                              e.preventDefault();
                              return false;
                            }}
                          />
                        </div>
                      </div>
                    )}

                  {/* 直播时只显示来源 */}
                  {origin === 'live' &&
                    config.showSourceName &&
                    source_name &&
                    !cmsData && (
                      <div className='flex items-center justify-end'>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] leading-tight text-white/95 bg-black/80 ${
                            origin === 'live'
                              ? 'border-apex-error/80'
                              : actualSource === 'openlist' ||
                                actualSource === 'emby' ||
                                actualSource?.startsWith('emby_')
                              ? 'border-amber-400/75'
                              : 'border-white/30'
                          }`}
                          style={
                            {
                              WebkitUserSelect: 'none',
                              userSelect: 'none',
                              WebkitTouchCallout: 'none',
                            } as React.CSSProperties
                          }
                          onContextMenu={(e) => {
                            e.preventDefault();
                            return false;
                          }}
                        >
                          <Radio
                            size={8}
                            className='inline-block text-white/90 mr-0.5'
                          />
                          {source_name}
                        </span>
                      </div>
                    )}
                </div>
              </>
            )}
            {posterCaption && (
              <div className='pointer-events-none absolute inset-x-0 bottom-0 bg-apex-media-panel/90 px-2 py-1.5 text-center text-xs font-medium text-library-chip'>
                {posterCaption}
              </div>
            )}
          </div>

          {/* 竖向模式：进度条和标题在海报下方 */}
          {orientation === 'vertical' && (
            <>
              {/* 进度条 */}
              {config.showProgress && progress !== undefined && (
                <div
                  className='mt-1.5 h-1 w-full bg-apex-soft rounded-full overflow-hidden'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    return false;
                  }}
                >
                  <div
                    className='h-full rounded-full bg-apex-action transition-[width] duration-300 ease-[cubic-bezier(.16,1,.3,1)]'
                    style={
                      {
                        width: `${progress}%`,
                        WebkitUserSelect: 'none',
                        userSelect: 'none',
                        WebkitTouchCallout: 'none',
                      } as React.CSSProperties
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      return false;
                    }}
                  />
                </div>
              )}

              {/* 标题 */}
              <div
                className='ptv-video-card-title mt-2 text-center'
                style={
                  {
                    WebkitUserSelect: 'none',
                    userSelect: 'none',
                    WebkitTouchCallout: 'none',
                  } as React.CSSProperties
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  return false;
                }}
              >
                <div
                  className='relative'
                  style={
                    {
                      WebkitUserSelect: 'none',
                      userSelect: 'none',
                      WebkitTouchCallout: 'none',
                    } as React.CSSProperties
                  }
                >
                  <span
                    className='block text-sm font-semibold line-clamp-2 text-apex-text transition-colors duration-200 group-hover:text-apex-accent peer'
                    style={
                      {
                        WebkitUserSelect: 'none',
                        userSelect: 'none',
                        WebkitTouchCallout: 'none',
                      } as React.CSSProperties
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      return false;
                    }}
                  >
                    {actualTitle}
                  </span>
                  {/* 自定义 tooltip */}
                  <div
                    className='absolute bottom-full left-1/2 z-[70] mb-2 w-max max-w-[min(20rem,calc(100vw-2rem))] -translate-x-1/2 rounded-md bg-gray-800 px-3 py-1 text-center text-xs text-white shadow-lg opacity-0 invisible peer-hover:opacity-100 peer-hover:visible transition-[opacity,visibility] duration-200 ease-out delay-100 whitespace-normal break-words pointer-events-none'
                    style={
                      {
                        WebkitUserSelect: 'none',
                        userSelect: 'none',
                        WebkitTouchCallout: 'none',
                      } as React.CSSProperties
                    }
                    onContextMenu={(e) => {
                      e.preventDefault();
                      return false;
                    }}
                  >
                    {actualTitle}
                    <div
                      className='absolute top-full left-1/2 transform -translate-x-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-800'
                      style={
                        {
                          WebkitUserSelect: 'none',
                          userSelect: 'none',
                          WebkitTouchCallout: 'none',
                        } as React.CSSProperties
                      }
                    ></div>
                  </div>
                </div>
                {actualYear && actualYear !== 'unknown' && (
                  <div className='ptv-video-card-meta'>
                    <span>{actualYear}</span>
                  </div>
                )}
              </div>
            </>
          )}
          <button
            type='button'
            className='ptv-video-card-menu'
            aria-label={`${actualTitle}的更多操作`}
            aria-haspopup='dialog'
            aria-expanded={showMobileActions}
            onPointerDown={(event) => event.stopPropagation()}
            onTouchStart={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              openMobileActions();
              checkSearchFavoriteStatus();
            }}
          >
            <MoreHorizontal size={18} strokeWidth={2} aria-hidden='true' />
          </button>
        </div>

        {showOrganizeVideo && <OrganizeVideoDialog video={{
          source: actualSource || 'discovery', id: actualId || from + ':' + (actualDoubanId || tmdb_id || actualTitle + actualYear),
          title: actualTitle, cover: actualPoster, year: actualYear || '', source_name: source_name || '',
          total_episodes: actualEpisodes || 1, search_title: query, origin, is_anime: resolvedIsAnime, is_duanju: isDuanju,
        }} onClose={() => setShowOrganizeVideo(false)} />}
        {/* 操作菜单 - 首次打开后再按需挂载，避免每张卡片常驻隐藏弹窗子树 */}
        {mobileActionsLoaded && (
          <MobileActionSheet
            isOpen={showMobileActions}
            onClose={() => setShowMobileActions(false)}
            title={actualTitle}
            poster={displayPoster}
            actions={mobileActions}
            sources={
              isAggregate && dynamicSourceNames
                ? Array.from(new Set(dynamicSourceNames))
                : undefined
            }
            isAggregate={isAggregate}
            sourceName={cmsData ? undefined : source_name}
            directLinkUrl={directLinkUrl || undefined}
            currentEpisode={currentEpisode}
            totalEpisodes={actualEpisodes}
            origin={origin}
            description={upcomingReleaseText}
            onPosterClick={() => {
              setShowImageViewer(true);
            }}
          />
        )}

        {trailerPickerLoaded && (
          <TrailerPickerDialog
            isOpen={showTrailerPicker}
            title={actualTitle}
            loading={trailerLoading}
            error={trailerError}
            videos={trailerVideos}
            onClose={() => setShowTrailerPicker(false)}
            onRetry={openTrailerPicker}
            onSelect={(video) => {
              window.open(
                `https://www.youtube.com/watch?v=${video.key}`,
                '_blank',
                'noopener,noreferrer'
              );
              setShowTrailerPicker(false);
            }}
          />
        )}

        {/* AI问片面板 - 只在打开或正在流式响应时渲染 */}
        {aiEnabled && (showAIChat || isAIStreaming) && (
          <AIChatPanel
            isOpen={showAIChat}
            onClose={() => setShowAIChat(false)}
            onStreamingChange={setIsAIStreaming}
            context={{
              title: actualTitle,
              year: actualYear,
              douban_id: actualDoubanId,
              tmdb_id,
              type: actualSearchType as 'movie' | 'tv',
              currentEpisode,
            }}
            welcomeMessage={formatAIWelcomeMessage(
              aiDefaultMessageWithVideo,
              actualTitle,
              `想了解《${actualTitle}》的更多信息吗？我可以帮你查询剧情、演员、评价等。`
            )}
          />
        )}

        {/* 详情面板 */}
        {showDetailPanel && (
          <DetailPanel
            isOpen={showDetailPanel}
            onClose={() => setShowDetailPanel(false)}
            title={actualTitle}
            poster={displayPoster}
            doubanId={actualDoubanId}
            bangumiId={isBangumi ? actualDoubanId : undefined}
            isBangumi={isBangumi}
            tmdbId={tmdb_id}
            type={actualSearchType as 'movie' | 'tv'}
            year={actualYear}
            seasonNumber={seasonNumber}
            currentEpisode={currentEpisode}
            cmsData={cmsData}
            sourceId={id}
            source={source}
          />
        )}

        {/* 添加追番订阅（管理员）- 按需挂载 */}
        {animeSubscribeLoaded && (
          <AnimeSubscribeModal
            isOpen={showAnimeSubscribe}
            onClose={() => setShowAnimeSubscribe(false)}
            initialTitle={actualTitle}
            initialLastEpisode={
              from === 'playrecord' && currentEpisode ? currentEpisode : 0
            }
            onSuccess={() => {
              setAnimeSubscribeToast('已添加追番订阅');
              window.setTimeout(() => setAnimeSubscribeToast(''), 2500);
            }}
          />
        )}
        {animeSubscribeToast ? (
          <div className='ptv-fade-in fixed bottom-24 left-1/2 z-[500] -translate-x-1/2 rounded-full bg-apex-action px-4 py-2 text-sm font-semibold text-apex-action-ink shadow-lg'>
            {animeSubscribeToast}
          </div>
        ) : null}

        {/* 图片查看器 */}
        {showImageViewer && (
          <ImageViewer
            isOpen={showImageViewer}
            onClose={() => setShowImageViewer(false)}
            imageUrl={actualPoster}
            alt={actualTitle}
          />
        )}
      </>
    );
  }
);

export default memo(VideoCard);
