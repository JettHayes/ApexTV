'use client';

import { BookOpen, Compass, History, List, Search } from 'lucide-react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

import MangaReadingDock from '@/components/manga/MangaReadingDock';
import MediaShell, { MediaShellTab } from '@/components/media/MediaShell';
import { AnimatedSettingsIcon } from '@/components/motion';
import { useSite } from '@/components/SiteProvider';
import { ApexButton } from '@/components/ui/ApexButton';

const tabs: MediaShellTab[] = [
  { href: '/manga', label: '推荐', icon: Compass },
  { href: '/manga/search', label: '搜索', icon: Search },
  { href: '/manga/shelf', label: '书架', icon: BookOpen },
  { href: '/manga/history', label: '历史', icon: History },
];

// 阅读页内容区样式：保持改造前的原值，同时统一底部安全区留白，避免 /manga/read 布局回归
const READER_MAIN_CLASS =
  'pt-[calc(5rem+var(--safe-top))] sm:pt-[calc(6rem+var(--safe-top))] px-0 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:pb-[calc(7rem+env(safe-area-inset-bottom))] lg:pb-[calc(2.5rem+env(safe-area-inset-bottom))]';

function getMeta(
  pathname: string,
  searchParams: ReturnType<typeof useSearchParams>
) {
  if (pathname === '/manga/shelf') {
    return { title: '漫画书架', subtitle: '集中管理收藏的漫画' };
  }
  if (pathname === '/manga/history') {
    return { title: '漫画历史', subtitle: '从上次阅读的位置继续' };
  }
  if (pathname === '/manga/search') {
    return { title: '漫画搜索', subtitle: '按标题和来源搜索漫画' };
  }
  if (pathname === '/manga/detail') {
    return {
      title: searchParams.get('title') || '漫画详情',
      subtitle: searchParams.get('sourceName') || '漫画详情',
      backHref: searchParams.get('returnTo') || '/manga',
    };
  }
  if (pathname === '/manga/read') {
    const mangaId = searchParams.get('mangaId') || '';
    const sourceId = searchParams.get('sourceId') || '';
    const title = searchParams.get('title') || '漫画阅读';
    const cover = searchParams.get('cover') || '';
    const sourceName = searchParams.get('sourceName') || sourceId;
    const returnTo = searchParams.get('returnTo') || '/manga';
    return {
      title,
      subtitle: searchParams.get('chapterName') || '章节',
      backHref: `/manga/detail?mangaId=${encodeURIComponent(
        mangaId
      )}&sourceId=${encodeURIComponent(sourceId)}&title=${encodeURIComponent(
        title
      )}&cover=${encodeURIComponent(cover)}&sourceName=${encodeURIComponent(
        sourceName
      )}&returnTo=${encodeURIComponent(returnTo)}`,
    };
  }
  return { title: '漫画发现', subtitle: '浏览热门与最新漫画，收藏喜欢的作品' };
}

export default function MangaLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { siteName } = useSite();
  const meta = getMeta(pathname, searchParams);
  const isReadingPage = pathname === '/manga/read';
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    if (!isReadingPage) return;
    const handleSettingsState = (event: Event) => {
      const custom = event as CustomEvent<{ open?: boolean }>;
      setSettingsOpen(Boolean(custom.detail?.open));
    };
    window.addEventListener('manga-read-settings-state', handleSettingsState);
    return () => {
      window.removeEventListener(
        'manga-read-settings-state',
        handleSettingsState
      );
    };
  }, [isReadingPage]);

  const readerActions = (
    <>
      <ApexButton
        tone='surface'
        size='md'
        iconOnly
        pull={false}
        touchExpand
        onClick={() => {
          window.dispatchEvent(new CustomEvent('manga-read-toggle-chapters'));
        }}
        aria-label='章节列表'
        className='h-10 w-10'
      >
        <List className='h-5 w-5' aria-hidden='true' />
      </ApexButton>
      <ApexButton
        tone='surface'
        size='md'
        iconOnly
        pull={false}
        touchExpand
        onClick={() => {
          window.dispatchEvent(new CustomEvent('manga-read-toggle-settings'));
        }}
        aria-label='阅读设置'
        aria-expanded={isReadingPage && settingsOpen}
        className='h-10 w-10'
      >
        <AnimatedSettingsIcon
          open={isReadingPage && settingsOpen}
          size={20}
          className='h-5 w-5'
        />
      </ApexButton>
    </>
  );

  return (
    <div
      className='f1-reading-shell f1-comic-shell'
      data-reader={isReadingPage ? 'manga' : undefined}
    >
      <MediaShell
        siteName={siteName}
        title={meta.title}
        subtitle={meta.subtitle}
        backHref={meta.backHref}
        tabs={tabs}
        reader={
          isReadingPage
            ? { actions: readerActions, mainClassName: READER_MAIN_CLASS }
            : undefined
        }
      >
        {children}
        {!isReadingPage && <MangaReadingDock />}
      </MediaShell>
    </div>
  );
}
