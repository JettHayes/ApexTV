'use client';

import {
  ChevronLeft,
  ChevronRight,
  Info,
  Pause,
  Play,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import { getDoubanDetail } from '@/lib/douban.client';
import {
  type TMDBItem,
  getGenreNames,
  getTMDBImageUrl,
} from '@/lib/tmdb.client';

import { AnimatedNumber, NumberFlowGroup } from '@/components/motion';
import ProxyImage from '@/components/ProxyImage';
import { useSite } from '@/components/SiteProvider';
import { ApexButton } from '@/components/ui/ApexButton';

const BannerDetails = dynamic(() => import('./DetailPanel'), { ssr: false });

interface BannerCarouselProps {
  autoPlayInterval?: number; // 自动播放间隔（毫秒）
  delayLoad?: boolean; // 是否延迟加载（等页面加载完毕后再加载）
  onAvailabilityChange?: (available: boolean) => void;
}

type HomeBannerHeightScale = '1' | '1.5' | '2';

const getSavedBannerHeightScale = (): HomeBannerHeightScale => {
  if (typeof window === 'undefined') return '1';

  const saved = localStorage.getItem('homeBannerHeightScale');
  return saved === '1.5' || saved === '2' ? saved : '1';
};

// 扩展TMDBItem类型以支持TX数据源的额外字段
interface BannerItem extends TMDBItem {
  subtitle?: string; // TX数据源的子标题
  tags?: string[]; // TX数据源的标签
  trailer_url?: string | null; // 豆瓣预告片直链
  genres?: string[]; // 豆瓣数据源的类型标签
}

export default function BannerCarousel({
  autoPlayInterval = 5000,
  delayLoad = false,
  onAvailabilityChange,
}: BannerCarouselProps) {
  const router = useRouter();
  const { siteName } = useSite();
  const [items, setItems] = useState<BannerItem[]>([]);
  const [detailsItem, setDetailsItem] = useState<BannerItem | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [shouldLoad, setShouldLoad] = useState(!delayLoad); // 是否应该开始加载数据
  const [isPaused, setIsPaused] = useState(false);
  const [isAutoPlayPaused, setIsAutoPlayPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isVisible, setIsVisible] = useState(true);
  const [isOnscreen, setIsOnscreen] = useState(true);
  const [quickPickerOpen, setQuickPickerOpen] = useState(false);
  const [dotsFit, setDotsFit] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const railListRef = useRef<HTMLDivElement>(null);
  const trackSlotRef = useRef<HTMLDivElement>(null);
  const detailsButtonRef = useRef<HTMLButtonElement>(null);
  const quickPickerTriggerRef = useRef<HTMLButtonElement>(null);
  const railHoverTimerRef = useRef<number | null>(null);
  const progressRef = useRef<HTMLSpanElement>(null);
  const cycleRef = useRef({ key: '', elapsed: 0 });
  const prevIndexRef = useRef(0);
  const [leavingIndex, setLeavingIndex] = useState<number | null>(null);
  const [isYouTubeAccessible, setIsYouTubeAccessible] = useState(false); // YouTube连通性（默认false，检查后再决定）
  const [enableTrailers, setEnableTrailers] = useState(false); // 是否启用预告片（默认关闭）
  const [dataSource, setDataSource] = useState<string>(''); // 当前数据源
  const [trailersLoaded, setTrailersLoaded] = useState(false); // 预告片是否已加载
  const [isMuted, setIsMuted] = useState(true); // 视频是否静音（默认静音）
  const [bannerHeightScale, setBannerHeightScale] =
    useState<HomeBannerHeightScale>('1'); // 轮播图高度倍率
  const videoRefs = useRef<Map<number, HTMLVideoElement>>(new Map()); // 所有视频元素的引用
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const touchLastRef = useRef<{ x: number; y: number } | null>(null);
  const suppressClickRef = useRef(false);
  const isManualChange = useRef(false); // 标记是否为手动切换

  useEffect(() => {
    onAvailabilityChange?.(isLoading || !shouldLoad || items.length > 0);
  }, [isLoading, shouldLoad, items.length, onAvailabilityChange]);

  const clearRailHoverTimer = useCallback(() => {
    if (railHoverTimerRef.current !== null) {
      window.clearTimeout(railHoverTimerRef.current);
      railHoverTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearRailHoverTimer, [clearRailHoverTimer]);

  // 切换幻灯片时短时保留上一张以便平滑交叉淡出，随后卸载远离当前项的大图
  useEffect(() => {
    if (prevIndexRef.current !== currentIndex) {
      setLeavingIndex(prevIndexRef.current);
      prevIndexRef.current = currentIndex;
      const timer = window.setTimeout(
        () => setLeavingIndex(null),
        reducedMotion ? 0 : 440
      );
      return () => window.clearTimeout(timer);
    }
  }, [currentIndex, reducedMotion]);

  // 动态测量圆点轨道可用宽度：放得下才显示圆点，放不下切紧凑 上一张 / 序号 / 下一张
  useEffect(() => {
    const slot = trackSlotRef.current;
    if (!slot) {
      setQuickPickerOpen(false);
      return;
    }
    const shortLandscape = window.matchMedia(
      '(orientation: landscape) and (max-height: 500px)'
    );
    const desktop = window.matchMedia('(min-width: 1280px)');
    const measure = () => {
      const available = slot.clientWidth;
      const dotWidth = Number.parseFloat(
        getComputedStyle(slot).getPropertyValue('--hero-dot-target')
      ) || 44;
      const needed = items.length * dotWidth + Math.max(0, items.length - 1) * 4;
      const isTabletRange = window.innerWidth >= 768 && !desktop.matches;
      const fits =
        !shortLandscape.matches && !isTabletRange && available >= needed;
      setDotsFit(fits);
      // 切回圆点或桌面胶片条时收起面板，避免旋转后恢复过期的展开状态。
      if (fits || (desktop.matches && !shortLandscape.matches)) {
        setQuickPickerOpen(false);
      }
    };
    measure();
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(slot);
    window.addEventListener('resize', measure);
    shortLandscape.addEventListener('change', measure);
    desktop.addEventListener('change', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      shortLandscape.removeEventListener('change', measure);
      desktop.removeEventListener('change', measure);
    };
  }, [items.length, isLoading, shouldLoad]);

  // 选片快捷面板支持 Esc 关闭并把焦点交回序号触发按钮
  useEffect(() => {
    if (!quickPickerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setQuickPickerOpen(false);
        quickPickerTriggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickPickerOpen]);

  // 旧画面可先显示，随后由服务端确认当前数据源。
  const currentTitle = items[currentIndex]?.title || '';
  const titleDensity =
    currentTitle.length > 16
      ? 'long'
      : currentTitle.length > 10
      ? 'medium'
      : 'short';

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // 根据数据源获取缓存key
  const getLocalStorageKey = (source: string) => {
    return `banner_trending_cache_v2_${source}`;
  };

  // 跳转到播放页面
  const handlePlay = (title: string) => {
    router.push(`/play?title=${encodeURIComponent(title)}`);
  };

  // 切换音量
  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const newMutedState = !isMuted;
    setIsMuted(newMutedState);

    // 直接更新当前视频元素的静音状态
    const currentVideo = videoRefs.current.get(currentIndex);
    if (currentVideo) {
      currentVideo.muted = newMutedState;
    }
  };

  // 获取图片URL（处理TX完整URL和TMDB路径，允许环境层与缩略图按需请求低分辨率图）
  const getImageUrl = (path: string | null, size = 'original') => {
    if (!path) return '';
    // 如果是完整URL（TX数据源或豆瓣），直接返回原始地址
    if (path.startsWith('http://') || path.startsWith('https://')) {
      return path;
    }
    // 否则使用TMDB的URL拼接对应尺寸地址
    return getTMDBImageUrl(path, size);
  };

  // 获取视频URL（处理豆瓣视频代理）
  const getVideoUrl = (url: string | null) => {
    if (!url) return null;
    // 豆瓣视频直接使用服务器代理
    if (url.includes('doubanio.com')) {
      return `/api/video-proxy?url=${encodeURIComponent(url)}`;
    }
    return url;
  };

  // 读取本地设置
  useEffect(() => {
    const setting = localStorage.getItem('enableTrailers');
    if (setting !== null) {
      setEnableTrailers(setting === 'true');
    }

    setBannerHeightScale(getSavedBannerHeightScale());

    const handleHomeModulesUpdated = () => {
      setBannerHeightScale(getSavedBannerHeightScale());
      setEnableTrailers(localStorage.getItem('enableTrailers') === 'true');
    };

    window.addEventListener('homeModulesUpdated', handleHomeModulesUpdated);
    return () => {
      window.removeEventListener(
        'homeModulesUpdated',
        handleHomeModulesUpdated
      );
    };
  }, []);

  // 延迟加载：等待页面加载完毕后再开始加载轮播图数据
  useEffect(() => {
    if (!delayLoad) return;

    // 页面加载完毕后再开始加载
    if (document.readyState === 'complete') {
      setShouldLoad(true);
    } else {
      const handleLoad = () => {
        setShouldLoad(true);
      };
      window.addEventListener('load', handleLoad);
      return () => window.removeEventListener('load', handleLoad);
    }
  }, [delayLoad]);

  // 检测YouTube连通性 - 仅在启用预告片且数据源为TMDB时检测
  useEffect(() => {
    // 如果未启用预告片或数据源不是TMDB，不进行检测
    if (!enableTrailers || dataSource !== 'TMDB') {
      setIsYouTubeAccessible(false);
      return;
    }

    const checkYouTubeAccess = () => {
      const img = document.createElement('img');
      const timeout = setTimeout(() => {
        img.src = '';
        setIsYouTubeAccessible(false);
      }, 3000);

      img.onload = () => {
        clearTimeout(timeout);
        setIsYouTubeAccessible(true);
      };

      img.onerror = () => {
        clearTimeout(timeout);
        setIsYouTubeAccessible(false);
      };

      // 添加随机查询参数避免缓存
      img.src = `https://i.ytimg.com/vi/dQw4w9WgXcQ/default.jpg?t=${Date.now()}`;
    };

    checkYouTubeAccess();
  }, [enableTrailers, dataSource]);

  // 获取热门内容
  useEffect(() => {
    // 如果不应该加载，直接返回
    if (!shouldLoad) return;

    const controller = new AbortController();
    const fetchTrending = async () => {
      try {
        // 先尝试从所有可能的数据源缓存中读取，找到最新的缓存
        const sources = ['TMDB', 'TX', 'Douban'];
        let cachedData = null;
        let validSource = null;
        let latestTimestamp = 0;

        // 遍历所有数据源，找到最新的缓存
        for (const source of sources) {
          const cacheKey = getLocalStorageKey(source);
          const cached = localStorage.getItem(cacheKey);

          if (cached) {
            try {
              const { data, timestamp } = JSON.parse(cached);

              // 选择时间戳最新的缓存
              if (timestamp > latestTimestamp) {
                cachedData = data;
                validSource = source;
                latestTimestamp = timestamp;
              }
            } catch (e) {
              console.error('解析缓存数据失败:', e);
            }
          }
        }

        // 乐观缓存：如果有缓存（无论是否过期），先显示缓存数据
        if (cachedData) {
          setItems(cachedData.slice(0, 10));
          setDataSource(validSource || ''); // 设置数据源
          setIsLoading(false);
          setTrailersLoaded(false); // 重置预告片加载状态
        }

        // 每次进入都确认站点选定的数据源，避免旧浏览器缓存覆盖后台配置。
        {
          const response = await fetch('/api/tmdb/trending', {
            cache: 'no-store',
            signal: controller.signal,
          });
          const result = await response.json();
          if (controller.signal.aborted) return;

          if (result.code === 200 && Array.isArray(result.list)) {
            const newDataSource = result.source || 'TMDB'; // 获取数据源标识
            const cacheKey = getLocalStorageKey(newDataSource);

            const nextItems = result.list.slice(0, 10);
            setItems(nextItems);
            setCurrentIndex(0);
            setDataSource(newDataSource); // 设置数据源
            setTrailersLoaded(false); // 重置预告片加载状态

            // 保存到 localStorage（使用数据源特定的key）
            try {
              localStorage.setItem(
                cacheKey,
                JSON.stringify({
                  data: nextItems,
                  timestamp: Date.now(),
                })
              );
            } catch (e) {
              // localStorage 可能已满，忽略错误
              console.error('保存到 localStorage 失败:', e);
            }
          } else if (result.source && result.source !== validSource) {
            setItems([]);
            setDataSource(result.source);
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) console.error('获取热门内容失败:', error);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    };

    fetchTrending();
    return () => controller.abort();
  }, [shouldLoad]);

  // 前端获取豆瓣预告片
  useEffect(() => {
    // 只有在启用预告片、数据源是豆瓣、有数据且未加载预告片时才执行
    if (
      !enableTrailers ||
      dataSource !== 'Douban' ||
      items.length === 0 ||
      trailersLoaded
    ) {
      return;
    }

    const fetchDoubanTrailers = async () => {
      try {
        // 为每个项目获取预告片
        const itemsWithTrailers = await Promise.all(
          items.map(async (item) => {
            try {
              // 使用统一的豆瓣详情获取函数（会根据用户配置的代理设置自动选择请求方式）
              const detail = await getDoubanDetail(item.id.toString());

              // 获取预告片链接（取第一个）
              const trailerUrl =
                detail.trailers && detail.trailers.length > 0
                  ? detail.trailers[0].video_url
                  : null;

              return {
                ...item,
                trailer_url: trailerUrl,
              };
            } catch (error) {
              console.error(`获取豆瓣电影 ${item.id} 预告片失败:`, error);
              return item;
            }
          })
        );

        setItems(itemsWithTrailers);
        setTrailersLoaded(true);
      } catch (error) {
        console.error('获取豆瓣预告片失败:', error);
      }
    };

    fetchDoubanTrailers();
  }, [enableTrailers, dataSource, items.length, trailersLoaded]);

  // 切换轮播图时重置静音状态
  useEffect(() => {
    setIsMuted(true);
  }, [currentIndex]);

  // 控制视频播放/暂停和静音状态
  useEffect(() => {
    // 遍历所有视频元素
    videoRefs.current.forEach((video, index) => {
      if (
        index === currentIndex &&
        isVisible &&
        isOnscreen &&
        !detailsItem &&
        !reducedMotion
      ) {
        // 当前显示的视频：播放并设置静音状态
        video.muted = isMuted;
        video.play().catch(() => {
          // 忽略自动播放失败的错误
        });
      } else {
        // 非当前显示的视频：暂停
        video.pause();
      }
    });
  }, [currentIndex, isMuted, isVisible, isOnscreen, detailsItem, reducedMotion]);

  useEffect(() => {
    const updateVisibility = () => setIsVisible(!document.hidden);
    document.addEventListener('visibilitychange', updateVisibility);
    updateVisibility();
    return () => document.removeEventListener('visibilitychange', updateVisibility);
  }, []);

  useEffect(() => {
    const element = heroRef.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setIsOnscreen(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, [isLoading, items.length]);

  const currentSlideId = items[currentIndex]?.id;
  const isAutoPlaying =
    items.length > 1 && !isLoading && shouldLoad && !detailsItem && !quickPickerOpen &&
    !reducedMotion && !isPaused && !isAutoPlayPaused &&
    isVisible && isOnscreen;

  // 切换和缩略图进度共用一个时钟；暂停保留进度，手动换片重新计时。
  useEffect(() => {
    const duration = Number.isFinite(autoPlayInterval) ? Math.max(1, autoPlayInterval) : 5000;
    const key = `${currentSlideId}:${currentIndex}:${duration}`;
    const cycle = cycleRef.current;
    if (cycle.key !== key) {
      cycle.key = key;
      cycle.elapsed = 0;
    }
    const drawProgress = () => {
      if (progressRef.current) progressRef.current.style.transform = `scaleX(${cycle.elapsed / duration})`;
    };
    drawProgress();
    if (!isAutoPlaying) return;

    let frame = 0;
    let cancelled = false;
    const startedAt = performance.now() - cycle.elapsed;
    const tick = (now: number) => {
      if (cancelled) return;
      cycle.elapsed = Math.min(duration, Math.max(0, now - startedAt));
      if (cycle.elapsed >= duration) {
        setCurrentIndex((prev) => (prev + 1) % items.length);
        return;
      }
      drawProgress();
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      cycle.elapsed = Math.min(duration, Math.max(0, performance.now() - startedAt));
    };
  }, [isAutoPlaying, currentIndex, currentSlideId, items.length, autoPlayInterval]);

  const goToPrevious = useCallback(() => {
    isManualChange.current = true;
    setCurrentIndex((prev) => (prev - 1 + items.length) % items.length);
    setTimeout(() => {
      isManualChange.current = false;
    }, 100);
  }, [items.length]);

  const goToNext = useCallback(() => {
    isManualChange.current = true;
    setCurrentIndex((prev) => (prev + 1) % items.length);
    setTimeout(() => {
      isManualChange.current = false;
    }, 100);
  }, [items.length]);

  const goToSlide = useCallback((index: number) => {
    isManualChange.current = true;
    setCurrentIndex(index);
    setTimeout(() => {
      isManualChange.current = false;
    }, 100);
  }, []);

  // 触摸事件处理：同时区分横向/纵向位移，支持 x=0、多指与 touchcancel，并抑制滑动后的派生 click
  const handleTouchStart = (e: React.TouchEvent) => {
    if (isManualChange.current) return;
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      touchLastRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, [role="button"], .f1-hero-control-row, .f1-hero-quick-rail, .f1-filmstrip-track')) {
      touchStartRef.current = null;
      touchLastRef.current = null;
      return;
    }
    const point = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    touchStartRef.current = point;
    touchLastRef.current = point;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isManualChange.current || !touchStartRef.current) return;
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      touchLastRef.current = null;
      return;
    }
    touchLastRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const handleTouchCancel = () => {
    touchStartRef.current = null;
    touchLastRef.current = null;
  };

  const handleTouchEnd = () => {
    const start = touchStartRef.current;
    const last = touchLastRef.current;
    touchStartRef.current = null;
    touchLastRef.current = null;
    if (isManualChange.current || items.length < 2 || !start || !last) return;

    const dx = start.x - last.x;
    const dy = start.y - last.y;
    const minSwipeDistance = 50;

    if (Math.abs(dx) >= minSwipeDistance && Math.abs(dx) > Math.abs(dy) * 1.25) {
      suppressClickRef.current = true;
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 360);
      if (dx > 0) {
        goToNext();
      } else {
        goToPrevious();
      }
    }
  };

  // 所有选片方式共用可见性校正，并在首次载入、尺寸变化时重新对齐。
  useEffect(() => {
    const rail = railListRef.current;
    if (!rail) return;
    const keepActiveVisible = () => {
      const activeEl = rail.children[currentIndex] as HTMLElement | undefined;
      if (!activeEl) return;
      const itemLeft = activeEl.offsetLeft;
      const itemRight = itemLeft + activeEl.offsetWidth;
      const viewLeft = rail.scrollLeft;
      const viewRight = viewLeft + rail.clientWidth;
      if (itemLeft < viewLeft) {
        rail.scrollTo({ left: Math.max(0, itemLeft - 8), behavior: reducedMotion ? 'auto' : 'smooth' });
      } else if (itemRight > viewRight) {
        rail.scrollTo({ left: itemRight - rail.clientWidth + 8, behavior: reducedMotion ? 'auto' : 'smooth' });
      }
    };
    keepActiveVisible();
    const observer = new ResizeObserver(keepActiveVisible);
    observer.observe(rail);
    return () => observer.disconnect();
  }, [currentIndex, reducedMotion, isLoading, shouldLoad, items.length]);

  if (isLoading || !shouldLoad) {
    return (
      <div className='f1-hero-showcase f1-hero-stage-full'>
        <div
          className='ptv-hero f1-hero-loading relative w-full flex flex-col gap-4 items-center justify-center'
          data-scale={bannerHeightScale}
          style={{ '--ptv-hero-scale': Number(bannerHeightScale) } as React.CSSProperties}
          aria-label='正在加载精选影片'
        >
          <Image
            src='/logo.svg'
            alt=''
            width={56}
            height={56}
            className='relative z-10 opacity-70'
            priority
            unoptimized
          />
          <span className='relative z-10 text-lg font-semibold tracking-wide text-white/80'>{siteName}</span>
        </div>
      </div>
    );
  }

  if (!items.length) {
    return null;
  }

  const currentItem = items[currentIndex];
  const currentAmbilightPath = currentItem.backdrop_path || currentItem.poster_path;

  return (
    <>
    <div className='f1-hero-showcase f1-hero-stage-full'>
      {/* 画框背后的海报动态环境辉光（Ambilight），绝不遮挡中心画面 */}
      {currentAmbilightPath && (
        <div className='f1-hero-ambilight' aria-hidden='true'>
          <ProxyImage
            key={currentItem.id}
            originalSrc={getImageUrl(currentAmbilightPath, 'w300')}
            alt=''
            aria-hidden='true'
            className='f1-hero-ambilight-img'
            loading='eager'
          />
        </div>
      )}
    <section
      ref={heroRef}
      data-scale={bannerHeightScale}
      style={{ '--ptv-hero-scale': Number(bannerHeightScale) } as React.CSSProperties}
      className='ptv-hero ptv-fade-in relative w-full overflow-hidden group'
      aria-roledescription='carousel'
      aria-label='精选影片轮播'
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setIsPaused(true); }}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') setIsPaused(false); }}
      onFocus={(event) => {
        if (event.target.matches(':focus-visible')) {
          setIsAutoPlayPaused(true);
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onPointerDownCapture={() => { suppressClickRef.current = false; }}
      onClickCapture={(event) => {
        if (suppressClickRef.current && (event.detail !== 0 || event.target === event.currentTarget)) {
          event.preventDefault();
          event.stopPropagation();
          suppressClickRef.current = false;
        }
      }}
      onClick={(event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest('button, a, [role="button"], .f1-hero-control-row, .f1-hero-filmstrip, .f1-hero-quick-rail')) {
          return;
        }
        // 移动端轻点背景海报跳转播放
        if (window.innerWidth < 768) {
          handlePlay(currentItem.title);
        }
      }}
    >
      {/* 1. 背景图片或视频：仅挂载当前、前后相邻及退场中的幻灯片 */}
      <div className='f1-hero-media-layer absolute inset-0 z-0'>
        {items.map((item, index) => {
          const total = items.length;
          const prevAdjacent = (currentIndex - 1 + total) % total;
          const nextAdjacent = (currentIndex + 1) % total;
          const shouldRenderMedia =
            total <= 3 ||
            index === currentIndex ||
            index === prevAdjacent ||
            index === nextAdjacent ||
            index === prevIndexRef.current ||
            index === leavingIndex;

          if (!shouldRenderMedia) return null;

          const isCurrentSlide = index === currentIndex;
          const mediaPath = item.backdrop_path || item.poster_path;
          const canPlayYouTube =
            isCurrentSlide &&
            isVisible &&
            isOnscreen &&
            !detailsItem &&
            !reducedMotion;

          return (
            <div
              key={item.id}
              data-active={isCurrentSlide ? 'true' : undefined}
              className={`f1-hero-slide absolute inset-0 ${
                reducedMotion
                  ? ''
                  : 'transition-opacity duration-[420ms] ease-[var(--f1-ease-enter)]'
              } ${
                isCurrentSlide
                  ? 'opacity-100'
                  : 'opacity-0 pointer-events-none'
              }`}
            >
              {item.trailer_url && enableTrailers ? (
                /* 显示豆瓣直链视频 */
                <div className='absolute inset-0 overflow-hidden'>
                  <video
                    ref={(el) => {
                      if (el) {
                        videoRefs.current.set(index, el);
                      } else {
                        videoRefs.current.delete(index);
                      }
                    }}
                    src={getVideoUrl(item.trailer_url) || undefined}
                    className='absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 min-w-full min-h-full w-auto h-auto object-cover'
                    muted={isMuted}
                    loop
                    playsInline
                    preload='metadata'
                  />
                </div>
              ) : item.video_key && isYouTubeAccessible && enableTrailers && canPlayYouTube ? (
                /* 仅当前可见项激活 YouTube 预览，避免隐藏 iframe 后台播放 */
                <div className='absolute inset-0 overflow-hidden'>
                  <iframe
                    src={`https://www.youtube.com/embed/${item.video_key}?listType=playlist&autoplay=1&mute=1&controls=0&loop=1&playlist=${item.video_key}&modestbranding=1&rel=0&showinfo=0&vq=hd1080&hd=1&disablekb=1&fs=0&iv_load_policy=3`}
                    title={`${item.title} 预告片`}
                    className='absolute top-1/2 left-1/2 pointer-events-none'
                    allow='autoplay; encrypted-media'
                    style={{
                      border: 'none',
                      width: '100vw',
                      height: '100vh',
                      minWidth: '100%',
                      minHeight: '100%',
                      transform: 'translate(-50%, -50%)',
                    }}
                  />
                </div>
              ) : (
                /* 清晰主图按高度控制缩放，>=1024 使用低半径同图氛围补边 */
                <div className='f1-hero-media absolute inset-0 overflow-hidden'>
                  <ProxyImage
                    originalSrc={getImageUrl(mediaPath, 'w1280')}
                    alt=''
                    aria-hidden='true'
                    className='f1-hero-backdrop-ambient'
                    loading={isCurrentSlide ? 'eager' : 'lazy'}
                  />
                  <div className='f1-hero-backdrop-stage'>
                    <ProxyImage
                      originalSrc={getImageUrl(mediaPath, 'w1280')}
                      alt={item.title}
                      className='f1-hero-backdrop-main'
                      loading={isCurrentSlide ? 'eager' : 'lazy'}
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 2. 真实 DOM 定向渐变衬底（供液态玻璃快照稳定读取，避免伪元素不可采样及双重叠加） */}
      <div className='f1-hero-scrim absolute inset-0 z-[1] pointer-events-none' aria-hidden='true' />

      {/* 音量控制按钮 - 置于顶部安全区下方，不挤占导航铃铛或片名 */}
      {currentItem.trailer_url && enableTrailers && (
        <div className='f1-hero-mute-slot'>
          <ApexButton
            tone='media'
            iconOnly
            size='sm'
            onClick={toggleMute}
            aria-label={isMuted ? '开启预告片声音' : '关闭预告片声音'}
            title={isMuted ? '开启声音' : '关闭声音'}
            icon={isMuted ? <VolumeX aria-hidden='true' /> : <Volume2 aria-hidden='true' />}
          />
        </div>
      )}

      {/* 3. 文档流前景层：文案、稳定操作按钮、非重叠控制行及桌面右下胶片条 */}
      <div className='f1-hero-layout relative z-[2] flex w-full flex-1 items-end'>
        <div className='f1-hero-inner'>
          {/* 轮播内首个可聚焦控件（视觉按 grid-area 归入控制行 / 胶片条），切片不销毁节点 */}
          {items.length > 1 && (
            <div className='f1-hero-pause-slot' onClick={(event) => event.stopPropagation()}>
              <ApexButton
                tone='media'
                iconOnly
                size='md'
                aria-label={isAutoPlayPaused ? '继续自动轮播' : '暂停自动轮播'}
                title={isAutoPlayPaused ? '继续自动轮播' : '暂停自动轮播'}
                icon={isAutoPlayPaused ? <Play className='fill-current' aria-hidden='true' /> : <Pause aria-hidden='true' />}
                onClick={(event) => {
                  event.stopPropagation();
                  setIsAutoPlayPaused((value) => !value);
                }}
              />
            </div>
          )}

          <div className='ptv-hero-content max-w-2xl'>
            {/* 仅静态文案按切片 key 刷新，交互按钮与焦点保持稳定 */}
            <div
              key={currentItem.id}
              className={`f1-hero-copy ${reducedMotion ? '' : 'f1-hero-copy-animate'}`}
            >
              <div className='f1-hero-eyebrow'>
                <span className='f1-hero-eyebrow-dot' aria-hidden='true' />
                <span>精选焦点</span>
                {currentItem.subtitle && (
                  <span className='f1-hero-eyebrow-sub'>· {currentItem.subtitle}</span>
                )}
              </div>

              <h2
                data-title-density={titleDensity}
                className='line-clamp-2 font-bold text-white drop-shadow-lg'
              >
                <span>{currentItem.title}</span>
              </h2>

              <div className='f1-hero-metadata flex items-center gap-2 md:gap-3 text-sm text-white/90 flex-wrap'>
                {Number.isFinite(Number(currentItem.vote_average)) &&
                  Number(currentItem.vote_average) > 0 && (
                    <span className='f1-hero-rating'>
                      <Star size={14} fill='currentColor' aria-hidden='true' />
                      <AnimatedNumber
                        value={Number(currentItem.vote_average)}
                        format={{
                          minimumFractionDigits: 1,
                          maximumFractionDigits: 1,
                        }}
                      />
                    </span>
                  )}
                {currentItem.release_date && (
                  <span className='f1-hero-date'>
                    <span>{currentItem.release_date.slice(0, 4)}</span>
                    {currentItem.release_date.length > 4 && (
                      <span className='f1-hero-date-rest'>
                        {currentItem.release_date.slice(4)}
                      </span>
                    )}
                  </span>
                )}
                <div className='f1-hero-genres'>
                  {/* 保留 TX tags -> 豆瓣 genres -> TMDB genre_ids 优先级 */}
                  {currentItem.tags && currentItem.tags.length > 0
                    ? currentItem.tags.slice(0, 3).map((tag, index) => (
                        <span key={index}>{tag}</span>
                      ))
                    : currentItem.genres &&
                      Array.isArray(currentItem.genres) &&
                      currentItem.genres.length > 0
                    ? currentItem.genres.slice(0, 3).map((genre, index) => (
                        <span key={index}>{genre}</span>
                      ))
                    : getGenreNames(currentItem.genre_ids, 3).map((genre) => (
                        <span key={genre}>{genre}</span>
                      ))}
                </div>
              </div>

              {currentItem.overview && (
                <p
                  className='f1-hero-overview text-sm md:text-base text-white/85'
                  data-title-density={titleDensity}
                >
                  {currentItem.overview}
                </p>
              )}
            </div>

            {/* 首页主操作：稳定节点，不随切片销毁重建 */}
            <div className='f1-hero-actions' onClick={(e) => e.stopPropagation()}>
              <ApexButton
                tone='primary'
                size='md'
                aria-label='立即播放'
                icon={<Play className='fill-current' aria-hidden='true' />}
                iconPosition='start'
                onClick={(e) => {
                  e.stopPropagation();
                  handlePlay(currentItem.title);
                }}
              >
                <span>
                  <span className='apex-hero-long-label'>立即</span>播放
                </span>
              </ApexButton>
              <ApexButton
                ref={detailsButtonRef}
                tone='media'
                size='md'
                aria-label='影片详情'
                icon={<Info aria-hidden='true' />}
                iconPosition='start'
                onClick={(event) => {
                  event.stopPropagation();
                  setDetailsItem(currentItem);
                }}
              >
                <span>
                  <span className='apex-hero-long-label'>影片</span>详情
                </span>
              </ApexButton>
            </div>
          </div>

          {/* 移动 / 平板 / 矮横屏独立控制行：按轨道实际可用宽度在圆点与紧凑翻页间切换，与暂停钮零交集 */}
          {items.length > 1 && (
            <div
              className='f1-hero-control-row'
              onClick={(event) => event.stopPropagation()}
            >
              <div ref={trackSlotRef} className='f1-hero-track-slot'>
                {dotsFit ? (
                  <div className='ptv-hero-indicators' role='group' aria-label='轮播分页'>
                    {items.map((slide, index) => (
                      <button
                        type='button'
                        key={slide.id}
                        onClick={(event) => {
                          event.stopPropagation();
                          goToSlide(index);
                        }}
                        className='f1-hero-dot-btn'
                        aria-current={index === currentIndex ? 'true' : undefined}
                        aria-label={`跳转到第 ${index + 1} 张：${slide.title}`}
                      >
                        <span
                          className={`f1-hero-dot ${
                            index === currentIndex ? 'is-active' : ''
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className='f1-hero-compact-pager' role='group' aria-label='轮播翻页控制'>
                    <ApexButton
                      tone='media'
                      iconOnly
                      size='sm'
                      aria-label='上一张'
                      title='上一张'
                      className='f1-hero-pager-step'
                      icon={<ChevronLeft aria-hidden='true' />}
                      onClick={(event) => {
                        event.stopPropagation();
                        goToPrevious();
                      }}
                    />
                    <ApexButton
                      ref={quickPickerTriggerRef}
                      tone='media'
                      size='sm'
                      aria-expanded={quickPickerOpen}
                      aria-controls='f1-hero-quick-picker'
                      aria-label={`第 ${currentIndex + 1} 张，共 ${items.length} 张，点击展开片单选片`}
                      className='f1-hero-counter-pill'
                      onClick={(event) => {
                        event.stopPropagation();
                        setQuickPickerOpen((open) => !open);
                      }}
                    >
                      {String(currentIndex + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
                    </ApexButton>
                    <ApexButton
                      tone='media'
                      iconOnly
                      size='sm'
                      aria-label='下一张'
                      title='下一张'
                      className='f1-hero-pager-step'
                      icon={<ChevronRight aria-hidden='true' />}
                      onClick={(event) => {
                        event.stopPropagation();
                        goToNext();
                      }}
                    />
                  </div>
                )}
              </div>
              {/* 暂停钮通过 grid-area 视觉落位至控制行右侧，此处留出精确列宽占位 */}
              <div className='f1-hero-pause-spacer' aria-hidden='true' />
            </div>
          )}

          {/* 窄屏点击序号展开的快捷选片缩略图横轨（独立于桌面 railListRef） */}
          {items.length > 1 && quickPickerOpen && (
            <div
              id='f1-hero-quick-picker'
              className='f1-hero-quick-rail'
              role='region'
              aria-label='快速选片列表'
              onClick={(event) => event.stopPropagation()}
            >
              {items.map((item, index) => {
                const isActive = index === currentIndex;
                return (
                  <button
                    key={item.id}
                    type='button'
                    data-active={isActive ? 'true' : undefined}
                    aria-current={isActive ? 'true' : undefined}
                    className='f1-hero-quick-item'
                    aria-label={`切换到《${item.title}》`}
                    onClick={(event) => {
                      event.stopPropagation();
                      goToSlide(index);
                      setQuickPickerOpen(false);
                      quickPickerTriggerRef.current?.focus();
                    }}
                  >
                    <ProxyImage
                      originalSrc={getImageUrl(item.backdrop_path || item.poster_path, 'w300')}
                      alt=''
                      aria-hidden='true'
                      className='f1-filmstrip-img'
                      loading='lazy'
                    />
                    <span className='f1-filmstrip-scrim' aria-hidden='true' />
                    <span className='f1-filmstrip-name'>{item.title}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* 桌面端右下角胶片缩略图选片条（>= 1024px 且非矮横屏） */}
          <aside
            className='f1-hero-filmstrip'
            aria-label='精选胶片选片条'
            onClick={(e) => e.stopPropagation()}
            onMouseLeave={() => {
              clearRailHoverTimer();
            }}
          >
            <div className='f1-filmstrip-bar'>
              <span className='f1-filmstrip-counter'>
                <NumberFlowGroup>
                  精选焦点 ·{' '}
                  <AnimatedNumber
                    value={currentIndex + 1}
                    format={{ minimumIntegerDigits: 2 }}
                  />{' '}
                  /{' '}
                  <AnimatedNumber
                    value={items.length}
                    format={{ minimumIntegerDigits: 2 }}
                  />
                </NumberFlowGroup>
              </span>
              {items.length > 1 && (
                <div className='f1-filmstrip-controls'>
                  <ApexButton
                    tone='media'
                    iconOnly
                    size='md'
                    onClick={(e) => {
                      e.stopPropagation();
                      goToPrevious();
                    }}
                    aria-label='上一张'
                    title='上一张'
                    icon={<ChevronLeft aria-hidden='true' />}
                  />
                  <ApexButton
                    tone='media'
                    iconOnly
                    size='md'
                    onClick={(e) => {
                      e.stopPropagation();
                      goToNext();
                    }}
                    aria-label='下一张'
                    title='下一张'
                    icon={<ChevronRight aria-hidden='true' />}
                  />
                  <div className='f1-filmstrip-pause-spacer' aria-hidden='true' />
                </div>
              )}
            </div>

            <div ref={railListRef} className='f1-filmstrip-track'>
              {items.map((item, index) => {
                const isActive = index === currentIndex;
                return (
                  <button
                    key={item.id}
                    type='button'
                    data-active={isActive ? 'true' : undefined}
                    aria-current={isActive ? 'true' : undefined}
                    className='f1-filmstrip-thumb'
                    aria-label={isActive ? `播放《${item.title}》` : `切换到《${item.title}》`}
                    onMouseEnter={() => {
                      clearRailHoverTimer();
                      if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
                      if (index !== currentIndex) {
                        railHoverTimerRef.current = window.setTimeout(() => {
                          railHoverTimerRef.current = null;
                          goToSlide(index);
                        }, 90);
                      }
                    }}
                    onMouseLeave={clearRailHoverTimer}
                    onClick={(event) => {
                      event.stopPropagation();
                      clearRailHoverTimer();
                      if (index === currentIndex) {
                        handlePlay(item.title);
                      } else {
                        goToSlide(index);
                      }
                    }}
                  >
                    <ProxyImage
                      originalSrc={getImageUrl(item.backdrop_path || item.poster_path, 'w300')}
                      alt=''
                      aria-hidden='true'
                      className='f1-filmstrip-img'
                      loading={index < 6 ? 'eager' : 'lazy'}
                    />
                    <span className='f1-filmstrip-scrim' aria-hidden='true' />
                    <span className='f1-filmstrip-name'>{item.title}</span>
                    {isActive && items.length > 1 && !reducedMotion && (
                      <span
                        ref={progressRef}
                        className='f1-filmstrip-progress'
                        aria-hidden='true'
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </aside>
        </div>
      </div>
    </section>
    </div>
    {detailsItem && <BannerDetails
      isOpen={true}
      preferredSource='douban'
      onClose={() => {
        setDetailsItem(null);
        window.requestAnimationFrame(() => detailsButtonRef.current?.focus());
      }}
      title={detailsItem.title}
      poster={getImageUrl(detailsItem.poster_path || detailsItem.backdrop_path || null)}
      doubanId={dataSource === 'Douban' ? Number(detailsItem.id) : undefined}
      tmdbId={dataSource === 'TMDB' ? Number(detailsItem.id) : undefined}
      type={detailsItem.media_type === 'tv' ? 'tv' : 'movie'}
      year={detailsItem.release_date?.slice(0, 4)}
      cmsData={dataSource === 'Douban' || dataSource === 'TMDB' ? undefined : { desc: detailsItem.overview }}
    />}
    </>
  );
}
