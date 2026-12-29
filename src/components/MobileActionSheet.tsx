'use client';

import { Radio, X } from 'lucide-react';
import { AnimatePresence, type PanInfo, useDragControls } from 'motion/react';
import * as m from 'motion/react-m';
import Image from 'next/image';
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import { F1_SPRING, F1_TRANSITIONS } from '@/lib/motion';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export interface ActionItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  onClick: (e?: React.MouseEvent) => void | Promise<void>;
  color?: 'default' | 'danger' | 'primary';
  disabled?: boolean;
}

interface MobileActionSheetProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  actions: ActionItem[];
  poster?: string;
  sources?: string[]; // 播放源信息
  isAggregate?: boolean; // 是否为聚合内容
  sourceName?: string; // 播放源名称
  directLinkUrl?: string; // 直链播放完整链接
  currentEpisode?: number; // 当前集数
  totalEpisodes?: number; // 总集数
  origin?: 'vod' | 'live';
  onPosterClick?: () => void; // 海报点击回调
  description?: string; // 标题下方描述文案
}

const MobileActionSheet: React.FC<MobileActionSheetProps> = ({
  isOpen,
  onClose,
  title,
  actions,
  poster,
  sources,
  isAggregate,
  sourceName,
  directLinkUrl,
  currentEpisode,
  totalEpisodes,
  origin = 'vod',
  onPosterClick,
  description = '选择操作',
}) => {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );
  const isVisible = mounted && isOpen;
  const dragControls = useDragControls();
  const [isTitleOverflowing, setIsTitleOverflowing] = useState(false);
  const backdropPressStarted = useRef(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const actionsListRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    backdropPressStarted.current = false;
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !mounted) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [isOpen, mounted]);

  // 操作区可滚动：有可用播放源最多显示 4 项，否则最多 6 项
  const hasPlaySources = Boolean(isAggregate && sources && sources.length > 0);
  // 单项 py-4(2rem) + 内容 h-6(1.5rem) = 3.5rem
  const actionsMaxVisible = hasPlaySources ? 4 : 6;
  const actionsMaxHeight = `calc(3.5rem * ${actionsMaxVisible})`;

  // 阻止背景滚动（使用 overflow: hidden 避免 position: fixed 导致的跳滚）
  useEffect(() => {
    if (!isVisible) return;
    const body = document.body;
    const html = document.documentElement;
    const scrollBarWidth = window.innerWidth - html.clientWidth;
    const originalOverflow = body.style.overflow;
    const originalPaddingRight = body.style.paddingRight;

    body.style.overflow = 'hidden';
    if (scrollBarWidth > 0) {
      body.style.paddingRight = `${scrollBarWidth}px`;
    }

    return () => {
      body.style.overflow = originalOverflow;
      body.style.paddingRight = originalPaddingRight;
    };
  }, [isVisible]);

  useEffect(() => {
    const element = titleRef.current;
    if (!element || !isVisible) {
      setIsTitleOverflowing(false);
      return;
    }

    const checkOverflow = () => {
      setIsTitleOverflowing(element.scrollWidth > element.clientWidth + 1);
    };

    checkOverflow();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', checkOverflow);
      return () => window.removeEventListener('resize', checkOverflow);
    }

    const observer = new ResizeObserver(checkOverflow);
    observer.observe(element);

    return () => {
      observer.disconnect();
    };
  }, [isVisible, title]);

  // 操作列表：用非 passive 的 wheel 监听，保证鼠标滚轮可滚动且不穿透到背景
  useEffect(() => {
    if (!isVisible) return;
    const el = actionsListRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      e.stopPropagation();
      const { scrollTop, scrollHeight, clientHeight } = el;
      if (scrollHeight <= clientHeight) {
        e.preventDefault();
        return;
      }
      const maxScrollTop = scrollHeight - clientHeight;
      const next = Math.min(maxScrollTop, Math.max(0, scrollTop + e.deltaY));
      if (next !== scrollTop) {
        el.scrollTop = next;
      }
      e.preventDefault();
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [isVisible, actionsMaxVisible]);

  // ESC键关闭
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isVisible) {
      document.addEventListener('keydown', handleEsc);
      return () => document.removeEventListener('keydown', handleEsc);
    }
  }, [isVisible, onClose]);

  if (!mounted) return null;

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (info.offset.y > 90 || info.velocity.y > 480) {
      onClose();
    }
  };

  const getActionColor = (color: ActionItem['color']) => {
    switch (color) {
      case 'danger':
        return 'text-red-600 dark:text-red-400';
      case 'primary':
        return 'text-green-600 dark:text-green-400';
      default:
        return 'text-gray-700 dark:text-gray-300';
    }
  };

  const getActionHoverColor = (color: ActionItem['color']) => {
    switch (color) {
      case 'danger':
        return 'hover:bg-red-50/50 dark:hover:bg-red-900/10';
      case 'primary':
        return 'hover:bg-green-50/50 dark:hover:bg-green-900/10';
      default:
        return 'hover:bg-gray-50/50 dark:hover:bg-gray-800/20';
    }
  };

  const armBackdropClose = () => {
    backdropPressStarted.current = true;
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    // 菜单打开前那次长按的松手会产生一个“悬空 click”，
    // 这次 click 并不是从遮罩开始按下的，所以不能拿来关闭菜单。
    if (!backdropPressStarted.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    backdropPressStarted.current = false;
    onClose();
  };

  const content = (
    <AnimatePresence>
      {isOpen && (
        <div
          key='mobile-action-sheet-container'
          className="fixed inset-0 z-[9999] flex items-end justify-center"
          style={{
            paddingTop: 'calc(1rem + env(safe-area-inset-top, 0px))',
            paddingLeft: 'env(safe-area-inset-left, 0px)',
            paddingRight: 'env(safe-area-inset-right, 0px)',
          }}
        >
          {/* 背景遮罩 */}
          <m.div
            key='mobile-action-sheet-scrim'
            className="absolute inset-0 ptv-modal-scrim"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onPointerDown={armBackdropClose}
            onTouchStart={armBackdropClose}
            onClick={handleBackdropClick}
            onTouchMove={(e) => {
              // 只阻止滚动，允许其他触摸事件（包括点击）
              e.preventDefault();
            }}
            onWheel={(e) => {
              // 阻止滚轮滚动
              e.preventDefault();
            }}
            style={{
              touchAction: 'none', // 禁用所有触摸操作
            }}
          />

          {/* 操作表单 */}
          <m.div
            key='mobile-action-sheet-surface'
            ref={dialogRef}
            role='dialog'
            aria-modal='true'
            aria-label={`${title}的操作`}
            initial={{ y: '100%' }}
            animate={{ y: 0, transition: F1_SPRING.sheet }}
            exit={{ y: '100%', transition: F1_TRANSITIONS.modalExit }}
            drag='y'
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
            onKeyDown={(event) => {
              if (event.key !== 'Tab') return;
              const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not(:disabled), [tabindex="0"]')).filter((element) => element.offsetParent !== null);
              const first = controls[0];
              const last = controls[controls.length - 1];
              if (event.shiftKey && document.activeElement === first) {
                event.preventDefault();
                last?.focus();
              } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first?.focus();
              }
            }}
            className="ptv-modal-surface ptv-action-sheet relative w-full max-w-lg mx-4 mb-4 rounded-2xl"
            onTouchMove={(e) => {
              // 允许操作表单内部滚动，阻止事件冒泡到外层
              e.stopPropagation();
            }}
            style={{
              marginBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))',
              maxHeight: 'calc(100dvh - 2rem - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px))',
              overflowY: 'auto',
              overscrollBehavior: 'contain',
              touchAction: 'pan-y pinch-zoom',
            }}
          >
            {/* 顶部拖动手柄 */}
            <div
              onPointerDown={(e) => dragControls.start(e)}
              style={{ touchAction: 'none' }}
              className="flex justify-center pt-2.5 pb-1 cursor-grab active:cursor-grabbing select-none"
              aria-hidden='true'
            >
              <span className="h-1 w-9 rounded-full bg-current opacity-25" />
            </div>

            {/* 头部 */}
            <div
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button, [role="button"], a')) {
                  return;
                }
                dragControls.start(e);
              }}
              style={{ touchAction: 'none' }}
              className="flex items-center justify-between px-4 pb-4 pt-2 border-b border-gray-100 dark:border-gray-800 cursor-grab active:cursor-grabbing"
            >
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {poster && (
              <div
                className="relative w-12 h-16 rounded-lg overflow-hidden bg-gray-100 dark:bg-gray-800 flex-shrink-0 cursor-pointer hover:opacity-90 transition-opacity"
                role={onPosterClick ? 'button' : undefined}
                tabIndex={onPosterClick ? 0 : undefined}
                aria-label={onPosterClick ? `查看${title}海报` : undefined}
                onKeyDown={(event) => {
                  if (onPosterClick && (event.key === 'Enter' || event.key === ' ')) {
                    event.preventDefault();
                    onPosterClick();
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onPosterClick?.();
                }}
              >
                <Image
                  src={poster}
                  alt={title}
                  fill
                  className={origin === 'live' ? 'object-contain' : 'object-cover'}
                  loading="lazy"
                />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 mb-1 min-w-0">
                <div className="relative min-w-0 flex-1 group/title">
                  <h3
                    ref={titleRef}
                    className="text-lg font-semibold text-gray-900 dark:text-gray-100 truncate"
                  >
                    {title}
                  </h3>
                  {isTitleOverflowing && (
                    <div className="absolute bottom-full left-1/2 z-10 mb-2 w-max max-w-[min(20rem,calc(100vw-2rem))] -translate-x-1/2 rounded-lg bg-gray-800 px-3 py-2 text-center text-sm text-white shadow-xl opacity-0 invisible transition-[opacity,visibility] duration-200 ease-out whitespace-normal break-words pointer-events-none group-hover/title:opacity-100 group-hover/title:visible dark:bg-gray-900">
                      {title}
                      <div className="absolute top-full left-1/2 h-0 w-0 -translate-x-1/2 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-800 dark:border-t-gray-900"></div>
                    </div>
                  )}
                </div>
                {sourceName && (
                  <span className="flex-shrink-0 text-xs px-2 py-1 border border-gray-300 dark:border-gray-600 rounded text-gray-600 dark:text-gray-400 bg-gray-50 dark:bg-gray-800">
                    {origin === 'live' && (
                      <Radio size={12} className="inline-block text-gray-500 dark:text-gray-400 mr-1.5" />
                    )}
                    {sourceName}
                  </span>
                )}
              </div>
              {directLinkUrl && (
                <p className="mb-2 text-xs text-gray-500 dark:text-gray-400 break-all">
                  {directLinkUrl}
                </p>
              )}
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {description}
              </p>
            </div>
          </div>

          <button
            type='button'
            aria-label='关闭操作面板'
            onClick={onClose}
            className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors duration-150"
          >
            <X size={20} className="text-gray-500 dark:text-gray-400" />
          </button>
        </div>

        {/* 操作列表：有源最多 4 项 / 无源最多 6 项，超出可滑动（支持触控与鼠标滚轮） */}
        <div className="px-4 py-2">
          <div
            ref={actionsListRef}
            className="overflow-y-auto overscroll-contain"
            style={{
              maxHeight: actionsMaxHeight,
              WebkitOverflowScrolling: 'touch',
            }}
            onTouchMove={(e) => {
              // 允许操作列表内部滑动，阻止冒泡到外层遮罩
              e.stopPropagation();
            }}
          >
            {actions.map((action, index) => (
              <div key={action.id}>
                <button
                  type='button'
                  onClick={() => {
                    action.onClick();
                    onClose();
                  }}
                  disabled={action.disabled}
                  className={`
                    w-full flex items-center gap-4 py-4 px-2 transition-[transform,background-color,color,opacity] duration-150 ease-out
                    ${action.disabled
                      ? 'opacity-50 cursor-not-allowed'
                      : `${getActionHoverColor(action.color)} active:scale-[0.98]`
                    }
                  `}
                >
                  {/* 图标 - 使用线条风格 */}
                  <div className="w-6 h-6 flex items-center justify-center flex-shrink-0">
                    <span className={`transition-colors duration-150 ${action.disabled
                      ? 'text-gray-400 dark:text-gray-600'
                      : getActionColor(action.color)
                      }`}>
                      {action.icon}
                    </span>
                  </div>

                  {/* 文字 */}
                  <span className={`
                    text-left font-medium text-base flex-1
                    ${action.disabled
                      ? 'text-gray-400 dark:text-gray-600'
                      : 'text-gray-900 dark:text-gray-100'
                    }
                  `}>
                    {action.label}
                  </span>

                  {/* 播放进度 - 只在播放按钮且有播放记录时显示 */}
                  {action.id === 'play' && currentEpisode && totalEpisodes && (
                    <span className="text-sm text-gray-500 dark:text-gray-400 font-medium">
                      {currentEpisode}/{totalEpisodes}
                    </span>
                  )}


                </button>

                {/* 分割线 - 最后一项不显示 */}
                {index < actions.length - 1 && (
                  <div className="border-b border-gray-100 dark:border-gray-800 ml-10"></div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* 播放源信息展示区域 */}
        {isAggregate && sources && sources.length > 0 && (
          <div className="px-4 py-3 border-t border-gray-100 dark:border-gray-800">
            {/* 标题区域 */}
            <div className="mb-3">
              <h4 className="text-sm font-medium text-gray-900 dark:text-gray-100 mb-1">
                可用播放源
              </h4>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                共 {sources.length} 个播放源
              </p>
            </div>

            {/* 播放源列表 */}
            <div className="max-h-32 overflow-y-auto overscroll-contain">
              <div className="grid grid-cols-2 gap-2">
                {sources.map((source, index) => (
                  <div
                    key={index}
                    className="flex items-center gap-2 py-2 px-3 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/30 dark:bg-gray-800/30"
                  >
                    <div className="w-1 h-1 bg-gray-400 dark:bg-gray-500 rounded-full flex-shrink-0" />
                    <span className="text-xs text-gray-600 dark:text-gray-400 truncate">
                      {source}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );

  // 使用 Portal 将组件渲染到 document.body
  return createPortal(content, document.body);
};

export default MobileActionSheet;
