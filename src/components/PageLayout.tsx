'use client';

import { useRouter } from 'next/navigation';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { useScrolledPast } from '@/hooks/useScrolledPast';

import { recordNavigation } from './BackButton';
import BackToTopButton from './BackToTopButton';
import ChannelToolbar from './ChannelToolbar';
import MobileBottomNav from './MobileBottomNav';
import MobileHeader from './MobileHeader';

interface PageLayoutProps {
  children: React.ReactNode;
  activePath?: string;
  hideNavigation?: boolean; // 控制是否隐藏顶部和底部导航栏
  navigationMode?: 'default' | 'workspace';
  immersiveHeader?: boolean;
}

const PageLayout = ({ children, activePath = '/', hideNavigation = false, navigationMode = 'default', immersiveHeader = false }: PageLayoutProps) => {
  const router = useRouter();
  const pathname = usePathname();
  const [backgroundImage, setBackgroundImage] = useState('');
  const shouldShowSharedBackground = !hideNavigation && activePath !== '/play' && !pathname.startsWith('/watch-room/screen');
  const page = pathname === '/' ? 'home' : pathname.startsWith('/search') ? 'search' : pathname.startsWith('/music') ? 'music' : pathname.startsWith('/books') || pathname.startsWith('/manga') ? 'reading' : pathname.startsWith('/private-library') || pathname.startsWith('/my/') ? 'library' : pathname.startsWith('/watch-room/screen') ? 'screen-room' : pathname.startsWith('/play') ? 'play' : pathname.startsWith('/live') || pathname.startsWith('/web-live') ? 'live' : pathname.startsWith('/admin') ? 'admin' : 'other';
  // 全站桌面端统一采用顶部悬浮 Mega-Menu 导航，释放全宽影院画幅；移动端保持 MobileHeader + MobileBottomNav
  const hasSidebar = false;
  const showBackButton = ['/play', '/live', '/web-live'].some((path) => pathname === path || pathname.startsWith(path + '/'));
  const isImmersiveHome = !hideNavigation && pathname === '/' && immersiveHeader && navigationMode === 'default';
  const isScrolled = useScrolledPast(isImmersiveHome, 28);

  useEffect(() => {
    document.documentElement.dataset.navigationLayout = hasSidebar ? 'sidebar' : 'top';
    if (!hasSidebar) {
      delete document.documentElement.dataset.sidebarCollapsed;
      window.__sidebarCollapsed = false;
    }
    return () => {
      document.documentElement.dataset.navigationLayout = 'top';
    };
  }, [hasSidebar]);

  useEffect(() => {
    recordNavigation(pathname);
  }, [pathname]);

  useEffect(() => {
    if (['/music', '/books', '/manga'].some((path) => pathname === path || pathname.startsWith(path + '/'))) return;
    router.prefetch('/search');
    router.prefetch('/play');
  }, [router, pathname]);

  useEffect(() => {
    if (typeof window === 'undefined' || !shouldShowSharedBackground) {
      setBackgroundImage('');
      return;
    }

    const homeBg = (
      window as Window & {
        RUNTIME_CONFIG?: {
          HOME_BACKGROUND_IMAGE?: string;
        };
      }
    ).RUNTIME_CONFIG?.HOME_BACKGROUND_IMAGE;
    if (!homeBg) {
      setBackgroundImage('');
      return;
    }

    const urls = homeBg
      .split('\n')
      .map((url: string) => url.trim())
      .filter((url: string) => url !== '');

    if (urls.length === 0) {
      setBackgroundImage('');
      return;
    }

    const randomIndex = Math.floor(Math.random() * urls.length);
    setBackgroundImage(urls[randomIndex]);
  }, [shouldShowSharedBackground]);

  return (
    <>
      <div
        className='ptv-page relative w-full min-h-dvh overflow-x-clip'
        data-page={page}
        data-navigation={navigationMode}
        data-layout={hasSidebar ? 'sidebar' : 'top'}
        data-immersive={isImmersiveHome ? 'true' : 'false'}
        data-scrolled={isScrolled ? 'true' : 'false'}
      >
        {shouldShowSharedBackground && backgroundImage && createPortal(
          <>
            <div
              className='ptv-wallpaper pointer-events-none'
              data-page={page}
              style={{ backgroundImage: `url(${backgroundImage})` }}
            />
            <div className='ptv-wallpaper-overlay pointer-events-none' data-page={page} />
          </>,
          document.body
        )}

        {/* 移动端头部 */}
        {!hideNavigation && (
          <MobileHeader
            showBackButton={showBackButton}
            overHero={isImmersiveHome}
            isScrolled={isScrolled}
          />
        )}

        {/* 主要布局容器 */}
        <div className='relative flex w-full min-h-screen flex-col'>
          {/* 主内容区域 */}
          <div className='relative min-w-0 flex-1'>
            {!hideNavigation && (
              <ChannelToolbar
                sidebar={false}
                overHero={isImmersiveHome}
                isScrolled={isScrolled}
              />
            )}

            {/* 主内容 */}
            <main
              className={hideNavigation ? 'flex-1 md:min-h-0' : 'ptv-page-main flex-1 md:min-h-0'}
            >
              {children}
            </main>
          </div>
        </div>

        {/* 全站右下角液态返回顶部按钮 */}
        {!hideNavigation && <BackToTopButton />}

        {/* 移动端底部导航 */}
        {!hideNavigation && navigationMode === 'default' && (
          <div className='md:hidden'>
            <MobileBottomNav activePath={activePath} />
          </div>
        )}
      </div>
    </>
  );
};

export default PageLayout;
