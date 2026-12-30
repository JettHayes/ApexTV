'use client';

import {
  animate,
  AnimatePresence,
  type PanInfo,
  useMotionValue,
} from 'motion/react';
import * as m from 'motion/react-m';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

import { F1_SPRING, F1_TRANSITIONS } from '@/lib/motion';

import { AnimatedNumber } from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';

import { useDownload } from '@/contexts/DownloadContext';

const BUBBLE_SIZE = 56;
const DRAG_CLICK_THRESHOLD = 5;

interface ViewportBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

let cachedBounds: ViewportBounds | null = null;

interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

let cachedSafeInsets: SafeAreaInsets | null = null;

function readSafeAreaInsets(): SafeAreaInsets {
  if (cachedSafeInsets) return cachedSafeInsets;
  if (typeof document === 'undefined' || !document.body) {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText =
    'position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
    'padding-top:var(--safe-top,0px);' +
    'padding-right:env(safe-area-inset-right,0px);' +
    'padding-bottom:env(safe-area-inset-bottom,0px);' +
    'padding-left:env(safe-area-inset-left,0px);';
  document.body.appendChild(probe);
  const style = window.getComputedStyle(probe);
  cachedSafeInsets = {
    top: Number.parseFloat(style.paddingTop) || 0,
    right: Number.parseFloat(style.paddingRight) || 0,
    bottom: Number.parseFloat(style.paddingBottom) || 0,
    left: Number.parseFloat(style.paddingLeft) || 0,
  };
  document.body.removeChild(probe);
  return cachedSafeInsets;
}

function readSafeBounds(): ViewportBounds {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const insets = readSafeAreaInsets();
  const isMobile = vw < 768;
  const padX = isMobile ? 12 : 20;
  const minX = padX + insets.left;
  const maxX = Math.max(minX, vw - BUBBLE_SIZE - padX - insets.right);
  const minY = 72 + insets.top;
  const bottomPad = (isMobile ? 80 : 24) + insets.bottom;
  const maxY = Math.max(minY, vh - BUBBLE_SIZE - bottomPad);
  if (
    cachedBounds &&
    cachedBounds.minX === minX &&
    cachedBounds.maxX === maxX &&
    cachedBounds.minY === minY &&
    cachedBounds.maxY === maxY
  ) {
    return cachedBounds;
  }
  cachedBounds = { minX, maxX, minY, maxY };
  return cachedBounds;
}

const getServerBoundsSnapshot = (): ViewportBounds | null => null;
const getClientBoundsSnapshot = (): ViewportBounds | null =>
  typeof window === 'undefined' ? null : readSafeBounds();

function subscribeViewportBounds(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const handleViewportChange = () => {
    cachedSafeInsets = null;
    callback();
  };
  const vv = window.visualViewport;
  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('orientationchange', handleViewportChange);
  vv?.addEventListener('resize', handleViewportChange);
  return () => {
    window.removeEventListener('resize', handleViewportChange);
    window.removeEventListener('orientationchange', handleViewportChange);
    vv?.removeEventListener('resize', handleViewportChange);
  };
}

export function DownloadBubble() {
  const { tasks, downloadingCount, setShowDownloadPanel } = useDownload();

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const bounds = useSyncExternalStore(
    subscribeViewportBounds,
    getClientBoundsSnapshot,
    getServerBoundsSnapshot
  );
  const [isDragging, setIsDragging] = useState(false);
  const [snappedSide, setSnappedSide] = useState<'left' | 'right'>('right');
  const snappedSideRef = useRef<'left' | 'right'>('right');
  const initializedRef = useRef(false);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const didDragRef = useRef(false);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const springControlsRef = useRef<{
    x: ReturnType<typeof animate> | null;
    y: ReturnType<typeof animate> | null;
  }>({ x: null, y: null });

  const stopSprings = useCallback(() => {
    springControlsRef.current.x?.stop();
    springControlsRef.current.y?.stop();
    springControlsRef.current.x = null;
    springControlsRef.current.y = null;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initial = readSafeBounds();
    if (!initializedRef.current) {
      x.set(initial.maxX);
      y.set(initial.maxY);
      initializedRef.current = true;
    }

    const handleResize = () => {
      stopSprings();
      const next = readSafeBounds();
      const targetX = snappedSideRef.current === 'left' ? next.minX : next.maxX;
      const targetY = Math.max(next.minY, Math.min(y.get(), next.maxY));
      x.set(targetX);
      y.set(targetY);
    };

    const vv = window.visualViewport;
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    vv?.addEventListener('resize', handleResize);
    return () => {
      stopSprings();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      vv?.removeEventListener('resize', handleResize);
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
      }
    };
  }, [stopSprings, x, y]);

  const handleDragStart = () => {
    stopSprings();
    setIsDragging(true);
  };

  const handleDrag = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (Math.hypot(info.offset.x, info.offset.y) > DRAG_CLICK_THRESHOLD) {
      didDragRef.current = true;
      suppressClickRef.current = true;
    }
  };

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    const dist = Math.hypot(info.offset.x, info.offset.y);
    if (didDragRef.current || dist > DRAG_CLICK_THRESHOLD) {
      didDragRef.current = true;
      suppressClickRef.current = true;
      if (suppressTimerRef.current !== null) {
        window.clearTimeout(suppressTimerRef.current);
      }
      suppressTimerRef.current = window.setTimeout(() => {
        didDragRef.current = false;
        suppressClickRef.current = false;
        suppressTimerRef.current = null;
      }, 250);
    }
    setIsDragging(false);

    const currentBounds = readSafeBounds();
    const midX = (currentBounds.minX + currentBounds.maxX) / 2;
    const projectedX = x.get() + info.velocity.x * 0.08;
    const side: 'left' | 'right' = projectedX < midX ? 'left' : 'right';
    const targetX = side === 'left' ? currentBounds.minX : currentBounds.maxX;
    const targetY = Math.max(
      currentBounds.minY,
      Math.min(y.get(), currentBounds.maxY)
    );

    snappedSideRef.current = side;
    setSnappedSide(side);

    stopSprings();
    springControlsRef.current.x = animate(x, targetX, F1_SPRING.bubble);
    springControlsRef.current.y = animate(y, targetY, F1_SPRING.bubble);
  };

  return (
    <AnimatePresence>
      {bounds && tasks.length > 0 && (
        <m.div
          key='download-bubble'
          className='group fixed left-0 top-0 z-[90]'
          style={{
            x,
            y,
            touchAction: 'none',
          }}
          drag
          dragMomentum={false}
          dragElastic={0.12}
          dragConstraints={{
            left: bounds.minX,
            right: bounds.maxX,
            top: bounds.minY,
            bottom: bounds.maxY,
          }}
          onDragStart={handleDragStart}
          onDrag={handleDrag}
          onDragEnd={handleDragEnd}
          onPointerDown={(e) => {
            pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
            didDragRef.current = false;
            suppressClickRef.current = false;
          }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: F1_TRANSITIONS.modalEnter }}
          exit={{ opacity: 0, transition: F1_TRANSITIONS.modalExit }}
        >
          <m.div
            initial={{ y: 14 }}
            animate={{ y: 0, transition: F1_SPRING.bubble }}
            exit={{ y: 14, transition: F1_TRANSITIONS.modalExit }}
            className='relative'
          >
            <ApexButton
              tone='primary'
              size='lg'
              iconOnly
              pull={false}
              onClick={(e) => {
                const startPos = pointerDownPosRef.current;
                const movedDist = startPos
                  ? Math.hypot(e.clientX - startPos.x, e.clientY - startPos.y)
                  : 0;
                pointerDownPosRef.current = null;
                if (
                  didDragRef.current ||
                  suppressClickRef.current ||
                  movedDist > DRAG_CLICK_THRESHOLD
                ) {
                  e.preventDefault();
                  e.stopPropagation();
                  didDragRef.current = false;
                  suppressClickRef.current = false;
                  if (suppressTimerRef.current !== null) {
                    window.clearTimeout(suppressTimerRef.current);
                    suppressTimerRef.current = null;
                  }
                  return;
                }
                setShowDownloadPanel(true);
              }}
              style={{
                cursor: isDragging ? 'grabbing' : 'grab',
                touchAction: 'none',
              }}
              className='!h-14 !w-14 shadow-lg hover:shadow-xl'
              aria-label={
                downloadingCount > 0
                  ? `${downloadingCount} 个任务下载中，查看下载任务`
                  : '查看下载任务'
              }
              icon={
                <svg
                  className='!size-6'
                  fill='none'
                  stroke='currentColor'
                  viewBox='0 0 24 24'
                  aria-hidden='true'
                >
                  <path
                    strokeLinecap='round'
                    strokeLinejoin='round'
                    strokeWidth='2'
                    d='M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4'
                  />
                </svg>
              }
            />

            {/* 下载中数量徽章 */}
            {downloadingCount > 0 && (
              <div className='pointer-events-none absolute -top-1 -right-1 bg-red-500 text-white text-xs font-bold rounded-full w-6 h-6 flex items-center justify-center motion-safe:animate-pulse'>
                <AnimatedNumber
                  value={Number.isFinite(downloadingCount) ? downloadingCount : 0}
                />
              </div>
            )}

            {/* 悬停提示 */}
            <div
              className={`pointer-events-none absolute bottom-full ${
                snappedSide === 'left' ? 'left-0' : 'right-0'
              } mb-2 invisible opacity-0 transition-opacity duration-150 group-hover:visible group-hover:opacity-100`}
            >
              <div className='bg-gray-900 text-white text-sm rounded-lg py-2 px-3 whitespace-nowrap'>
                {downloadingCount > 0 ? (
                  <>
                    <AnimatedNumber
                      value={
                        Number.isFinite(downloadingCount) ? downloadingCount : 0
                      }
                    />{' '}
                    个任务下载中
                  </>
                ) : (
                  '查看下载任务'
                )}
                <div
                  className={`absolute top-full ${
                    snappedSide === 'left' ? 'left-4' : 'right-4'
                  } w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-gray-900`}
                ></div>
              </div>
            </div>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}
