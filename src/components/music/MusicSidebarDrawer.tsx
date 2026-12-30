'use client';

import { ArrowLeft, Disc3, Heart, ListMusic, Search, X } from 'lucide-react';
import { AnimatePresence, type PanInfo } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect } from 'react';

import { cn } from '@/lib/cn';
import { F1_SPRING, F1_TRANSITIONS } from '@/lib/motion';
import type { MusicSource } from '@/lib/music/types';

import { GlassLayer } from '@/components/liquid-glass/glass-layer';
import { ApexButton } from '@/components/ui/ApexButton';

import {
  MUSIC_DRAWER,
  MUSIC_DRAWER_BRAND,
  MUSIC_DRAWER_ITEM,
  MUSIC_DRAWER_ITEM_ACTIVE,
  MUSIC_DRAWER_ITEM_IDLE,
  MUSIC_DRAWER_LABEL,
  MUSIC_DRAWER_MARK,
  MUSIC_DRAWER_SCRIM,
  MUSIC_DRAWER_SUB,
  MUSIC_DRAWER_TITLE,
  MUSIC_ICON_BUTTON,
} from './tokens';

interface MusicSidebarDrawerProps {
  currentSource: MusicSource;
  isOpen: boolean;
  pathname: string | null;
  onClose: () => void;
  onNavigate: (href: string) => void;
}

const musicNavItems = [
  { key: 'rankings', label: '排行榜', href: '/music/rankings', Icon: ListMusic },
  { key: 'songlists', label: '推荐歌单', href: '/music/songlists', Icon: Disc3 },
  { key: 'search', label: '搜索', href: '/music/search', Icon: Search },
  { key: 'my-playlists', label: '我的歌单', href: '/music/my-playlists', Icon: Heart },
];

/**
 * 侧栏抽屉。材质跟浏览页一样（牛皮纸/烧棕 + 焦糖 + 方角），选中态只用主题色那一点，
 * 不再用渐变和光晕——那两层在日间主题下会糊成一块发绿的雾。
 */
export default function MusicSidebarDrawer({
  currentSource,
  isOpen,
  pathname,
  onClose,
  onNavigate,
}: MusicSidebarDrawerProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const navigate = (href: string) => {
    onClose();
    onNavigate(href);
  };

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (info.offset.x < -80 || info.velocity.x < -400) {
      onClose();
    }
  };

  return (
    <AnimatePresence>
      {isOpen ? (
        <div key='music-sidebar-drawer-root' className='fixed inset-0 z-[10000]'>
          <m.button
            key='music-sidebar-scrim'
            type='button'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            className={MUSIC_DRAWER_SCRIM}
            style={{ touchAction: 'none' }}
            onClick={onClose}
            aria-label='关闭菜单'
          />
          <m.aside
            key='music-sidebar-surface'
            role='dialog'
            aria-modal='true'
            aria-label='音乐菜单'
            initial={{ x: '-100%' }}
            animate={{ x: 0, transition: F1_SPRING.drawer }}
            exit={{ x: '-100%', transition: F1_TRANSITIONS.modalExit }}
            drag='x'
            dragDirectionLock
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 0.4, right: 0.04 }}
            onDragEnd={handleDragEnd}
            className={MUSIC_DRAWER}
            style={{
              overscrollBehavior: 'contain',
              paddingTop: 'calc(1.5rem + env(safe-area-inset-top))',
              paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))',
              paddingLeft: 'calc(1.25rem + env(safe-area-inset-left))',
            }}
          >
            <div className='mb-8 flex items-center justify-between gap-3'>
              <div className='flex min-w-0 items-center gap-3'>
                <div className={MUSIC_DRAWER_BRAND}>
                  <Disc3 className='h-5 w-5' strokeWidth={1.8} />
                </div>
                <div className='min-w-0'>
                  <div className={MUSIC_DRAWER_TITLE}>音乐菜单</div>
                  <div className={MUSIC_DRAWER_SUB}>Music · Reverse Side</div>
                </div>
              </div>
              <button
                type='button'
                onClick={onClose}
                className={MUSIC_ICON_BUTTON}
                aria-label='关闭'
              >
                <X className='h-4 w-4' strokeWidth={2} />
              </button>
            </div>

            <nav className='flex flex-col gap-1'>
              {musicNavItems.map((item) => {
                // 搜索要把当前音源一起带上，其余直接走自己的 href。
                // 别拿「没 href 就兜去排行榜」当兜底——那会把漏填的 href 变成一次
                // 静默的错跳：点"我的歌单"跳到排行榜，人在排行榜页上时就像点了没反应。
                const href =
                  item.key === 'search'
                    ? `${item.href}?source=${currentSource}`
                    : item.href;
                const active =
                  item.key === 'rankings'
                    ? pathname?.startsWith('/music/rankings') ||
                      pathname === '/music'
                    : pathname?.startsWith(`/music/${item.key}`);

                return (
                  <button
                    key={item.key}
                    type='button'
                    onClick={() => navigate(href)}
                    aria-current={active ? 'page' : undefined}
                    data-glass-host={active ? '' : undefined}
                    className={cn(
                      'relative',
                      MUSIC_DRAWER_ITEM,
                      active
                        ? MUSIC_DRAWER_ITEM_ACTIVE
                        : MUSIC_DRAWER_ITEM_IDLE
                    )}
                  >
                    {active && <GlassLayer material='tinted' />}
                    <item.Icon
                      className='relative z-[1] h-4 w-4 shrink-0'
                      strokeWidth={1.9}
                    />
                    <span className={cn('relative z-[1]', MUSIC_DRAWER_LABEL)}>
                      {item.label}
                    </span>
                    {active ? (
                      <span
                        aria-hidden
                        className={cn('relative z-[1]', MUSIC_DRAWER_MARK)}
                      />
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className='mt-auto border-t border-music-edge pt-4 dark:border-music-night-edge'>
              <ApexButton
                tone='surface'
                size='md'
                pull={false}
                onClick={() => navigate('/')}
                icon={<ArrowLeft strokeWidth={1.9} aria-hidden='true' />}
                iconPosition='start'
                className='w-full justify-start'
              >
                返回主页
              </ApexButton>
            </div>
          </m.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
