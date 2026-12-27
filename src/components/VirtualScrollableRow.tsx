'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApexButton } from '@/components/ui/ApexButton';
import { smoothScrollBehavior } from '@/lib/motion';

interface VirtualScrollableRowProps {
  children: React.ReactNode[];
  maxVisible?: number; // 最大可见数量
  className?: string; // 额外的 CSS 类名
}

export default function VirtualScrollableRow({
  children,
  maxVisible = 30, // 默认最多显示 30 个项目
  className = '',
}: VirtualScrollableRowProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [showLeftScroll, setShowLeftScroll] = useState(false);
  const [showRightScroll, setShowRightScroll] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isKeyboardFocused, setIsKeyboardFocused] = useState(false);
  const [visibleRange, setVisibleRange] = useState({ start: 0, end: maxVisible });

  const strideRef = useRef(208);
  const [{ stride, gap }, setMetrics] = useState({ stride: 208, gap: 0 });

  // Scroll bookkeeping follows the measured card width, including responsive layouts.
  const checkScroll = useCallback(() => {
    if (!containerRef.current) return;

    const { scrollLeft, scrollWidth, clientWidth } = containerRef.current;
    const canScrollLeft = scrollLeft > 0;
    const canScrollRight = scrollLeft + clientWidth < scrollWidth - 10;

    setShowLeftScroll(canScrollLeft);
    setShowRightScroll(canScrollRight);

    // 计算可见范围（基于滚动位置）
    const itemWidth = strideRef.current;
    const scrolledItems = Math.max(0, Math.min(children.length, Math.floor(scrollLeft / itemWidth)));
    const visibleItems = Math.ceil(clientWidth / itemWidth);

    // 扩展渲染范围（当前可见 + 前后缓冲）
    const bufferSize = 5;
    const newStart = Math.max(0, scrolledItems - bufferSize);
    const newEnd = Math.min(children.length, scrolledItems + visibleItems + bufferSize);

    setVisibleRange((previous) => previous.start === newStart && previous.end === newEnd ? previous : { start: newStart, end: newEnd });
  }, [children.length]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const measure = () => {
      const card = Array.from(container.children).find((child) => !child.hasAttribute('data-virtual-spacer')) as HTMLElement | undefined;
      if (card) {
        const gap = Number.parseFloat(window.getComputedStyle(container).columnGap) || 0;
        const stride = card.getBoundingClientRect().width + gap;
        if (stride > gap) {
          strideRef.current = stride;
          setMetrics((prev) => prev.stride === stride && prev.gap === gap ? prev : { stride, gap });
        }
      }
      checkScroll();
    };
    const frame = window.requestAnimationFrame(measure);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(container);
    container.addEventListener('scroll', checkScroll, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      window.cancelAnimationFrame(frame);
      observer?.disconnect();
      container.removeEventListener('scroll', checkScroll);
      window.removeEventListener('resize', measure);
    };
  }, [checkScroll]);

  const scrollLeft = () => {
    if (containerRef.current) {
      containerRef.current.scrollBy({
        left: -400,
        behavior: smoothScrollBehavior(),
      });
    }
  };

  const scrollRight = () => {
    if (containerRef.current) {
      containerRef.current.scrollBy({
        left: 400,
        behavior: smoothScrollBehavior(),
      });
    }
  };

  // 渲染可见项目
  const visibleChildren = children.slice(visibleRange.start, visibleRange.end);
  const revealArrows = isHovered || isKeyboardFocused;
  const leftArrowVisible = revealArrows && showLeftScroll;
  const rightArrowVisible = revealArrows && showRightScroll;

  return (
    <div
      className='relative'
      onPointerEnter={(event) => {
        if (event.pointerType !== 'mouse') return;
        setIsHovered(true);
        checkScroll();
      }}
      onPointerLeave={() => setIsHovered(false)}
      onPointerDownCapture={() => setIsKeyboardFocused(false)}
      onFocusCapture={(event) => setIsKeyboardFocused(event.target.matches(':focus-visible'))}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setIsKeyboardFocused(false);
      }}
    >
      {/* 左侧滚动按钮（父层 pointer-events-none 防止遮挡卡片点击） */}
      <div
        aria-hidden={!showLeftScroll}
        className={`apex-rail-control hidden sm:flex absolute left-0 top-0 bottom-0 w-14 items-center justify-start pl-1.5 z-20 transition-[opacity,transform] duration-200 ease-[var(--f1-ease-enter)] pointer-events-none ${
          leftArrowVisible ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-1'
        }`}
      >
        <ApexButton
          tone='surface'
          iconOnly
          size='md'
          pull={false}
          onClick={scrollLeft}
          aria-label='向左滚动'
          tabIndex={showLeftScroll ? undefined : -1}
          icon={<ChevronLeft aria-hidden='true' />}
          className={leftArrowVisible ? 'pointer-events-auto' : 'pointer-events-none'}
        />
      </div>

      {/* 滚动容器 */}
      <div
        ref={containerRef}
        className={`apex-virtual-track flex gap-3 sm:gap-4 overflow-x-auto scrollbar-hide ${className}`}
        style={{ paddingTop: '20px', paddingBottom: '20px', marginTop: '-20px', marginBottom: '-20px' }}
      >
        {/* 左侧占位符（用于保持滚动位置） */}
        {visibleRange.start > 0 && (
          <div data-virtual-spacer style={{ minWidth: Math.max(0, visibleRange.start * stride - gap), flexShrink: 0 }} />
        )}

        {/* 渲染可见项目 */}
        {visibleChildren}

        {/* 右侧占位符 */}
        {visibleRange.end < children.length && (
          <div data-virtual-spacer style={{ minWidth: Math.max(0, (children.length - visibleRange.end) * stride - gap), flexShrink: 0 }} />
        )}
      </div>

      {/* 右侧滚动按钮 */}
      <div
        aria-hidden={!showRightScroll}
        className={`apex-rail-control hidden sm:flex absolute right-0 top-0 bottom-0 w-14 items-center justify-end pr-1.5 z-20 transition-[opacity,transform] duration-200 ease-[var(--f1-ease-enter)] pointer-events-none ${
          rightArrowVisible ? 'opacity-100 translate-x-0' : 'opacity-0 translate-x-1'
        }`}
      >
        <ApexButton
          tone='surface'
          iconOnly
          size='md'
          pull={false}
          onClick={scrollRight}
          aria-label='向右滚动'
          tabIndex={showRightScroll ? undefined : -1}
          icon={<ChevronRight aria-hidden='true' />}
          className={rightArrowVisible ? 'pointer-events-auto' : 'pointer-events-none'}
        />
      </div>
    </div>
  );
}
