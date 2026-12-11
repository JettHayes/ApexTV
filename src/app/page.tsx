/* eslint-disable @typescript-eslint/no-explicit-any, react-hooks/exhaustive-deps, no-console */

'use client';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';

import { readLocalSetting } from '@/lib/local-settings';
import { ChevronRight, Play, Sparkles, Star, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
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
import HttpWarningDialog from '@/components/HttpWarningDialog';
import PageLayout from '@/components/PageLayout';
import ScrollableRow from '@/components/ScrollableRow';
import { useSite } from '@/components/SiteProvider';
import Toast, { ToastProps } from '@/components/Toast';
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
  const { announcement, announcementDisplayMode } = useSite();
  // 首页模块配置状态
  const [homeModules, setHomeModules] = useState<HomeModule[]>([
    { id: 'hotMovies', name: '热门电影', enabled: true, order: 0 },
    { id: 'hotDuanju', name: '热播短剧', enabled: true, order: 1 },
    { id: 'bangumiCalendar', name: '新番放送', enabled: true, order: 2 },
    { id: 'hotTvShows', name: '热门剧集', enabled: true, order: 3 },
    { id: 'hotVarietyShows', name: '热门综艺', enabled: true, order: 4 },
    { id: 'upcomingContent', name: '即将上映', enabled: true, order: 5 },
  ]);
  const [top10Tab, setTop10Tab] = useState<'movie' | 'tv'>('movie');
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
    '你好！我是ApexTV的AI影视助手。想看什么电影或剧集？需要推荐吗？'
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

  const handleCloseAnnouncement = (announcement: string) => {
    setShowAnnouncement(false);
    localStorage.setItem('hasSeenAnnouncement', announcement); // 记录已查看弹窗
  };

  // 渲染独立多形态频道画廊模块（完全尊重后台 homeModules 开关与排序）
  const renderModule = (moduleId: string) => {
    switch (moduleId) {
      case 'hotMovies':
        if (!loading && hotMovies.length === 0) return null;
        return (
          <section key='hotMovies' className='f1-home-section f1-home-rail-section ptv-content-in'>
            <div className='f1-section-head'>
              <div className='f1-section-heading'>
                <span className='f1-section-kicker'>IN THEATERS &amp; HOT</span>
                <h2>热门电影</h2>
              </div>
              <Link href='/douban?type=movie' className='f1-section-more-link'>
                <span>查看更多</span>
                <ChevronRight className='h-4 w-4' aria-hidden='true' />
              </Link>
            </div>
            <ScrollableRow>
              {loading
                ? Array.from({ length: 8 }).map((_, index) => (
                    <div key={index} className='apex-rail-item'>
                      <div className='apex-skeleton aspect-[2/3] rounded-xl mb-2' />
                      <div className='apex-skeleton h-4 rounded w-3/4' />
                    </div>
                  ))
                : hotMovies.map((movie, index) => (
                    <div
                      key={movie.id}
                      className='ptv-fade-in apex-rail-item'
                      style={staggerIn(index)}
                    >
                      <VideoCard
                        id={movie.id}
                        poster={movie.poster}
                        title={movie.title}
                        year={movie.year}
                        rate={movie.rate}
                        type='movie'
                        from='douban'
                        douban_id={movie.id ? parseInt(movie.id) : undefined}
                      />
                    </div>
                  ))}
            </ScrollableRow>
          </section>
        );

      case 'hotDuanju':
        if (!loading && hotDuanju.length === 0) {
          return (
            <section key='hotDuanju-empty' className='f1-home-section ptv-content-in'>
              <div className='f1-home-empty' role='status'>
                <strong>热播短剧</strong>
                <p>{duanjuStatus}</p>
              </div>
            </section>
          );
        }
        return (
          <section key='hotDuanju' className='f1-home-section f1-home-rail-section ptv-content-in'>
            <div className='f1-section-head'>
              <div className='f1-section-heading'>
                <span className='f1-section-kicker'>SHORT DRAMA</span>
                <h2>热播短剧</h2>
              </div>
              <Link href='/duanju' className='f1-section-more-link'>
                <span>查看更多</span>
                <ChevronRight className='h-4 w-4' aria-hidden='true' />
              </Link>
            </div>
            <ScrollableRow>
              {loading
                ? Array.from({ length: 8 }).map((_, index) => (
                    <div key={index} className='apex-rail-item'>
                      <div className='apex-skeleton aspect-[2/3] rounded-xl mb-2' />
                      <div className='apex-skeleton h-4 rounded w-3/4' />
                    </div>
                  ))
                : hotDuanju.map((duanju, index) => (
                    <div
                      key={duanju.id + duanju.source}
                      className='ptv-fade-in apex-rail-item'
                      style={staggerIn(index)}
                    >
                      <VideoCard
                        id={duanju.id}
                        source={duanju.source}
                        poster={duanju.poster}
                        title={duanju.title}
                        year={duanju.year}
                        type='tv'
                        from='search'
                        isDuanju
                        source_name={duanju.source_name}
                        episodes={duanju.episodes?.length}
                        douban_id={duanju.douban_id}
                        cmsData={{
                          desc: duanju.desc,
                          episodes: duanju.episodes,
                          episodes_titles: duanju.episodes_titles,
                        }}
                      />
                    </div>
                  ))}
            </ScrollableRow>
          </section>
        );

      case 'bangumiCalendar': {
        const dayAnimes =
          bangumiCalendarData
            .find((item) => item.weekday.en === selectedBangumiDay)
            ?.items.filter((anime) => anime.images) || [];
        return (
          <section key='bangumiCalendar' className='f1-home-section f1-home-rail-section ptv-content-in'>
            <div className='f1-section-head f1-section-head--wrap'>
              <div className='f1-section-heading'>
                <span className='f1-section-kicker'>ANIME SCHEDULE</span>
                <h2>番剧时刻表</h2>
              </div>
              <div className='f1-section-controls'>
                <div className='f1-weekday-pills' role='tablist' aria-label='新番放送星期切换'>
                  {BANGUMI_WEEKDAYS.map((day) => {
                    const isSelected = selectedBangumiDay === day.en;
                    const isToday = todayWeekdayEn === day.en;
                    return (
                      <button
                        key={day.en}
                        type='button'
                        role='tab'
                        aria-selected={isSelected}
                        data-today={isToday ? 'true' : undefined}
                        className='f1-weekday-pill'
                        onClick={() => setSelectedBangumiDay(day.en)}
                      >
                        <span>{day.label}</span>
                        {isToday && <span className='f1-weekday-dot' aria-hidden='true' />}
                      </button>
                    );
                  })}
                </div>
                <Link href='/douban?type=anime' className='f1-section-more-link'>
                  <span>查看更多</span>
                  <ChevronRight className='h-4 w-4' aria-hidden='true' />
                </Link>
              </div>
            </div>
            {loading ? (
              <ScrollableRow>
                {Array.from({ length: 8 }).map((_, index) => (
                  <div key={index} className='apex-rail-item'>
                    <div className='apex-skeleton aspect-[2/3] rounded-xl mb-2' />
                    <div className='apex-skeleton h-4 rounded w-3/4' />
                  </div>
                ))}
              </ScrollableRow>
            ) : dayAnimes.length === 0 ? (
              <div className='f1-home-empty' role='status'>
                <strong>今日暂无新番更新</strong>
                <p>可以点击上方其他星期查看本周放送排期。</p>
              </div>
            ) : (
              <ScrollableRow key={selectedBangumiDay}>
                {dayAnimes.map((anime, index) => (
                  <div
                    key={`${anime.id}-${index}`}
                    className='ptv-fade-in apex-rail-item'
                    style={staggerIn(index)}
                  >
                    <VideoCard
                      from='douban'
                      title={anime.name_cn || anime.name}
                      poster={
                        anime.images?.large ||
                        anime.images?.common ||
                        anime.images?.medium ||
                        anime.images?.small ||
                        anime.images?.grid ||
                        ''
                      }
                      douban_id={anime.id}
                      rate={anime.rating?.score?.toFixed(1) || ''}
                      year={anime.air_date?.split('-')?.[0] || ''}
                      isBangumi={true}
                    />
                  </div>
                ))}
              </ScrollableRow>
            )}
          </section>
        );
      }

      case 'hotTvShows':
        if (!loading && hotTvShows.length === 0) return null;
        return (
          <section key='hotTvShows' className='f1-home-section f1-home-rail-section ptv-content-in'>
            <div className='f1-section-head'>
              <div className='f1-section-heading'>
                <span className='f1-section-kicker'>SERIES SPOTLIGHT</span>
                <h2>热门剧集</h2>
              </div>
              <Link href='/douban?type=tv' className='f1-section-more-link'>
                <span>查看更多</span>
                <ChevronRight className='h-4 w-4' aria-hidden='true' />
              </Link>
            </div>
            <ScrollableRow>
              {loading
                ? Array.from({ length: 8 }).map((_, index) => (
                    <div key={index} className='apex-rail-item'>
                      <div className='apex-skeleton aspect-[2/3] rounded-xl mb-2' />
                      <div className='apex-skeleton h-4 rounded w-3/4' />
                    </div>
                  ))
                : hotTvShows.map((tvShow, index) => (
                    <div
                      key={tvShow.id}
                      className='ptv-fade-in apex-rail-item'
                      style={staggerIn(index)}
                    >
                      <VideoCard
                        id={tvShow.id}
                        poster={tvShow.poster}
                        title={tvShow.title}
                        year={tvShow.year}
                        rate={tvShow.rate}
                        type='tv'
                        from='douban'
                        douban_id={tvShow.id ? parseInt(tvShow.id) : undefined}
                      />
                    </div>
                  ))}
            </ScrollableRow>
          </section>
        );

      case 'hotVarietyShows':
        if (!loading && hotVarietyShows.length === 0) return null;
        return (
          <section key='hotVarietyShows' className='f1-home-section f1-home-rail-section ptv-content-in'>
            <div className='f1-section-head'>
              <div className='f1-section-heading'>
                <span className='f1-section-kicker'>VARIETY SHOWS</span>
                <h2>热门综艺</h2>
              </div>
              <Link href='/douban?type=show' className='f1-section-more-link'>
                <span>查看更多</span>
                <ChevronRight className='h-4 w-4' aria-hidden='true' />
              </Link>
            </div>
            <ScrollableRow>
              {loading
                ? Array.from({ length: 8 }).map((_, index) => (
                    <div key={index} className='apex-rail-item'>
                      <div className='apex-skeleton aspect-[2/3] rounded-xl mb-2' />
                      <div className='apex-skeleton h-4 rounded w-3/4' />
                    </div>
                  ))
                : hotVarietyShows.map((varietyShow, index) => (
                    <div
                      key={varietyShow.id}
                      className='ptv-fade-in apex-rail-item'
                      style={staggerIn(index)}
                    >
                      <VideoCard
                        id={varietyShow.id}
                        poster={varietyShow.poster}
                        title={varietyShow.title}
                        year={varietyShow.year}
                        rate={varietyShow.rate}
                        type='tv'
                        from='douban'
                        douban_id={
                          varietyShow.id ? parseInt(varietyShow.id) : undefined
                        }
                      />
                    </div>
                  ))}
            </ScrollableRow>
          </section>
        );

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
          <section key='upcomingContent' className='f1-home-section f1-home-rail-section ptv-content-in'>
            <div className='f1-section-head'>
              <div className='f1-section-heading'>
                <span className='f1-section-kicker'>COMING SOON</span>
                <h2>即将上映</h2>
              </div>
            </div>
            <ScrollableRow>
              {upcomingContent.map((item, index) => (
                <div
                  key={`${item.media_type}-${item.id}`}
                  className='ptv-fade-in apex-rail-item'
                  style={staggerIn(index)}
                >
                  <VideoCard
                    title={item.title}
                    poster={processImageUrl(getTMDBImageUrl(item.poster_path))}
                    year={item.release_date?.split('-')?.[0] || ''}
                    rate={
                      item.vote_average && item.vote_average > 0
                        ? item.vote_average.toFixed(1)
                        : ''
                    }
                    type={item.media_type === 'tv' ? 'tv' : 'movie'}
                    from='douban'
                    tmdb_id={item.id}
                    releaseDate={item.release_date}
                    isUpcoming={true}
                  />
                </div>
              ))}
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

  // 非对称编辑焦点双栏：从当前真实热映高分影片/剧集中精选 4 部（1 大 3 小），打破常规竖卡平铺
  const editorialPool = [
    ...(enabledModules.has('hotMovies')
      ? hotMovies.map((item) => ({ item, kind: 'movie' as const, badge: '口碑电影' }))
      : []),
    ...(enabledModules.has('hotTvShows')
      ? hotTvShows.map((item) => ({ item, kind: 'tv' as const, badge: '热播剧集' }))
      : []),
    ...(enabledModules.has('hotVarietyShows')
      ? hotVarietyShows.map((item) => ({ item, kind: 'tv' as const, badge: '热门综艺' }))
      : []),
  ]
    .filter((entry) => Boolean(entry.item?.title && entry.item?.poster))
    .filter(
      (entry, index, list) =>
        list.findIndex(
          (candidate) =>
            candidate.item.title === entry.item.title &&
            candidate.item.year === entry.item.year
        ) === index
    )
    .sort((a, b) => (Number(b.item.rate) || 0) - (Number(a.item.rate) || 0));

  const editorialLead = editorialPool[0] || null;
  const editorialSide = editorialPool.slice(1, 4);

  // Top 10 镂空大数字热榜（电影榜 / 剧集榜切换）
  const hasMovieTop = enabledModules.has('hotMovies') && hotMovies.length > 0;
  const hasTvTop = enabledModules.has('hotTvShows') && hotTvShows.length > 0;
  const effectiveTop10Tab: 'movie' | 'tv' =
    top10Tab === 'movie'
      ? hasMovieTop
        ? 'movie'
        : 'tv'
      : hasTvTop
      ? 'tv'
      : 'movie';
  const top10Items = (
    effectiveTop10Tab === 'movie' ? hotMovies : hotTvShows
  ).slice(0, 10);

  return (
    <PageLayout immersiveHeader={homeBannerEnabled && bannerAvailable}>
      <FireworksCanvas />
      {/* 全画幅影院轮播舞台 */}
      {homeBannerEnabled && (
        <div hidden={!bannerAvailable} className='ptv-home-hero-wrap f1-home-hero f1-home-hero--fullbleed'>
          <BannerCarousel delayLoad={true} onAvailabilityChange={setBannerAvailable} />
        </div>
      )}

      <div
        className='ptv-home-content f1-home-content overflow-visible'
        data-no-banner={homeBannerEnabled && bannerAvailable ? undefined : 'true'}
      >
        <div className='w-full mx-auto'>
          {/* 1. 16:9 宽屏继续观看 */}
          {homeContinueWatchingEnabled && <ContinueWatching />}

          {/* 2. 非对称编辑焦点双栏（左宽幅主推 + 右 3 张精装卡） */}
          {editorialLead && editorialSide.length > 0 && (
            <section className='f1-home-section f1-editorial-section ptv-content-in' aria-label='编辑精选'>
              <div className='f1-section-head'>
                <div className='f1-section-heading'>
                  <span className='f1-section-kicker'>EDITORIAL CURATION</span>
                  <h2>编辑精选 · 高分焦点</h2>
                </div>
                <Link
                  href={editorialLead.kind === 'movie' ? '/douban?type=movie' : '/douban?type=tv'}
                  className='f1-section-more-link'
                >
                  <span>探索更多</span>
                  <ChevronRight className='h-4 w-4' aria-hidden='true' />
                </Link>
              </div>

              <div className='f1-editorial-grid'>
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
                  className='f1-editorial-lead'
                >
                  <img
                    src={processImageUrl(editorialLead.item.poster)}
                    alt={editorialLead.item.title}
                    className='f1-editorial-lead-bg'
                    loading='lazy'
                  />
                  <img
                    src={processImageUrl(editorialLead.item.poster)}
                    alt=''
                    aria-hidden='true'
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
                      {editorialLead.kind === 'movie' ? '精选高分院线与口碑电影，即点即播' : '高口碑人气热播剧集，全集流畅追看'}
                    </p>
                    <span className='f1-editorial-cta'>
                      <Play className='h-3.5 w-3.5 fill-current' aria-hidden='true' />
                      立即播放
                    </span>
                  </div>
                </Link>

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
                      <div className='f1-editorial-mini-thumb'>
                        <img
                          src={processImageUrl(item.poster)}
                          alt={item.title}
                          loading='lazy'
                        />
                      </div>
                      <div className='f1-editorial-mini-copy'>
                        <span className='f1-editorial-mini-tag'>
                          {badge}
                          {Number(item.rate) > 0 ? ` · ★ ${item.rate}` : ''}
                        </span>
                        <h4>{item.title}</h4>
                        <span className='f1-editorial-mini-meta'>
                          {item.year || (kind === 'movie' ? '热门电影' : '热门剧集')}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* 3. 今日热门 Top 10 镂空大数字榜单 */}
          {(hasMovieTop || hasTvTop) && top10Items.length > 0 && (
            <section className='f1-home-section f1-top10-section ptv-content-in' aria-label='今日热门榜单'>
              <div className='f1-section-head f1-section-head--wrap'>
                <div className='f1-section-heading'>
                  <span className='f1-section-kicker'>TOP TRENDING</span>
                  <h2>今日热门榜单</h2>
                </div>
                <div className='f1-section-controls'>
                  {hasMovieTop && hasTvTop && (
                    <div className='f1-top10-switch' role='tablist' aria-label='榜单分类切换'>
                      <button
                        type='button'
                        role='tab'
                        aria-selected={effectiveTop10Tab === 'movie'}
                        onClick={() => setTop10Tab('movie')}
                      >
                        电影榜
                      </button>
                      <button
                        type='button'
                        role='tab'
                        aria-selected={effectiveTop10Tab === 'tv'}
                        onClick={() => setTop10Tab('tv')}
                      >
                        剧集榜
                      </button>
                    </div>
                  )}
                  <Link
                    href={effectiveTop10Tab === 'movie' ? '/douban?type=movie' : '/douban?type=tv'}
                    className='f1-section-more-link'
                  >
                    <span>完整榜单</span>
                    <ChevronRight className='h-4 w-4' aria-hidden='true' />
                  </Link>
                </div>
              </div>

              <ScrollableRow key={effectiveTop10Tab} scrollDistance={720}>
                {top10Items.map((item, index) => (
                  <div
                    key={`${effectiveTop10Tab}-${item.id}`}
                    className='f1-rank-card ptv-fade-in'
                    style={staggerIn(index)}
                  >
                    <span className='f1-rank-num' aria-hidden='true'>
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div className='f1-rank-media'>
                      <VideoCard
                        id={item.id}
                        poster={item.poster}
                        title={item.title}
                        year={item.year}
                        rate={item.rate}
                        type={effectiveTop10Tab}
                        from='douban'
                        douban_id={item.id ? parseInt(item.id) : undefined}
                      />
                    </div>
                  </div>
                ))}
              </ScrollableRow>
            </section>
          )}

          {/* 4. 独立多形态频道画廊（按后台配置顺序完整展开，不再隐藏在单 Tab 内） */}
          <div className='f1-home-gallery'>
            {enabledHomeModules.map((module) => renderModule(module.id))}
          </div>

          {/* 5. AI 观影领航员收尾横幅 */}
          {aiEnabled && (
            <section className='f1-home-section f1-ai-curator-banner ptv-content-in' aria-label='AI 观影领航员'>
              <div className='f1-ai-curator-copy'>
                <span className='f1-section-kicker'>AI NAVIGATOR</span>
                <h3>不知道今晚看什么？让「观影领航员」为你定制片单</h3>
                <p>结合你的观影口味、可用时间与实时口碑精准选片，默认防剧透，支持多端云同步历史记录。</p>
              </div>
              <div className='f1-ai-curator-actions'>
                <button
                  type='button'
                  className='f1-ai-curator-cta'
                  onClick={() => setShowAIChat(true)}
                >
                  <Sparkles className='h-4 w-4' aria-hidden='true' />
                  <span>启动 AI 问片</span>
                </button>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* HTTP 环境警告弹窗 */}
      {showHttpWarning && (
        <HttpWarningDialog onClose={() => setShowHttpWarning(false)} />
      )}

      {/* AI问片面板 */}
      {aiEnabled && (
        <AIChatPanel
          isOpen={showAIChat}
          onClose={() => setShowAIChat(false)}
          welcomeMessage={aiDefaultMessageNoVideo}
        />
      )}

      {/* 公告弹窗 */}
      {announcementPresence.mounted && typeof document !== 'undefined' && createPortal(
        <div className={`${announcementPresence.closing ? 'ptv-scrim-out' : 'ptv-scrim-in'} fixed inset-0 bg-black/60 z-[400] flex items-center justify-center p-4`}>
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
            <button
              type='button'
              onClick={() => handleCloseAnnouncement(announcement || '')}
              className='ptv-primary w-full min-h-[42px] px-4 py-2 font-semibold rounded-xl transition-colors hover:bg-apex-action-hover'
            >
              知道了
            </button>
          </div>
        </div>,
        document.body
      )}

      {directPlayPresence.mounted && (
        <div
          className={`${directPlayPresence.closing ? 'ptv-scrim-out' : 'ptv-scrim-in'} fixed inset-0 bg-black/60 z-[400] flex items-center justify-center p-4`}
          onClick={() => setShowDirectPlayDialog(false)}
        >
          <div
            role='dialog'
            aria-modal='true'
            className={`ptv-dialog ${directPlayPresence.closing ? 'ptv-modal-out' : 'ptv-modal-in'} w-full max-w-lg overflow-hidden`}
            onClick={(event) => event.stopPropagation()}
          >
            <div className='flex items-center justify-between px-5 py-4 border-b border-apex-line'>
              <h3 className='text-lg font-semibold text-apex-text'>
                直链播放
              </h3>
              <button
                type='button'
                onClick={() => setShowDirectPlayDialog(false)}
                className='inline-flex h-9 w-9 items-center justify-center rounded-lg text-apex-muted hover:bg-apex-soft hover:text-apex-text transition-colors'
                aria-label='关闭'
              >
                <X className='h-4 w-4' aria-hidden='true' />
              </button>
            </div>
            <div className='p-5 space-y-4'>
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
                className='w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-apex-field-line bg-apex-panel text-apex-text focus:outline-none focus:ring-2 focus:ring-apex-accent'
              />
              <div className='flex justify-end gap-2.5 pt-1'>
                <button
                  type='button'
                  onClick={() => setShowDirectPlayDialog(false)}
                  className='min-h-[42px] px-4 py-2 rounded-xl border border-apex-line text-sm font-medium text-apex-text hover:bg-apex-soft transition-colors'
                >
                  取消
                </button>
                <button
                  type='button'
                  onClick={submitDirectPlay}
                  disabled={!directPlayUrl.trim() || directPlaySubmitting}
                  className='ptv-primary min-h-[42px] px-5 py-2 rounded-xl text-sm font-semibold hover:bg-apex-action-hover transition-colors disabled:opacity-50 disabled:cursor-not-allowed'
                >
                  {directPlaySubmitting ? '处理中...' : '开始播放'}
                </button>
              </div>
            </div>
          </div>
        </div>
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
