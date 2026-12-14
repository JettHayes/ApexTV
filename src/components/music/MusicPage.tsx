'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { cn } from '@/lib/cn';

import { GlassLayer } from '@/components/liquid-glass/glass-layer';

import {
  MUSIC_BAR_SUB,
  MUSIC_BAR_TITLE,
  MUSIC_PAGE_BODY,
  MUSIC_TEXT,
} from './tokens';

const destinations = [
  { href: '/music/rankings', label: '排行榜' },
  { href: '/music/songlists', label: '推荐歌单' },
  { href: '/music/search', label: '搜索' },
  { href: '/music/my-playlists', label: '我的歌单' },
];

export default function MusicPage({
  title,
  subtitle,
  actions,
  children,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();

  return (
    <section className={cn('f1-music-workspace', MUSIC_PAGE_BODY, MUSIC_TEXT)} data-music-view={pathname?.split('/')[2] || 'rankings'}>
      <header className='apex-music-toolbar f1-music-toolbar'>
        <div className='apex-music-heading'>
          <h1 className={MUSIC_BAR_TITLE}>{title}</h1>
          {subtitle ? <p className={MUSIC_BAR_SUB}>{subtitle}</p> : null}
        </div>
        <nav className='apex-music-navigation f1-music-navigation' aria-label='音乐导航'>
          {destinations.map((item) => {
            const active =
              Boolean(pathname?.startsWith(item.href)) ||
              (pathname === '/music' && item.href === '/music/rankings');
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                data-active={active ? 'true' : 'false'}
                data-glass-host={active ? '' : undefined}
                className={cn(
                  'apex-music-nav-link relative',
                  active && 'apex-music-nav-link--active'
                )}
              >
                {active && <GlassLayer material='tinted' />}
                <span className='relative z-[1]'>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        {actions ? <div className='apex-music-actions'>{actions}</div> : null}
      </header>
      <div className='f1-music-content'>{children}</div>
    </section>
  );
}
