'use client';

import {
  ArrowLeft,
  ChevronDown,
  Compass,
  Film,
  Radio,
  Search,
  Sparkles,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { GlassLayer } from '@/components/liquid-glass/glass-layer';
import { ApexButton } from '@/components/ui/ApexButton';
import { usePresence } from '@/hooks/usePresence';
import { useScrolledPast } from '@/hooks/useScrolledPast';

import BrandLogo from './BrandLogo';
import { navigationActive, useNavigationItems } from './NavigationItems';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';

type NavigationLink = ReturnType<typeof useNavigationItems>['primary'][number];
type MenuKey = 'films' | 'live' | 'media' | 'personal';

const ITEM_DESCRIPTIONS: Record<string, string> = {
  '/douban?type=movie': '豆瓣高分与院线热映',
  '/douban?type=tv': '国产、美剧与日韩热播',
  '/douban?type=show': '热门真人秀与晚会精选',
  '/duanju': '独立竖屏与精品短剧',
  '/douban?type=anime': '新番时刻表与经典番剧',
  '/douban?type=custom': '站点专属精选分类',
  '/source-search': '按资源站直查全量片库',
  '/advanced-recommendation': '按题材风格多维探索',
  '/?action=direct-play': 'M3U8 / 网盘直链秒播',
  '/live': 'IPTV / EPG 节目单与多源切换',
  '/web-live': '多平台热门直播间聚合',
  '/watch-room': '同步播放与语音文字互动',
  '/private-library': '个人 Emby / Jellyfin 片库',
  '/music/rankings': '榜单听歌与沉浸歌词室',
  '/books': 'EPUB / 章节阅读与听书',
  '/manga': '条漫 / 翻页阅读与追更',
  '/my/favorites': '私藏影视与自建片单',
  '/my/history': '跨端同步播放进度',
  '/my/watch-later': '稍后观看与待追计划',
};

const LIVE_HREFS = new Set(['/live', '/web-live', '/watch-room']);
const MEDIA_HUB_HREFS = new Set(['/private-library', '/music/rankings', '/books', '/manga']);
const AI_HREF = '/?action=ai-chat';

/** Site-wide floating glass top navigation with structured Mega-Menu (zero loss of sidebar items). */
export default function ChannelToolbar({
  sidebar = false,
  overHero = false,
  isScrolled: scrolledProp,
}: {
  sidebar?: boolean;
  overHero?: boolean;
  isScrolled?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const query = useSearchParams().toString();
  const { primary, categories, personal, other } = useNavigationItems();

  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);

  const filmsPresence = usePresence(openMenu === 'films', 130);
  const livePresence = usePresence(openMenu === 'live', 130);
  const mediaPresence = usePresence(openMenu === 'media', 130);
  const personalPresence = usePresence(openMenu === 'personal', 130);

  const headerRef = useRef<HTMLElement>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const triggerPointerRef = useRef<string | null>(null);

  const isHome = pathname === '/';
  const isWorkspace = pathname.startsWith('/admin');
  const isPlayback = ['/play', '/live', '/web-live', '/duanju/play'].some(
    (path) => pathname === path || pathname.startsWith(path + '/')
  );
  const isOverHero = isHome && overHero && !isWorkspace;
  const ownScrolled = useScrolledPast(
    isOverHero && scrolledProp === undefined,
    28
  );
  const isScrolled = isOverHero ? (scrolledProp ?? ownScrolled) : false;
  const overMedia = isOverHero && !isScrolled;
  const actionTone = overMedia ? 'media' : 'surface';

  const clearHoverTimer = useCallback(() => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearHoverTimer, [clearHoverTimer]);

  useEffect(() => {
    if (!openMenu) return;
    const header = headerRef.current;
    if (!header) return;
    const updateMenuSpace = () => {
      const rect = header.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        setOpenMenu(null);
        return;
      }
      const viewport = window.visualViewport;
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      header.style.setProperty('--f1-mega-available-height', `${Math.max(0, bottom - rect.bottom - 18)}px`);
    };
    updateMenuSpace();
    const observer = new ResizeObserver(updateMenuSpace);
    observer.observe(header);
    window.addEventListener('resize', updateMenuSpace);
    window.addEventListener('scroll', updateMenuSpace, { passive: true });
    window.visualViewport?.addEventListener('resize', updateMenuSpace);
    window.visualViewport?.addEventListener('scroll', updateMenuSpace);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateMenuSpace);
      window.removeEventListener('scroll', updateMenuSpace);
      window.visualViewport?.removeEventListener('resize', updateMenuSpace);
      window.visualViewport?.removeEventListener('scroll', updateMenuSpace);
      header.style.removeProperty('--f1-mega-available-height');
    };
  }, [openMenu]);

  useEffect(() => setOpenMenu(null), [pathname, query]);

  useEffect(() => {
    if (!openMenu) return;
    const closeOnOutside = (event: PointerEvent) => {
      const dropdown = headerRef.current?.querySelector(`[data-nav-menu="${openMenu}"]`);
      if (!dropdown?.contains(event.target as Node)) {
        clearHoverTimer();
        setOpenMenu(null);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      clearHoverTimer();
      headerRef.current
        ?.querySelector<HTMLElement>(`[data-nav-menu="${openMenu}"] > button`)
        ?.focus();
      setOpenMenu(null);
    };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [openMenu, clearHoverTimer]);

  if (sidebar) return null;

  const homeItem = primary[0];
  const aiItem = other.find((item) => item.href === AI_HREF);

  const liveItems: NavigationLink[] = [
    ...primary.filter((item) => LIVE_HREFS.has(item.href)),
    ...other.filter((item) => LIVE_HREFS.has(item.href)),
  ];

  const mediaHubItems: NavigationLink[] = primary.filter((item) =>
    MEDIA_HUB_HREFS.has(item.href)
  );

  // Discovery tools & any extra primary/other links so zero entries are ever dropped
  const discoveryItems: NavigationLink[] = [
    ...other.filter((item) => item.href !== AI_HREF && !LIVE_HREFS.has(item.href)),
    ...primary.filter(
      (item) =>
        item.href !== '/' &&
        item.href !== '/search' &&
        !LIVE_HREFS.has(item.href) &&
        !MEDIA_HUB_HREFS.has(item.href)
    ),
  ];

  const isActive = (href: string) => navigationActive(pathname, query, href);

  const handleOpenAI = () => {
    setOpenMenu(null);
    if (pathname === '/') {
      window.dispatchEvent(new Event('apex-open-ai-chat'));
    } else {
      router.push(AI_HREF);
    }
  };

  const handleDirectPlayOrNavigate = (href: string, event: React.MouseEvent) => {
    setOpenMenu(null);
    if (href === '/?action=direct-play' && pathname === '/') {
      event.preventDefault();
      window.dispatchEvent(new Event('apex-open-direct-play'));
    }
  };

  const renderMegaItem = (item: NavigationLink, menu: MenuKey) => {
    const Icon = item.icon;
    const active = isActive(item.href);
    const desc = ITEM_DESCRIPTIONS[item.href];
    return (
      <Link
        key={item.href}
        href={item.href}
        prefetch={false}
        className='f1-mega-link'
        aria-current={active ? 'page' : undefined}
        tabIndex={openMenu === menu ? undefined : -1}
        onClick={(e) => handleDirectPlayOrNavigate(item.href, e)}
      >
        <span className='f1-mega-icon' aria-hidden='true'>
          <Icon size={16} />
        </span>
        <span className='f1-mega-copy'>
          <span className='f1-mega-title'>{item.label}</span>
          {desc && <small className='f1-mega-desc'>{desc}</small>}
        </span>
      </Link>
    );
  };

  const renderDirectLink = (item: NavigationLink) => {
    const Icon = item.icon;
    const active = isActive(item.href);
    const useWebglGlass = active && !overMedia;
    return (
      <Link
        key={item.href}
        href={item.href}
        prefetch={false}
        data-glass-host={useWebglGlass ? '' : undefined}
        className={`f1-site-link ${
          active ? (overMedia ? 'f1-site-nav-glass f1-site-nav-glass--media' : 'f1-site-nav-glass') : ''
        }`}
        aria-current={active ? 'page' : undefined}
        onClick={() => setOpenMenu(null)}
      >
        {useWebglGlass && <GlassLayer material='tinted' />}
        <Icon size={16} className='f1-nav-icon relative z-[1]' aria-hidden='true' />
        <span className='relative z-[1]'>{item.label}</span>
      </Link>
    );
  };

  const renderMegaDropdown = (
    key: MenuKey,
    label: string,
    Icon: typeof Film,
    active: boolean,
    presence: { mounted: boolean; closing: boolean },
    wide: boolean,
    content: React.ReactNode
  ) => {
    const isMenuOpen = openMenu === key;
    return (
      <div
        className='f1-site-dropdown f1-mega-dropdown'
        data-nav-menu={key}
        data-active={active ? 'true' : undefined}
        data-open={isMenuOpen ? 'true' : 'false'}
        onPointerEnter={(event) => {
          if (event.pointerType !== 'mouse' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
          clearHoverTimer();
          setOpenMenu(key);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== 'mouse' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
          clearHoverTimer();
          hoverCloseTimerRef.current = window.setTimeout(() => {
            if (headerRef.current?.querySelector(`[data-nav-menu="${key}"]`)?.contains(document.activeElement)) return;
            setOpenMenu((current) => (current === key ? null : current));
          }, 120);
        }}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setOpenMenu((current) => current === key ? null : current);
          }
        }}
      >
        <button
          type='button'
          data-glass-host={(active || isMenuOpen) && !overMedia ? '' : undefined}
          className={`f1-site-trigger ${
            active || isMenuOpen
              ? overMedia
                ? 'f1-site-nav-glass f1-site-nav-glass--media'
                : 'f1-site-nav-glass'
              : ''
          }`}
          aria-expanded={isMenuOpen}
          aria-haspopup='true'
          aria-controls={`f1-mega-${key}`}
          onPointerDown={(event) => {
            triggerPointerRef.current = event.pointerType;
          }}
          onClick={(event) => {
            clearHoverTimer();
            const hoverPointer = event.detail > 0 && triggerPointerRef.current === 'mouse' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
            triggerPointerRef.current = null;
            setOpenMenu((current) => current === key && !hoverPointer ? null : key);
          }}
        >
          {(active || isMenuOpen) && !overMedia && <GlassLayer material='tinted' />}
          <Icon size={16} className='f1-nav-icon relative z-[1]' aria-hidden='true' />
          <span className='relative z-[1]'>{label}</span>
          <ChevronDown size={13} className='f1-site-chev relative z-[1]' aria-hidden='true' />
        </button>
        {presence.mounted && (
          <div
            id={`f1-mega-${key}`}
            aria-hidden={!isMenuOpen}
            className={`f1-site-menu f1-mega-panel ${wide ? 'f1-mega-panel--wide' : ''} ${
              presence.closing ? 'ptv-pop-out' : 'ptv-pop-in'
            }`}
          >
            {content}
          </div>
        )}
      </div>
    );
  };

  const filmsActive = [...categories, ...discoveryItems].some((item) => isActive(item.href));
  const liveActive = liveItems.some((item) => isActive(item.href));
  const mediaActive = mediaHubItems.some((item) => isActive(item.href));
  const personalActive = personal.some((item) => isActive(item.href));

  return (
    <header
      ref={headerRef}
      className='f1-channel-toolbar f1-site-header'
      data-layout='top'
      data-workspace={isWorkspace ? 'true' : 'false'}
      data-playback={isPlayback ? 'true' : 'false'}
      data-over-hero={isOverHero ? 'true' : 'false'}
      data-scrolled={isScrolled ? 'true' : 'false'}
    >
      <div className='f1-site-header-inner'>
        <div className='f1-site-brand'>
          <BrandLogo />
        </div>

        {isWorkspace ? (
          <div className='f1-site-workspace'>
            <span>管理后台</span>
            <ApexButton
              asChild
              tone='surface'
              size='md'
              icon={<ArrowLeft aria-hidden='true' />}
              iconPosition='start'
              className='f1-site-workspace-back'
            >
              <Link href='/' prefetch={false}>
                返回站点
              </Link>
            </ApexButton>
          </div>
        ) : (
          <nav className='f1-site-navigation' aria-label='主导航'>
            {homeItem && renderDirectLink(homeItem)}

            {renderMegaDropdown(
              'films',
              '影视',
              Film,
              filmsActive,
              filmsPresence,
              discoveryItems.length > 0,
              <div className={discoveryItems.length > 0 ? 'f1-mega-columns' : 'f1-mega-col'}>
                <div className='f1-mega-col'>
                  <div className='f1-mega-heading'>影视分类</div>
                  <div className='f1-mega-grid-2'>
                    {categories.map((item) => renderMegaItem(item, 'films'))}
                  </div>
                </div>
                {discoveryItems.length > 0 && (
                  <div className='f1-mega-col f1-mega-col--divider'>
                    <div className='f1-mega-heading'>快捷寻片</div>
                    <div className='f1-mega-stack'>
                      {discoveryItems.map((item) => renderMegaItem(item, 'films'))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {liveItems.length === 1
              ? renderDirectLink(liveItems[0])
              : liveItems.length > 1
              ? renderMegaDropdown(
                  'live',
                  '直播',
                  Radio,
                  liveActive,
                  livePresence,
                  false,
                  <div className='f1-mega-col'>
                    <div className='f1-mega-heading'>实时频道与共赏</div>
                    <div className='f1-mega-stack'>
                      {liveItems.map((item) => renderMegaItem(item, 'live'))}
                    </div>
                  </div>
                )
              : null}

            {mediaHubItems.length === 1
              ? renderDirectLink(mediaHubItems[0])
              : mediaHubItems.length > 1
              ? renderMegaDropdown(
                  'media',
                  '影音书漫',
                  Compass,
                  mediaActive,
                  mediaPresence,
                  false,
                  <div className='f1-mega-col'>
                    <div className='f1-mega-heading'>全媒体空间</div>
                    <div className='f1-mega-stack'>
                      {mediaHubItems.map((item) => renderMegaItem(item, 'media'))}
                    </div>
                  </div>
                )
              : null}

            {personal.length > 0 &&
              renderMegaDropdown(
                'personal',
                '我的',
                UserRound,
                personalActive,
                personalPresence,
                false,
                <div className='f1-mega-col'>
                  <div className='f1-mega-heading'>个人片库</div>
                  <div className='f1-mega-stack'>
                    {personal.map((item) => renderMegaItem(item, 'personal'))}
                  </div>
                </div>
              )}
          </nav>
        )}

        <div className='f1-channel-actions gap-2'>
          {isWorkspace ? (
            <ApexButton
              tone='surface'
              iconOnly
              size='md'
              icon={<Search aria-hidden='true' />}
              aria-label='搜索管理项'
              title='搜索管理项'
              onClick={() => window.dispatchEvent(new Event('apex-admin-search'))}
            />
          ) : (
            <>
              <ApexButton
                asChild
                tone={actionTone}
                size='md'
                icon={<Search aria-hidden='true' />}
                iconPosition='start'
                className='f1-nav-search-pill'
              >
                <Link
                  href='/search'
                  prefetch={false}
                  aria-label='搜索全站影视'
                  aria-current={isActive('/search') ? 'page' : undefined}
                >
                  <span className='f1-nav-search-label'>搜索</span>
                </Link>
              </ApexButton>
              {aiItem && (
                <ApexButton
                  tone={actionTone}
                  size='md'
                  icon={<Sparkles aria-hidden='true' />}
                  iconPosition='start'
                  className='f1-nav-ai-pill'
                  onClick={handleOpenAI}
                  aria-label='打开 AI 问片'
                >
                  <span className='f1-nav-ai-label'>AI 问片</span>
                </ApexButton>
              )}
            </>
          )}
          <ThemeToggle size='md' tone={actionTone} />
          <UserMenu quickActions overMedia={overMedia} />
        </div>
      </div>
    </header>
  );
}
