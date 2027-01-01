/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console */

'use client';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';

import { DEFAULT_HOME_MODULES, readLocalSetting } from '@/lib/local-settings';
import { Calendar, ChevronDown, ChevronRight, Play, Sparkles, Star, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Fragment, Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { usePresence } from '@/hooks/usePresence';
import {
  BangumiCalendarData,
  GetBangumiCalendarData,
} from '@/lib/bangumi.client';
import { getDoubanCategories } from '@/lib/douban.client';
import { getTMDBImageUrl, TMDBItem } from '@/lib/tmdb.client';
import { DoubanItem } from '@/lib/types';
import { base58Encode, processImageUrl } from '@/lib/utils';

import AIChatPanel from '@/components/AIChatPanel';
import BannerCarousel from '@/components/BannerCarousel';
import ContinueWatching from '@/components/ContinueWatching';
import FireworksCanvas from '@/components/FireworksCanvas';
import { HomeSectionHeader } from '@/components/HomeSectionHeader';
import HttpWarningDialog from '@/components/HttpWarningDialog';
import { GlassTabs } from '@/components/liquid-glass';
import PageLayout from '@/components/PageLayout';
import ProxyImage from '@/components/ProxyImage';
import ScrollableRow from '@/components/ScrollableRow';
import { useSite } from '@/components/SiteProvider';
import Toast, { ToastProps } from '@/components/Toast';
import { ApexButton } from '@/components/ui/ApexButton';
import VideoCard from '@/components/VideoCard';

// 首页行内容淡入的错峰延迟（仅用于首次挂载；backwards 填充避免动画结束后残留层叠上下文）
const staggerIn = (index: number): React.CSSProperties => ({
  animationDelay: `${Math.min(index, 8) * 30}ms`,
  animationFillMode: 'backwards',
});

const BANGUMI_WEEKDAYS = [
  { en: 'Mon', label: '周一' },
  { en: 'Tue', label: '周二' },
  { en: 'Wed', label: '周三' },
  { en: 'Thu', label: '周四' },
  { en: 'Fri', label: '周五' },
  { en: 'Sat', label: '周六' },
  { en: 'Sun', label: '周日' },
] as const;

function formatUpcomingSchedule(releaseDate?: string): {
  dateLabel: string;
  countdown: string;
  soon: boolean;
} {
  if (!releaseDate) {
    return { dateLabel: '档期待定', countdown: '敬请期待', soon: false };
  }
  const parts = releaseDate.split('-').map((n) => parseInt(n, 10));
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) {
    return { dateLabel: releaseDate, countdown: '即将公映', soon: false };
  }
  const [y, m, d] = parts;
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(y, m - 1, d).getTime();
  const diffDays = Math.round((targetStart - todayStart) / 86400000);
  const sameYear = y === now.getFullYear();
  const dateLabel = sameYear ? `${m}月${d}日` : `${y}.${String(m).padStart(2, '0')}.${String(d).padStart(2, '0')}`;

  if (diffDays === 0) return { dateLabel, countdown: '今日上映', soon: true };
  if (diffDays > 0 && diffDays <= 30) return { dateLabel, countdown: `${diffDays} 天后`, soon: true };
  if (diffDays > 30 && diffDays <= 180) {
    return { dateLabel, countdown: `约 ${Math.max(1, Math.round(diffDays / 30))} 个月后`, soon: false };
  }
  if (diffDays > 180) return { dateLabel, countdown: `${y} 档期`, soon: false };
  return { dateLabel, countdown: '近期已映', soon: false };
}

const getTodayWeekdayEn = (): string => {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return days[new Date().getDay()] || 'Mon';
};

// 首页模块配置接口
interface HomeModule {
  id: string;
  name: string;
  enabled: boolean;
  order: number;
}

type HomeRankingTab = 'movie' | 'tv' | 'show' | 'duanju';
interface HomeRankingGroup {
  id: HomeRankingTab;
  label: string;
  moduleId: string;
  href: string;
  type: 'movie' | 'tv';
  items: (DoubanItem & {
    source?: string;
    source_name?: string;
    desc?: string;
    episodes?: string[];
    episodes_titles?: string[];
    douban_id?: number;
  })[];
}

function HomeClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [hotMovies, setHotMovies] = useState<DoubanItem[]>([]);
  const [hotTvShows, setHotTvShows] = useState<DoubanItem[]>([]);
  const [hotVarietyShows, setHotVarietyShows] = useState<DoubanItem[]>([]);
  const [hotDuanju, setHotDuanju] = useState<any[]>([]);
  const [upcomingContent, setUpcomingContent] = useState<TMDBItem[]>([]);
  const [duanjuStatus, setDuanjuStatus] = useState('正在加载短剧内容…');
  const [upcomingStatus, setUpcomingStatus] = useState('正在加载即将上映内容…');
  const [bangumiCalendarData, setBangumiCalendarData] = useState<
    BangumiCalendarData[]
  >([]);
  const [loading, setLoading] = useState(true);
  const { announcement, announcementDisplayMode, branding } = useSite();
  // 首页模块配置状态
  const [homeModules, setHomeModules] = useState<HomeModule[]>(DEFAULT_HOME_MODULES);
  const [top10Tab, setTop10Tab] = useState<HomeRankingTab>('movie');
  const [selectedBangumiDay, setSelectedBangumiDay] = useState<string>(() => getTodayWeekdayEn());
  const [todayWeekdayEn] = useState<string>(() => getTodayWeekdayEn());
  const [homeBannerEnabled, setHomeBannerEnabled] = useState(true);
  const [bannerAvailable, setBannerAvailable] = useState(true);
  const [homeContinueWatchingEnabled, setHomeContinueWatchingEnabled] =
    useState(true);

  const [showAnnouncement, setShowAnnouncement] = useState(false);
  const [showHttpWarning, setShowHttpWarning] = useState(true);
  const [showAIChat, setShowAIChat] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiDefaultMessageNoVideo, setAiDefaultMessageNoVideo] = useState(
    '想看什么类型的电影或剧集？也可以告诉我一段剧情，我来帮你找片。'
  );
  const [netdiskTempPlayEnabled, setNetdiskTempPlayEnabled] = useState(false);
  const [showDirectPlayDialog, setShowDirectPlayDialog] = useState(false);
  const [directPlayUrl, setDirectPlayUrl] = useState('');
  const [directPlaySubmitting, setDirectPlaySubmitting] = useState(false);
  const [toast, setToast] = useState<ToastProps | null>(null);
  const announcementPresence = usePresence(showAnnouncement, 150);
  const directPlayPresence = usePresence(showDirectPlayDialog, 150);

  const detectNetdiskLink = (
    url: string
  ): {
    provider: 'quark' | 'mobile' | 'baidu' | 'tianyi' | '123' | 'uc' | '115';
    shareUrl: string;
    passcode?: string;
  } | null => {
    const trimmed = url.trim();

    const pickPasscode = (...values: Array<string | undefined>) =>
      values.map((item) => item?.trim()).find(Boolean);

    const inlinePasscode = (text: string) =>
      pickPasscode(
        text.match(
          /(?:提取码|访问码|密码)\s*[:：=]?\s*([a-zA-Z0-9]{4,8})/i
        )?.[1],
        text.match(/[?&](?:pwd|passcode|accessCode)=([^&\s]+)/i)?.[1]
      );

    if (
      /https:\/\/(?:www\.)?123(?:684|865|912|pan)\.(?:com|cn)\/s\//i.test(
        trimmed
      )
    ) {
      return {
        provider: '123',
        shareUrl: trimmed,
        passcode: pickPasscode(
          trimmed.match(/[?&]pwd=([^&]+)/i)?.[1],
          inlinePasscode(trimmed)
        ),
      };
    }

    if (
      /https:\/\/cloud\.189\.cn\/(web\/share\?code=|t\/)/i.test(trimmed) ||
      /https:\/\/h5\.cloud\.189\.cn\/share\.html#\/t\//i.test(trimmed)
    ) {
      return {
        provider: 'tianyi',
        shareUrl: trimmed,
        passcode: pickPasscode(
          trimmed.match(/[?&]pwd=([^&]+)/i)?.[1],
          inlinePasscode(trimmed)
        ),
      };
    }

    if (/pan\.baidu\.com\/(s\/|wap\/init\?surl=)/i.test(trimmed)) {
      return {
        provider: 'baidu',
        shareUrl: trimmed,
        passcode: pickPasscode(
          trimmed.match(/[?&](?:pwd|accessCode)=([^&]+)/i)?.[1],
          inlinePasscode(trimmed)
        ),
      };
    }

    if (/https:\/\/pan\.quark\.cn\/s\//i.test(trimmed)) {
      return {
        provider: 'quark',
        shareUrl: trimmed,
        passcode: pickPasscode(
          trimmed.match(/[?&](?:pwd|passcode)=([^&]+)/i)?.[1],
          inlinePasscode(trimmed)
        ),
      };
    }

    if (/https:\/\/drive\.uc\.cn\/s\//i.test(trimmed)) {
      return {
        provider: 'uc',
        shareUrl: trimmed,
        passcode: pickPasscode(
          trimmed.match(/[?&](?:pwd|passcode)=([^&]+)/i)?.[1],
          inlinePasscode(trimmed)
        ),
      };
    }

    if (/https:\/\/(?:yun|caiyun)\.139\.com\//i.test(trimmed)) {
      return { provider: 'mobile', shareUrl: trimmed };
    }

    if (/https:\/\/(?:115|anxia|115cdn)\.com\/s\//i.test(trimmed)) {
      return {
        provider: '115',
        shareUrl: trimmed,
        passcode: pickPasscode(
          trimmed.match(/[?&](?:password|pwd|passcode)=([^&]+)/i)?.[1],
          inlinePasscode(trimmed)
        ),
      };
    }

    return null;
  };

  useEffect(() => {
    const action = searchParams.get('action');
    if (action !== 'direct-play' && action !== 'ai-chat') return;
    if (action === 'ai-chat' && !aiEnabled) return;

    if (action === 'direct-play') {
      setDirectPlayUrl('');
      setShowDirectPlayDialog(true);
    } else {
      setShowAIChat(true);
    }

    const remaining = new URLSearchParams(searchParams.toString());
    remaining.delete('action');
    router.replace(remaining.size ? '/?' + remaining.toString() : '/', { scroll: false });
  }, [searchParams, router, aiEnabled]);

  // 监听顶部导航触发的站内快捷事件（避免在首页重复 router.push）
  useEffect(() => {
    const onOpenAI = () => {
      if (aiEnabled) setShowAIChat(true);
    };
    const onOpenDirectPlay = () => {
      setDirectPlayUrl('');
      setShowDirectPlayDialog(true);
    };
    window.addEventListener('apex-open-ai-chat', onOpenAI);
    window.addEventListener('apex-open-direct-play', onOpenDirectPlay);
    return () => {
      window.removeEventListener('apex-open-ai-chat', onOpenAI);
      window.removeEventListener('apex-open-direct-play', onOpenDirectPlay);
    };
  }, [aiEnabled]);

  const submitDirectPlay = async () => {
    const trimmed = directPlayUrl.trim();
    if (!trimmed) return;
    setDirectPlaySubmitting(true);
    try {
      const netdisk = detectNetdiskLink(trimmed);
      if (netdisk && !netdiskTempPlayEnabled) {
        throw new Error('无权限使用临时播放');
      }

      if (netdisk) {
        const source =
          netdisk.provider === 'mobile'
            ? 'netdisk-mobile'
            : netdisk.provider === 'baidu'
            ? 'netdisk-baidu'
            : netdisk.provider === 'tianyi'
            ? 'netdisk-tianyi'
            : netdisk.provider === '115'
            ? 'netdisk-115'
            : netdisk.provider === 'uc'
            ? 'netdisk-uc'
            : netdisk.provider === '123'
            ? 'netdisk-123'
            : 'netdisk-quark';
        const id = base58Encode(
          JSON.stringify({
            shareUrl: netdisk.shareUrl,
            passcode: netdisk.passcode || '',
          })
        );
        if (!id) {
          throw new Error('网盘链接编码失败');
        }
        const targetUrl = `/play?source=${encodeURIComponent(
          source
        )}&id=${encodeURIComponent(id)}&title=${encodeURIComponent(
          '网盘直链播放'
        )}`;
        setShowDirectPlayDialog(false);
        setDirectPlayUrl('');
        window.location.assign(targetUrl);
        return;
      }

      const encoded = base58Encode(trimmed);
      if (!encoded) return;
      const targetUrl = `/play?source=directplay&id=${encodeURIComponent(
        encoded
      )}`;
      setShowDirectPlayDialog(false);
      setDirectPlayUrl('');
      window.location.assign(targetUrl);
    } catch (error) {
      setToast({
        message: formatAppError(error, '播放'),
        type: 'error',
        onClose: () => setToast(null),
      });
    } finally {
      setDirectPlaySubmitting(false);
    }
  };

  const loadHomeLayoutSettings = () => {
    setHomeModules(readLocalSetting('homeModules'));
    setHomeBannerEnabled(readLocalSetting('homeBannerEnabled'));
    setHomeContinueWatchingEnabled(readLocalSetting('homeContinueWatchingEnabled'));
  };

  // 加载首页模块配置
  useEffect(() => {
    loadHomeLayoutSettings();
  }, []);

  // 监听首页模块配置更新事件
  useEffect(() => {
    const handleHomeModulesUpdated = () => {
      loadHomeLayoutSettings();
    };

    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key.startsWith('home')) loadHomeLayoutSettings();
    };
    window.addEventListener('homeModulesUpdated', handleHomeModulesUpdated);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(
        'homeModulesUpdated',
        handleHomeModulesUpdated
      );
    };
  }, []);

  // 检查AI功能是否启用
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const enabled =
        (window as any).RUNTIME_CONFIG?.AI_ENABLED &&
        (window as any).RUNTIME_CONFIG?.AI_ENABLE_HOMEPAGE_ENTRY;
      setAiEnabled(enabled);

      // 加载AI默认消息配置
      const defaultMsg = (window as any).RUNTIME_CONFIG
        ?.AI_DEFAULT_MESSAGE_NO_VIDEO;
      if (defaultMsg) {
        setAiDefaultMessageNoVideo(defaultMsg);
      }
    }
  }, []);

  // 检查网盘临时播放权限，仅有权限时在直链播放弹窗展示网盘在线播放提示
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const enabled = !!(window as any).RUNTIME_CONFIG
        ?.NETDISK_TEMP_PLAY_ENABLED;
      setNetdiskTempPlayEnabled(enabled);
    }
  }, []);

  // 检查公告弹窗状态
  useEffect(() => {
    if (typeof window !== 'undefined' && announcement) {
      // 会话级标记：只在首次访问站点时弹出，导航切回首页不重复弹
      if (sessionStorage.getItem('announcementShown')) {
        return;
      }
      // 每次显示模式：每次新会话首次访问弹出一次
      if (announcementDisplayMode === 'every') {
        setShowAnnouncement(true);
        sessionStorage.setItem('announcementShown', '1');
        return;
      }
      // 单次显示模式：localStorage 记住已看过的公告文本，换公告则重新弹出
      const hasSeenAnnouncement = localStorage.getItem('hasSeenAnnouncement');
      if (hasSeenAnnouncement !== announcement) {
        setShowAnnouncement(true);
      } else {
        setShowAnnouncement(Boolean(!hasSeenAnnouncement && announcement));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [announcement, announcementDisplayMode]);

  useEffect(() => {
    const CACHE_DURATION = 60 * 60 * 1000; // 1小时

    const getCache = (key: string) => {
      try {
        const cached = localStorage.getItem(key);
        if (!cached) return null;
        const { data, timestamp } = JSON.parse(cached);
        return { data, expired: Date.now() - timestamp > CACHE_DURATION };
      } catch {
        return null;
      }
    };

    const setCache = (key: string, data: any) => {
      try {
        localStorage.setItem(
          key,
          JSON.stringify({ data, timestamp: Date.now() })
        );
      } catch {
        // Ignore localStorage errors
      }
    };

    const moviesCache = getCache('homepage_movies');
    const tvShowsCache = getCache('homepage_tvshows');
    const varietyCache = getCache('homepage_variety');
    const bangumiCache = getCache('homepage_bangumi');
    const duanjuCache = getCache('homepage_duanju');
    const upcomingCache = getCache('homepage_upcoming');

    if (moviesCache?.data) setHotMovies(moviesCache.data);
    if (tvShowsCache?.data) setHotTvShows(tvShowsCache.data);
    if (varietyCache?.data) setHotVarietyShows(varietyCache.data);
    if (bangumiCache?.data) setBangumiCalendarData(bangumiCache.data);
    if (duanjuCache?.data) setHotDuanju(duanjuCache.data);
    if (upcomingCache?.data) setUpcomingContent(upcomingCache.data);

    const hasCache =
      moviesCache ||
      tvShowsCache ||
      varietyCache ||
      bangumiCache ||
      duanjuCache ||
      upcomingCache;
    if (hasCache) setLoading(false);

    const needsRefresh =
      !moviesCache ||
      moviesCache.expired ||
      !tvShowsCache ||
      tvShowsCache.expired ||
      !varietyCache ||
      varietyCache.expired ||
      !bangumiCache ||
      bangumiCache.expired ||
      !duanjuCache ||
      duanjuCache.expired ||
      !upcomingCache ||
      upcomingCache.expired;

    if (needsRefresh) {
      (async () => {
        try {
          const [
            moviesData,
            tvShowsData,
            varietyShowsData,
            bangumiCalendarData,
          ] = await Promise.all([
            getDoubanCategories({
              kind: 'movie',
              category: '热门',
              type: '全部',
            }).catch((error) => {
              reportAppError(error, '获取热门电影数据');
              return null;
            }),
            getDoubanCategories({
              kind: 'tv',
              category: 'tv',
              type: 'tv',
            }).catch((error) => {
              reportAppError(error, '获取热门剧集数据');
              return null;
            }),
            getDoubanCategories({
              kind: 'tv',
              category: 'show',
              type: 'show',
            }).catch((error) => {
              reportAppError(error, '获取热门综艺数据');
              return null;
            }),
            GetBangumiCalendarData().catch((error) => {
              reportAppError(error, '获取新番放送数据');
              return [];
            }),
          ]);

          if (moviesData?.code === 200) {
            setHotMovies(moviesData.list);
            if (moviesData.list && moviesData.list.length > 0) {
              setCache('homepage_movies', moviesData.list);
            }
          }
          if (tvShowsData?.code === 200) {
            setHotTvShows(tvShowsData.list);
            if (tvShowsData.list && tvShowsData.list.length > 0) {
              setCache('homepage_tvshows', tvShowsData.list);
            }
          }
          if (varietyShowsData?.code === 200) {
            setHotVarietyShows(varietyShowsData.list);
            if (varietyShowsData.list && varietyShowsData.list.length > 0) {
              setCache('homepage_variety', varietyShowsData.list);
            }
          }
          setBangumiCalendarData(bangumiCalendarData);
          if (bangumiCalendarData && bangumiCalendarData.length > 0) {
            setCache('homepage_bangumi', bangumiCalendarData);
          }

          try {
            const response = await fetch('/api/duanju/recommends');
            const result = await readJsonResponse<any>(response, '获取推荐');
            if (response.ok && result.code === 200 && Array.isArray(result.data) && result.data.length > 0) {
              setHotDuanju(result.data);
              setCache('homepage_duanju', result.data);
              setDuanjuStatus('');
            } else {
              setDuanjuStatus(result.message || '暂未返回可展示的短剧内容');
            }
          } catch (error) {
            reportAppError(error, '获取热播短剧数据');
            setDuanjuStatus(formatAppError(error, '获取热播短剧数据'));
          }

          try {
            const response = await fetch('/api/tmdb/upcoming');
            const result = await readJsonResponse<any>(response, '获取推荐');
            if (response.ok && result.code === 200 && Array.isArray(result.data) && result.data.length > 0) {
              const sorted = [...result.data].sort((a, b) => {
                const dateA = new Date(a.release_date || '9999-12-31').getTime();
                const dateB = new Date(b.release_date || '9999-12-31').getTime();
                return dateA - dateB;
              });
              setUpcomingContent(sorted);
              setCache('homepage_upcoming', sorted);
              setUpcomingStatus('');
            } else {
              setUpcomingStatus(result.message || '暂未返回可展示的即将上映内容');
            }
          } catch (error) {
            reportAppError(error, '获取TMDB即将上映数据');
            setUpcomingStatus(formatAppError(error, '获取TMDB即将上映数据'));
          }

          setLoading(false);
        } catch (error) {
          reportAppError(error, '获取推荐数据');
          setDuanjuStatus('短剧内容暂时获取失败，请稍后刷新重试');
          setUpcomingStatus('即将上映内容暂时获取失败，请稍后刷新重试');
          setLoading(false);
        }
      })();
    }
  }, []);

  const bangumiTabsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const track = bangumiTabsRef.current;
    if (!track) return;
    const active = track.querySelector<HTMLElement>('[aria-selected="true"], [aria-checked="true"], [data-state="active"]');
    if (!active) return;
    const targetLeft =
      active.offsetLeft - Math.max(0, (track.clientWidth - active.offsetWidth) / 2);
    track.scrollTo({ left: Math.max(0, targetLeft), behavior: 'smooth' });
  }, [selectedBangumiDay]);

  useEffect(() => {
    if (!showDirectPlayDialog && !showAnnouncement) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (showDirectPlayDialog) setShowDirectPlayDialog(false);
      else if (showAnnouncement) handleCloseAnnouncement(announcement || '');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showDirectPlayDialog, showAnnouncement, announcement]);

  const handleCloseAnnouncement = (announcement: string) => {
    setShowAnnouncement(false);
    localStorage.setItem('hasSeenAnnouncement', announcement); // 记录已查看弹窗
  };

  // 渲染独立多形态频道画廊模块（完全尊重后台 homeModules 开关与排序）
  const renderModule = (moduleId: string) => {
    switch (moduleId) {

      case 'bangumiCalendar': {
        const dayAnimes =
          bangumiCalendarData
            .find((item) => item.weekday.en === selectedBangumiDay)
            ?.items.filter((anime) => anime.images) || [];
        const selectedDayLabel =
          BANGUMI_WEEKDAYS.find((d) => d.en === selectedBangumiDay)?.label || '今日';
        return (
          <section key='bangumiCalendar' className='f1-home-section f1-bangumi-section ptv-content-in'>
            <HomeSectionHeader
              kicker='ANIME SCHEDULE'
              title='番剧时刻表'
              actions={
                <div className='inline-flex items-center gap-2'>
                  {/* 手机端将 7 天星期胶囊收拢为原生下拉框，避免 7 个按钮横向溢出撑高头部 */}
                  <div className='f1-home-mobile-select inline-flex items-center md:hidden'>
                    <select
                      aria-label='新番放送星期切换'
                      value={selectedBangumiDay}
                      onChange={(event) => setSelectedBangumiDay(event.target.value)}
                    >
                      {BANGUMI_WEEKDAYS.map((day) => (
                        <option key={day.en} value={day.en}>
                          {todayWeekdayEn === day.en ? `今天·${day.label}` : day.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className='f1-home-mobile-select-icon' aria-hidden='true' />
                  </div>
                  <ApexButton
                    asChild
                    tone='surface'
                    size='md'
                    icon={<ChevronRight aria-hidden='true' />}
                    iconPosition='end'
                  >
                    <Link href='/douban?type=anime'>
                      <span>
                        <span className='hidden sm:inline'>查看</span>更多
                      </span>
                    </Link>
                  </ApexButton>
                </div>
              }
              filters={
                <div
                  ref={bangumiTabsRef}
                  className='hidden md:block max-w-full overflow-x-auto scrollbar-hide lg:overflow-visible'
                >
                  <GlassTabs
                    size='sm'
                    aria-label='新番放送星期切换'
                    value={selectedBangumiDay}
                    onValueChange={setSelectedBangumiDay}
                    options={BANGUMI_WEEKDAYS.map((day) => {
                      const isToday = todayWeekdayEn === day.en;
                      return {
                        value: day.en,
                        'aria-label': isToday ? `${day.label}（今天）` : day.label,
                        label: (
                          <span className='inline-flex items-center gap-1'>
                            <span>{day.label}</span>
                            {isToday && <span className='f1-weekday-dot' aria-hidden='true' />}
                          </span>
                        ),
                      };
                    })}
                  />
                </div>
              }
            />
            {loading ? (
              <div className='f1-bangumi-grid'>
                {Array.from({ length: 6 }).map((_, index) => (
                  <div key={index} className='f1-bangumi-card f1-bangumi-card--skeleton'>
                    <div className='apex-skeleton f1-bangumi-cover' />
                    <div className='flex flex-1 flex-col gap-2 py-1'>
                      <div className='apex-skeleton h-3.5 w-20 rounded-full' />
                      <div className='apex-skeleton h-4 w-4/5 rounded' />
                      <div className='apex-skeleton h-3 w-3/5 rounded' />
                    </div>
                  </div>
                ))}
              </div>
            ) : dayAnimes.length === 0 ? (
              <div className='f1-home-empty' role='status'>
                <strong>{selectedDayLabel}暂无新番更新</strong>
                <p>可以点击上方其他星期查看本周放送排期。</p>
              </div>
            ) : (
              <div key={selectedBangumiDay} className='f1-bangumi-grid'>
                {dayAnimes.slice(0, 9).map((anime, index) => {
                  const displayTitle = anime.name_cn || anime.name;
                  const originalName =
                    anime.name && anime.name !== displayTitle ? anime.name : '';
                  const year = anime.air_date?.split('-')?.[0] || '';
                  const score = anime.rating?.score ? anime.rating.score.toFixed(1) : '';
                  const poster =
                    anime.images?.large ||
                    anime.images?.common ||
                    anime.images?.medium ||
                    anime.images?.small ||
                    anime.images?.grid ||
                    '';
                  const playHref = `/play?title=${encodeURIComponent(displayTitle.trim())}${
                    year ? `&year=${encodeURIComponent(year)}` : ''
                  }&stype=tv`;

                  return (
                    <Link
                      key={`${anime.id}-${index}`}
                      href={playHref}
                      className='f1-bangumi-card ptv-fade-in'
                      style={staggerIn(index)}
                    >
                      <div className='f1-bangumi-cover'>
                        <ProxyImage
                          originalSrc={processImageUrl(poster)}
                          alt={displayTitle}
                          loading='lazy'
                        />
                      </div>
                      <div className='f1-bangumi-info'>
                        <div className='f1-bangumi-top'>
                          <span className='f1-bangumi-air'>
                            <Calendar size={11} aria-hidden='true' />
                            <span>{anime.air_date || `${selectedDayLabel}放送`}</span>
                          </span>
                          {score && (
                            <span className='f1-bangumi-score'>
                              <Star size={11} className='fill-current' aria-hidden='true' />
                              <span>{score}</span>
                            </span>
                          )}
                        </div>
                        <h4 className='f1-bangumi-title' title={displayTitle}>
                          {displayTitle}
                        </h4>
                        <div className='f1-bangumi-foot'>
                          <span className='f1-bangumi-orig' title={originalName || undefined}>
                            {originalName || `${selectedDayLabel}放送 · Bangumi`}
                          </span>
                          <ChevronRight
                            size={14}
                            className='f1-bangumi-arrow'
                            aria-hidden='true'
                          />
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        );
      }

      case 'upcomingContent':
        if (!loading && upcomingContent.length === 0) {
          return (
            <section key='upcomingContent-empty' className='f1-home-section ptv-content-in'>
              <div className='f1-home-empty' role='status'>
                <strong>即将上映</strong>
                <p>{upcomingStatus}</p>
              </div>
            </section>
          );
        }
        return (
          <section key='upcomingContent' className='f1-home-section f1-upcoming-section ptv-content-in'>
            <HomeSectionHeader kicker='COMING SOON' title='即将上映' />
            <ScrollableRow pageSize={4}>
              {upcomingContent.slice(0, 10).map((item, index) => {
                const schedule = formatUpcomingSchedule(item.release_date);
                const backdropUrl = item.backdrop_path
                  ? processImageUrl(getTMDBImageUrl(item.backdrop_path, 'w780'))
                  : '';
                const posterUrl = item.poster_path
                  ? processImageUrl(getTMDBImageUrl(item.poster_path, 'w500'))
                  : '';
                const searchHref = `/search?q=${encodeURIComponent(item.title)}`;

                return (
                  <div
                    key={`${item.media_type}-${item.id}`}
                    className='f1-upcoming-slot ptv-fade-in'
                    style={staggerIn(index)}
                  >
                    {/* 顶部档期时间轴节点 */}
                    <div
                      className='f1-upcoming-timeline'
                      data-soon={schedule.soon ? 'true' : undefined}
                    >
                      <span className='f1-upcoming-node' aria-hidden='true' />
                      <span className='f1-upcoming-date'>{schedule.dateLabel}</span>
                      <span className='f1-upcoming-countdown'>{schedule.countdown}</span>
                    </div>

                    {/* 电影档期宽幅剧照票根卡 */}
                    <Link href={searchHref} className='f1-upcoming-ticket'>
                      <div className='f1-upcoming-stage'>
                        {backdropUrl ? (
                          <ProxyImage
                            originalSrc={backdropUrl}
                            alt={item.title}
                            className='f1-upcoming-backdrop'
                            loading='lazy'
                          />
                        ) : (
                          <>
                            {posterUrl && (
                              <ProxyImage
                                originalSrc={posterUrl}
                                alt=''
                                aria-hidden='true'
                                className='f1-upcoming-backdrop f1-upcoming-backdrop--blur'
                                loading='lazy'
                              />
                            )}
                            {posterUrl && (
                              <ProxyImage
                                originalSrc={posterUrl}
                                alt={item.title}
                                className='f1-upcoming-poster-fallback'
                                loading='lazy'
                              />
                            )}
                          </>
                        )}
                        <span className='f1-upcoming-type'>
                          {item.media_type === 'tv' ? '剧集' : '电影'}
                        </span>
                        {item.vote_average > 0 && (
                          <span className='f1-upcoming-rate'>
                            <Star size={11} className='fill-current' aria-hidden='true' />
                            <span>{item.vote_average.toFixed(1)}</span>
                          </span>
                        )}
                      </div>
                      <div className='f1-upcoming-divider' aria-hidden='true' />
                      <div className='f1-upcoming-body'>
                        <h4 className='f1-upcoming-title' title={item.title}>
                          {item.title}
                        </h4>
                        <p className='f1-upcoming-overview'>
                          {item.overview?.trim() || '档期已定，点击搜索查看预告与片源动态。'}
                        </p>
                        <div className='f1-upcoming-action'>
                          <span>查看片源</span>
                          <ChevronRight size={13} aria-hidden='true' />
                        </div>
                      </div>
                    </Link>
                  </div>
                );
              })}
            </ScrollableRow>
          </section>
        );

      default:
        return null;
    }
  };

  const enabledHomeModules = homeModules
    .filter((module) => module.enabled)
    .sort((a, b) => a.order - b.order);
  const enabledModules = new Set(enabledHomeModules.map((module) => module.id));

  // 使用有效评分及来源 ID 去重，并在已开启的频道间分配精选位置。
  const editorialPool = [
    ...(enabledModules.has('hotMovies')
      ? hotMovies.map((item) => ({ item, kind: 'movie' as const, category: 'movie' as const, badge: '口碑电影' }))
      : []),
    ...(enabledModules.has('hotTvShows')
      ? hotTvShows.map((item) => ({ item, kind: 'tv' as const, category: 'tv' as const, badge: '热播剧集' }))
      : []),
    ...(enabledModules.has('hotVarietyShows')
      ? hotVarietyShows.map((item) => ({ item, kind: 'tv' as const, category: 'show' as const, badge: '热门综艺' }))
      : []),
  ]
    .filter((entry) => Boolean(entry.item?.title && entry.item?.poster) && Number.isFinite(Number(entry.item.rate)) && Number(entry.item.rate) > 0 && Number(entry.item.rate) <= 10)
    .sort((a, b) => Number(b.item.rate) - Number(a.item.rate))
    .filter(
      (entry, index, list) =>
        list.findIndex(
          (candidate) => {
            const candidateId = Number(candidate.item.id);
            const entryId = Number(entry.item.id);
            const candidateHasId = Number.isInteger(candidateId) && candidateId > 0;
            const entryHasId = Number.isInteger(entryId) && entryId > 0;
            if (candidateHasId || entryHasId) return candidateHasId && entryHasId && candidateId === entryId;
            return candidate.item.title.trim() === entry.item.title.trim() && candidate.item.year === entry.item.year;
          }
        ) === index
    );

  const editorialLead = editorialPool.find((entry) => entry.category === 'movie') || editorialPool[0] || null;
  const editorialSide: typeof editorialPool = [];
  for (const category of ['tv', 'show', 'movie']) {
    const candidate = editorialPool.find((entry) => entry.category === category && entry !== editorialLead && !editorialSide.includes(entry));
    if (candidate) editorialSide.push(candidate);
  }
  for (const entry of editorialPool) {
    if (editorialSide.length >= 3) break;
    if (entry !== editorialLead && !editorialSide.includes(entry)) editorialSide.push(entry);
  }

  const rankingGroups: HomeRankingGroup[] = [
    { id: 'movie', label: '电影榜', moduleId: 'hotMovies', href: '/douban?type=movie', type: 'movie', items: hotMovies },
    { id: 'tv', label: '剧集榜', moduleId: 'hotTvShows', href: '/douban?type=tv', type: 'tv', items: hotTvShows },
    { id: 'show', label: '综艺榜', moduleId: 'hotVarietyShows', href: '/douban?type=show', type: 'tv', items: hotVarietyShows },
    { id: 'duanju', label: '短剧榜', moduleId: 'hotDuanju', href: '/duanju', type: 'tv', items: hotDuanju },
  ];
  const availableRankings = enabledHomeModules
    .map((module) => rankingGroups.find((group) => group.moduleId === module.id))
    .filter((group): group is HomeRankingGroup => group !== undefined);
  const activeRanking = availableRankings.find((group) => group.id === top10Tab) || availableRankings[0];
  const top10Items = activeRanking?.items.slice(0, 10) || [];

  const sections = {
    history: (
      <Fragment key="history">
          {/* 1. 16:9 宽屏继续观看 */}
          {homeContinueWatchingEnabled && <ContinueWatching />}

      </Fragment>
    ),
    editorial: (
      <Fragment key="editorial">
          {/* 2. 非对称编辑焦点双栏（左宽幅主推 + 右 3 张精装卡） */}
          {editorialLead && editorialSide.length > 0 && (
            <section className='f1-home-section f1-editorial-section ptv-content-in' aria-label='高分精选'>
              <HomeSectionHeader
                kicker='TOP RATED'
                title='高分精选'
              />

              <div className='f1-editorial-grid'>
                <div
                  role='button'
                  tabIndex={0}
                  className='f1-editorial-lead cursor-pointer'
                  onClick={() => {
                    const params = new URLSearchParams({
                      title: editorialLead.item.title,
                      stype: editorialLead.kind,
                    });
                    if (editorialLead.item.year) {
                      params.set('year', editorialLead.item.year);
                    }
                    router.push(`/play?${params.toString()}`);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    if (
                      e.target !== e.currentTarget &&
                      (e.target as HTMLElement).closest('button, a')
                    ) {
                      return;
                    }
                    if (e.key === ' ') e.preventDefault();
                    const params = new URLSearchParams({
                      title: editorialLead.item.title,
                      stype: editorialLead.kind,
                    });
                    if (editorialLead.item.year) {
                      params.set('year', editorialLead.item.year);
                    }
                    router.push(`/play?${params.toString()}`);
                  }}
                >
                  <ProxyImage
                    originalSrc={editorialLead.item.poster}
                    alt=''
                    aria-hidden='true'
                    className='f1-editorial-lead-bg'
                    loading='lazy'
                  />
                  <ProxyImage
                    originalSrc={editorialLead.item.poster}
                    alt={editorialLead.item.title}
                    className='f1-editorial-lead-poster'
                    loading='lazy'
                  />
                  <div className='f1-editorial-lead-scrim' aria-hidden='true' />
                  <div className='f1-editorial-lead-copy'>
                    <span className='f1-editorial-badge'>
                      {editorialLead.badge}
                      {Number(editorialLead.item.rate) > 0 && (
                        <>
                          {' · '}
                          <Star className='inline h-3 w-3 fill-current -mt-0.5' aria-hidden='true' />{' '}
                          {editorialLead.item.rate}
                        </>
                      )}
                    </span>
                    <h3>{editorialLead.item.title}</h3>
                    <p>
                      {editorialLead.item.year ? `${editorialLead.item.year} · ` : ''}
                      {editorialLead.category === 'movie' ? '电影' : editorialLead.category === 'show' ? '综艺' : '剧集'}
                    </p>
                    <ApexButton
                      asChild
                      tone='primary'
                      size='md'
                      icon={<Play className='fill-current' aria-hidden='true' />}
                      iconPosition='start'
                      className='mt-1'
                    >
                      <Link
                        href={{
                          pathname: '/play',
                          query: {
                            title: editorialLead.item.title,
                            year: editorialLead.item.year,
                            stype: editorialLead.kind,
                          },
                        }}
                        prefetch={false}
                        onClick={(event) => event.stopPropagation()}
                      >
                        立即播放
                      </Link>
                    </ApexButton>
                  </div>
                </div>

                <div className='f1-editorial-side'>
                  {editorialSide.map(({ item, kind, badge }) => (
                    <Link
                      key={`${kind}-${item.id}`}
                      href={{
                        pathname: '/play',
                        query: {
                          title: item.title,
                          year: item.year,
                          stype: kind,
                        },
                      }}
                      prefetch={false}
                      className='f1-editorial-mini'
                    >
                      <ProxyImage
                        originalSrc={item.poster}
                        alt={item.title}
                        className='f1-editorial-mini-bg'
                        loading='lazy'
                      />
                      <div className='f1-editorial-mini-scrim' aria-hidden='true' />
                      <div className='f1-editorial-mini-top'>
                        <span className='f1-editorial-mini-tag'>{badge}</span>
                        {Number(item.rate) > 0 && (
                          <span className='f1-editorial-mini-rate'>
                            <Star size={11} className='fill-current' aria-hidden='true' />
                            <span>{item.rate}</span>
                          </span>
                        )}
                      </div>
                      <div className='f1-editorial-mini-copy'>
                        <h4 title={item.title}>{item.title}</h4>
                        <div className='f1-editorial-mini-foot'>
                          <span className='f1-editorial-mini-meta'>
                            {item.year || (kind === 'movie' ? '热门电影' : '热门剧集')}
                          </span>
                          <span className='f1-editorial-mini-go' aria-hidden='true'>
                            <Play size={10} className='fill-current' />
                            <span>播放</span>
                          </span>
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </section>
          )}

      </Fragment>
    ),
    ranking: (
      <Fragment key="ranking">
          {/* 3. 今日热门 Top 10 镂空大数字榜单 */}
          {activeRanking && (
            <section className='f1-home-section f1-top10-section ptv-content-in' aria-label='今日热门榜单'>
              <HomeSectionHeader
                kicker='TOP TRENDING'
                title='今日热门榜单'
                actions={
                  <div className='inline-flex items-center gap-2'>
                    {availableRankings.length > 1 && (
                      <div className='f1-home-mobile-select inline-flex items-center sm:hidden'>
                        <select
                          aria-label='榜单分类切换'
                          value={activeRanking.id}
                          onChange={(event) => setTop10Tab(event.target.value as HomeRankingTab)}
                        >
                          {availableRankings.map((group) => (
                            <option key={group.id} value={group.id}>
                              {group.label}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className='f1-home-mobile-select-icon' aria-hidden='true' />
                      </div>
                    )}
                    <ApexButton
                      asChild
                      tone='surface'
                      size='md'
                      icon={<ChevronRight aria-hidden='true' />}
                      iconPosition='end'
                    >
                      <Link href={activeRanking.href}>
                        <span className='sm:hidden'>更多</span>
                        <span className='hidden sm:inline'>完整榜单</span>
                      </Link>
                    </ApexButton>
                  </div>
                }
                filters={
                  availableRankings.length > 1 ? (
                    <div className='hidden sm:block max-w-full overflow-x-auto scrollbar-hide lg:overflow-visible'>
                      <GlassTabs<HomeRankingTab>
                        size='sm'
                        aria-label='榜单分类切换'
                        value={activeRanking.id}
                        onValueChange={setTop10Tab}
                        options={availableRankings.map((group) => ({
                          value: group.id,
                          label: group.label,
                        }))}
                      />
                    </div>
                  ) : undefined
                }
              />

              {top10Items.length > 0 ? <ScrollableRow key={activeRanking.id} pageSize={6}>
                {top10Items.map((item, index) => (
                  <div
                    key={`${activeRanking.id}-${item.source || ''}-${item.id}`}
                    className='f1-rank-card ptv-fade-in'
                    style={staggerIn(index)}
                  >
                    <span
                      className='f1-rank-num'
                      data-rank={index + 1}
                      aria-hidden='true'
                    >
                      {index + 1}
                    </span>
                    <div className='f1-rank-media'>
                      <VideoCard
                        id={item.id}
                        poster={item.poster}
                        title={item.title}
                        year={item.year}
                        rate={item.rate}
                        type={activeRanking.type}
                        from={activeRanking.id === 'duanju' ? 'search' : 'douban'}
                        douban_id={activeRanking.id === 'duanju' ? item.douban_id : item.id ? parseInt(item.id) : undefined}
                        isDuanju={activeRanking.id === 'duanju'}
                        source={item.source}
                        source_name={item.source_name}
                        episodes={item.episodes?.length}
                        cmsData={activeRanking.id === 'duanju' ? { desc: item.desc, episodes: item.episodes, episodes_titles: item.episodes_titles } : undefined}
                      />
                    </div>
                  </div>
                ))}
              </ScrollableRow> : <div className='f1-home-empty' role='status'>
                <strong>{activeRanking.label}</strong>
                <p>{loading ? '正在加载榜单…' : activeRanking.id === 'duanju' ? duanjuStatus || '暂无可展示的短剧' : '暂无可展示的内容，请稍后重试或查看完整榜单。'}</p>
              </div>}
            </section>
          )}

      </Fragment>
    ),
    gallery: (
      <Fragment key="gallery">
          {/* 热门内容统一收纳到榜单，独立保留番剧排期与即将上映。 */}
          <div className='f1-home-gallery'>
            {enabledHomeModules.filter((module) => ['bangumiCalendar', 'upcomingContent'].includes(module.id)).map((module) => renderModule(module.id))}
          </div>

      </Fragment>
    ),
    ai: (
      <Fragment key="ai">
          {/* 5. AI 问片收尾横幅 */}
          {aiEnabled && (
            <section className='f1-home-section f1-ai-curator-banner ptv-content-in' aria-label='AI 问片'>
              <div className='f1-ai-curator-copy'>
                <span className='f1-section-kicker'>AI PICKS</span>
                <h3>今晚看什么？</h3>
                <p>告诉 AI 你想看的题材和片长，或从一部喜欢的电影找起。</p>
              </div>
              <div className='f1-ai-curator-actions'>
                <ApexButton
                  tone='primary'
                  size='md'
                  icon={<Sparkles aria-hidden='true' />}
                  iconPosition='start'
                  className='max-md:w-full'
                  onClick={() => setShowAIChat(true)}
                >
                  打开 AI 问片
                </ApexButton>
              </div>
            </section>
          )}
      </Fragment>
    ),
  };

  return (
    <PageLayout immersiveHeader={false}>
      <FireworksCanvas />
      {/* 悬浮影院轮播画框 */}
      {homeBannerEnabled && branding?.banner !== false && (
        <div hidden={!bannerAvailable} className='ptv-home-hero-wrap f1-home-hero f1-home-hero--fullbleed'>
          <BannerCarousel delayLoad={true} onAvailabilityChange={setBannerAvailable} />
        </div>
      )}

      <div
        className='ptv-home-content f1-home-content overflow-visible'
        data-no-banner={homeBannerEnabled && branding?.banner !== false && bannerAvailable ? undefined : 'true'}
      >
        <div className='w-full mx-auto'>
          {(branding?.order ?? (Object.keys(sections) as (keyof typeof sections)[]))
            .filter((key) => !branding?.hidden.includes(key))
            .map((key: keyof typeof sections) => sections[key])}
        </div>
      </div>

      {/* HTTP 环境警告弹窗 */}
      {showHttpWarning && (
        <HttpWarningDialog onClose={() => setShowHttpWarning(false)} />
      )}

      {/* AI 问片面板 */}
      {aiEnabled && (
        <AIChatPanel
          isOpen={showAIChat}
          onClose={() => setShowAIChat(false)}
          welcomeMessage={aiDefaultMessageNoVideo}
        />
      )}

      {/* 公告弹窗 */}
      {announcementPresence.mounted && typeof document !== 'undefined' && createPortal(
        <div className={`${announcementPresence.closing ? 'ptv-scrim-out' : 'ptv-scrim-in'} fixed inset-0 ptv-modal-scrim z-[400] flex items-center justify-center p-4`}>
          <div
            role='dialog'
            aria-modal='true'
            aria-labelledby='home-announcement-title'
            className={`ptv-dialog ${announcementPresence.closing ? 'ptv-modal-out' : 'ptv-modal-in'} max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto p-6`}
          >
            <h3 id='home-announcement-title' className='text-lg font-semibold text-apex-text mb-3'>
              公告
            </h3>
            <div className='text-sm leading-relaxed text-apex-muted mb-5 whitespace-pre-wrap'>
              {announcement}
            </div>
            <ApexButton
              tone='primary'
              size='md'
              onClick={() => handleCloseAnnouncement(announcement || '')}
              className='w-full'
            >
              知道了
            </ApexButton>
          </div>
        </div>,
        document.body
      )}

      {directPlayPresence.mounted && typeof document !== 'undefined' && createPortal(
        <div
          className={`${directPlayPresence.closing ? 'ptv-scrim-out' : 'ptv-scrim-in'} fixed inset-0 ptv-modal-scrim z-[400] flex items-center justify-center p-3 sm:p-4`}
          style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
          onClick={() => setShowDirectPlayDialog(false)}
        >
          <div
            role='dialog'
            aria-modal='true'
            aria-labelledby='home-direct-play-title'
            className={`ptv-dialog ${directPlayPresence.closing ? 'ptv-modal-out' : 'ptv-modal-in'} w-full max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className='flex shrink-0 items-center justify-between px-5 py-4 border-b border-apex-line'>
              <h3 id='home-direct-play-title' className='text-lg font-semibold text-apex-text'>
                直链播放
              </h3>
              <button
                type='button'
                onClick={() => setShowDirectPlayDialog(false)}
                className='inline-flex h-10 w-10 items-center justify-center rounded-full text-apex-muted hover:bg-apex-soft hover:text-apex-text transition-colors'
                aria-label='关闭直链播放弹窗'
              >
                <X className='h-4 w-4' aria-hidden='true' />
              </button>
            </div>
            <div className='min-h-0 flex-1 overflow-y-auto p-5 space-y-4'>
              <div className='text-sm text-apex-muted'>
                请输入可直接播放的视频链接。
              </div>
              {netdiskTempPlayEnabled && (
                <div className='text-xs text-apex-muted'>
                  支持夸克、UC、百度、天翼、移动、123、115 网盘在线播放。
                </div>
              )}
              <input
                value={directPlayUrl}
                onChange={(event) => setDirectPlayUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    submitDirectPlay();
                  }
                }}
                placeholder='https://example.com/video.m3u8'
                className='w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-apex-field-line bg-apex-panel text-base text-apex-text focus:outline-none focus:ring-2 focus:ring-apex-accent'
              />
              <div className='flex justify-end gap-2.5 pt-1'>
                <ApexButton
                  tone='surface'
                  size='md'
                  onClick={() => setShowDirectPlayDialog(false)}
                >
                  取消
                </ApexButton>
                <ApexButton
                  tone='primary'
                  size='md'
                  onClick={submitDirectPlay}
                  disabled={!directPlayUrl.trim() || directPlaySubmitting}
                >
                  {directPlaySubmitting ? '处理中...' : '开始播放'}
                </ApexButton>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {toast && <Toast {...toast} />}
    </PageLayout>
  );
}

export default function Home() {
  return (
    <Suspense>
      <HomeClient />
    </Suspense>
  );
}
