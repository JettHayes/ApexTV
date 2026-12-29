'use client';

import * as m from 'motion/react-m';
import React, { useState } from 'react';

import { F1_DUR, F1_EASE, F1_SPRING } from '@/lib/motion';

import { markNoGlassSwap } from './GlassStableSlot';

export interface AnimatedIconBaseProps {
  size?: number;
  className?: string;
  strokeWidth?: number;
}

/**
 * 复制 ↔ 勾号描边图标（单一组件类型，兼容 ApexButton GlassSwap）
 */
export function AnimatedCopyCheckIcon({
  copied,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { copied: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
    >
      <m.g
        initial={false}
        animate={
          copied
            ? { opacity: 0, scale: 0.72 }
            : { opacity: 1, scale: 1 }
        }
        transition={{ duration: F1_DUR.fast, ease: F1_EASE.standard }}
        style={{ transformOrigin: '12px 12px' }}
      >
        <rect width='14' height='14' x='8' y='8' rx='2' ry='2' />
        <path d='M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' />
      </m.g>
      <m.path
        d='M5 12.5 9.5 17 19 7.5'
        initial={false}
        animate={
          copied
            ? { pathLength: 1, opacity: 1 }
            : { pathLength: 0, opacity: 0 }
        }
        transition={{ duration: 0.22, ease: F1_EASE.enter }}
      />
    </m.svg>
  );
}

/**
 * 收藏心形微弹图标（激活时轻微弹跳并填充，克制不浮夸）
 */
export function AnimatedHeartIcon({
  active,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { active: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill={active ? 'currentColor' : 'none'}
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
      initial={false}
      animate={active ? { scale: [1, 1.22, 0.96, 1] } : { scale: 1 }}
      transition={{ duration: 0.28, ease: F1_EASE.enter }}
    >
      <path d='M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z' />
    </m.svg>
  );
}

/**
 * 书签 / 稍后看 / 加入书架图标（激活时书签轻压弹起并描边勾号）
 */
export function AnimatedBookmarkCheckIcon({
  active,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { active: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
      initial={false}
      animate={active ? { scale: [1, 1.14, 1] } : { scale: 1 }}
      transition={{ duration: 0.24, ease: F1_EASE.enter }}
    >
      <path d='m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z' />
      <m.path
        d='m9 10 2 2 4-4'
        initial={false}
        animate={
          active
            ? { pathLength: 1, opacity: 1 }
            : { pathLength: 0, opacity: 0 }
        }
        transition={{ duration: 0.2, ease: F1_EASE.enter }}
      />
    </m.svg>
  );
}

/**
 * 明暗 / 跟随系统主题图标（单一组件类型，切换时平滑旋转变形，不触发 GlassSwap 闪烁）
 */
export function AnimatedThemeIcon({
  theme,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { theme?: string }) {
  const mode =
    theme === 'light' || theme === 'dark' || theme === 'system'
      ? theme
      : 'system';

  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
    >
      {/* Light: Sun */}
      <m.g
        initial={false}
        animate={
          mode === 'light'
            ? { opacity: 1, rotate: 0, scale: 1 }
            : { opacity: 0, rotate: -45, scale: 0.65 }
        }
        transition={F1_SPRING.micro}
        style={{ transformOrigin: '12px 12px' }}
      >
        <circle cx='12' cy='12' r='4' />
        <path d='M12 2v2' />
        <path d='M12 20v2' />
        <path d='m4.93 4.93 1.41 1.41' />
        <path d='m17.66 17.66 1.41 1.41' />
        <path d='M2 12h2' />
        <path d='M20 12h2' />
        <path d='m6.34 17.66-1.41 1.41' />
        <path d='m19.07 4.93-1.41 1.41' />
      </m.g>
      {/* Dark: Moon */}
      <m.g
        initial={false}
        animate={
          mode === 'dark'
            ? { opacity: 1, rotate: 0, scale: 1 }
            : { opacity: 0, rotate: 40, scale: 0.65 }
        }
        transition={F1_SPRING.micro}
        style={{ transformOrigin: '12px 12px' }}
      >
        <path d='M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z' />
      </m.g>
      {/* System: Monitor */}
      <m.g
        initial={false}
        animate={
          mode === 'system'
            ? { opacity: 1, scale: 1 }
            : { opacity: 0, scale: 0.7 }
        }
        transition={F1_SPRING.micro}
        style={{ transformOrigin: '12px 12px' }}
      >
        <rect width='20' height='14' x='2' y='3' rx='2' />
        <line x1='8' x2='16' y1='21' y2='21' />
        <line x1='12' x2='12' y1='17' y2='21' />
      </m.g>
    </m.svg>
  );
}

/**
 * 通知铃铛图标（未读数增加时轻晃一次，平时静止）
 */
export function AnimatedBellIcon({
  count = 0,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { count?: number }) {
  const [ringState, setRingState] = useState({ prev: count, tick: 0 });
  if (count !== ringState.prev) {
    setRingState({
      prev: count,
      tick: count > ringState.prev ? ringState.tick + 1 : ringState.tick,
    });
  }
  const ringTick = ringState.tick;

  return (
    <m.svg
      key={ringTick}
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
      initial={ringTick > 0 ? { rotate: 0 } : false}
      animate={
        ringTick > 0
          ? { rotate: [0, -14, 12, -8, 4, 0] }
          : { rotate: 0 }
      }
      transition={{ duration: 0.45, ease: F1_EASE.enter }}
      style={{ transformOrigin: '12px 4px' }}
    >
      <path d='M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9' />
      <path d='M10.3 21a1.94 1.94 0 0 0 3.4 0' />
    </m.svg>
  );
}

/**
 * 播放 / 暂停形变切换图标
 */
export function AnimatedPlayPauseIcon({
  playing,
  size = 18,
  className,
  fill = true,
}: AnimatedIconBaseProps & { playing: boolean; fill?: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill={fill ? 'currentColor' : 'none'}
      stroke='currentColor'
      strokeWidth={fill ? 1.5 : 2}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
    >
      <m.polygon
        points='7 4 19 12 7 20 7 4'
        initial={false}
        animate={
          playing
            ? { opacity: 0, scale: 0.6, rotate: 18 }
            : { opacity: 1, scale: 1, rotate: 0 }
        }
        transition={{ duration: F1_DUR.fast, ease: F1_EASE.standard }}
        style={{ transformOrigin: '12px 12px' }}
      />
      <m.g
        initial={false}
        animate={
          playing
            ? { opacity: 1, scale: 1, rotate: 0 }
            : { opacity: 0, scale: 0.6, rotate: -18 }
        }
        transition={{ duration: F1_DUR.fast, ease: F1_EASE.standard }}
        style={{ transformOrigin: '12px 12px' }}
      >
        <rect x='6' y='4' width='4' height='16' rx='1' />
        <rect x='14' y='4' width='4' height='16' rx='1' />
      </m.g>
    </m.svg>
  );
}

/**
 * 音乐播放模式图标（顺序循环 / 单曲循环 / 随机播放）
 */
export function AnimatedPlayModeIcon({
  mode,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { mode: string }) {
  const isShuffle = mode === 'shuffle';
  const isSingle = mode === 'single' || mode === 'one';

  return (
    <m.svg
      key={mode}
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
      initial={{ scale: 0.85, opacity: 0.7 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={F1_SPRING.micro}
    >
      {isShuffle ? (
        <>
          <path d='M2 18h1.4c1.3 0 2.5-.6 3.3-1.7l6.1-8.6c.7-1.1 2-1.7 3.3-1.7H22' />
          <path d='m18 2 4 4-4 4' />
          <path d='M2 6h1.9c1.5 0 2.9.9 3.6 2.2' />
          <path d='M22 18h-5.9c-1.3 0-2.6-.7-3.3-1.8l-.5-.8' />
          <path d='m18 14 4 4-4 4' />
        </>
      ) : (
        <>
          <path d='m17 2 4 4-4 4' />
          <path d='M3 11v-1a4 4 0 0 1 4-4h14' />
          <path d='m7 22-4-4 4-4' />
          <path d='M21 13v1a4 4 0 0 1-4 4H3' />
          {isSingle && <path d='M11 10h1v4' />}
        </>
      )}
    </m.svg>
  );
}

/**
 * 音量 / 静音图标（静音斜线描边动画 + 声波渐隐）
 */
export function AnimatedVolumeIcon({
  muted,
  volume = 1,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { muted: boolean; volume?: number }) {
  const isMuted = muted || volume <= 0;
  const showHighWave = !isMuted && volume > 0.5;

  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
    >
      <polygon points='11 5 6 9 2 9 2 15 6 15 11 19 11 5' />
      <m.path
        d='M15.54 8.46a5 5 0 0 1 0 7.07'
        initial={false}
        animate={{ opacity: isMuted ? 0 : 1, x: isMuted ? -2 : 0 }}
        transition={{ duration: F1_DUR.fast, ease: F1_EASE.standard }}
      />
      <m.path
        d='M19.07 4.93a10 10 0 0 1 0 14.14'
        initial={false}
        animate={{ opacity: showHighWave ? 1 : 0, x: showHighWave ? 0 : -3 }}
        transition={{ duration: F1_DUR.fast, ease: F1_EASE.standard }}
      />
      <m.path
        d='m22 9-6 6'
        initial={false}
        animate={
          isMuted
            ? { pathLength: 1, opacity: 1 }
            : { pathLength: 0, opacity: 0 }
        }
        transition={{ duration: 0.18, ease: F1_EASE.enter }}
      />
      <m.path
        d='m16 9 6 6'
        initial={false}
        animate={
          isMuted
            ? { pathLength: 1, opacity: 1 }
            : { pathLength: 0, opacity: 0 }
        }
        transition={{ duration: 0.18, ease: F1_EASE.enter }}
      />
    </m.svg>
  );
}

/**
 * 麦克风 / 静音斜线图标（放映厅语音）
 */
export function AnimatedMicIcon({
  muted,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { muted: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
    >
      <path d='M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z' />
      <path d='M19 10v2a7 7 0 0 1-14 0v-2' />
      <line x1='12' x2='12' y1='19' y2='22' />
      <m.line
        x1='2'
        y1='2'
        x2='22'
        y2='22'
        initial={false}
        animate={
          muted
            ? { pathLength: 1, opacity: 1 }
            : { pathLength: 0, opacity: 0 }
        }
        transition={{ duration: 0.2, ease: F1_EASE.enter }}
      />
    </m.svg>
  );
}

/**
 * 剧场模式 / 侧栏展开收起图标（内竖线顺滑滑动）
 */
export function AnimatedPanelToggleIcon({
  collapsed,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { collapsed: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
    >
      <rect width='18' height='18' x='3' y='3' rx='2' />
      <m.line
        x1='15'
        y1='3'
        x2='15'
        y2='21'
        initial={false}
        animate={{ x: collapsed ? 2.5 : 0 }}
        transition={F1_SPRING.micro}
      />
      <m.path
        d='m8 9 3 3-3 3'
        initial={false}
        animate={{ rotate: collapsed ? 180 : 0 }}
        transition={F1_SPRING.micro}
        style={{ transformOrigin: '9.5px 12px' }}
      />
    </m.svg>
  );
}

/**
 * 刷新旋转图标（支持持续旋转或点击触发单次 360° 旋转）
 */
export function AnimatedRefreshIcon({
  spinning = false,
  triggerKey = 0,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { spinning?: boolean; triggerKey?: number }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
      animate={
        spinning
          ? { rotate: 360 }
          : { rotate: triggerKey * 360 }
      }
      transition={
        spinning
          ? { repeat: Infinity, duration: 0.9, ease: 'linear' }
          : { duration: 0.42, ease: F1_EASE.enter }
      }
    >
      <path d='M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' />
      <path d='M21 3v5h-5' />
      <path d='M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' />
      <path d='M8 16H3v5' />
    </m.svg>
  );
}

/**
 * 排序正序 / 倒序翻转图标
 */
export function AnimatedSortIcon({
  descending,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { descending: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
      initial={false}
      animate={{ scaleY: descending ? -1 : 1 }}
      transition={F1_SPRING.micro}
    >
      <path d='m3 8 4-4 4 4' />
      <path d='M7 4v16' />
      <path d='M11 12h4' />
      <path d='M11 16h7' />
      <path d='M11 20h10' />
    </m.svg>
  );
}

/**
 * AI / 智能优选星芒微脉冲图标
 */
export function AnimatedSparklesIcon({
  active = false,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { active?: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
      animate={
        active
          ? { scale: [1, 1.12, 1], rotate: [0, 8, -4, 0] }
          : { scale: 1, rotate: 0 }
      }
      transition={
        active
          ? { repeat: Infinity, duration: 1.6, ease: 'easeInOut' }
          : { duration: F1_DUR.fast }
      }
    >
      <path d='M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z' />
      <path d='M20 3v4' />
      <path d='M22 5h-4' />
    </m.svg>
  );
}

/**
 * 设置齿轮旋转图标（面板打开时顺滑旋 45°）
 */
export function AnimatedSettingsIcon({
  open = false,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { open?: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
      initial={false}
      animate={{ rotate: open ? 45 : 0 }}
      transition={F1_SPRING.micro}
    >
      <path d='M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z' />
      <circle cx='12' cy='12' r='3' />
    </m.svg>
  );
}

/**
 * 回到顶部上移箭头图标
 */
export function AnimatedArrowUpIcon({
  nudged = false,
  size = 18,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { nudged?: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
      initial={false}
      animate={{ y: nudged ? -2 : 0 }}
      transition={F1_SPRING.micro}
    >
      <path d='m5 12 7-7 7 7' />
      <path d='M12 19V5' />
    </m.svg>
  );
}

/**
 * 旋转展开箭头
 */
export function AnimatedChevronIcon({
  rotated,
  size = 16,
  className,
  strokeWidth = 2,
}: AnimatedIconBaseProps & { rotated: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
      initial={false}
      animate={{ rotate: rotated ? 180 : 0 }}
      transition={{ duration: F1_DUR.base, ease: F1_EASE.standard }}
    >
      <path d='m6 9 6 6 6-6' />
    </m.svg>
  );
}

/**
 * 选中描边勾号
 */
export function AnimatedCheckIcon({
  visible = true,
  size = 14,
  className,
  strokeWidth = 2.25,
}: AnimatedIconBaseProps & { visible?: boolean }) {
  return (
    <m.svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={strokeWidth}
      strokeLinecap='round'
      strokeLinejoin='round'
      className={className}
      aria-hidden='true'
    >
      <m.path
        d='M5 12.5 9.5 17 19 7.5'
        initial={visible ? { pathLength: 0, opacity: 0 } : false}
        animate={
          visible
            ? { pathLength: 1, opacity: 1 }
            : { pathLength: 0, opacity: 0 }
        }
        transition={{ duration: 0.2, ease: F1_EASE.enter }}
      />
    </m.svg>
  );
}

markNoGlassSwap(AnimatedCopyCheckIcon);
markNoGlassSwap(AnimatedHeartIcon);
markNoGlassSwap(AnimatedBookmarkCheckIcon);
markNoGlassSwap(AnimatedThemeIcon);
markNoGlassSwap(AnimatedBellIcon);
markNoGlassSwap(AnimatedPlayPauseIcon);
markNoGlassSwap(AnimatedPlayModeIcon);
markNoGlassSwap(AnimatedVolumeIcon);
markNoGlassSwap(AnimatedMicIcon);
markNoGlassSwap(AnimatedPanelToggleIcon);
markNoGlassSwap(AnimatedRefreshIcon);
markNoGlassSwap(AnimatedSortIcon);
markNoGlassSwap(AnimatedSparklesIcon);
markNoGlassSwap(AnimatedSettingsIcon);
markNoGlassSwap(AnimatedArrowUpIcon);
markNoGlassSwap(AnimatedChevronIcon);
markNoGlassSwap(AnimatedCheckIcon);
