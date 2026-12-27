/* eslint-disable react-hooks/exhaustive-deps */
'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { GlassTabs } from '@/components/liquid-glass';
import { smoothScrollBehavior } from '@/lib/motion';

const useIsomorphicLayoutEffect =
  typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const GLASS_TABS_MAX_OPTIONS = 6;

interface CapsuleSwitchProps {
  options: { label: string; value: string; icon?: React.ReactNode }[];
  active: string;
  onChange: (value: string) => void;
  className?: string;
  ariaLabel?: string;
}

const ScrollableCapsuleSwitch: React.FC<CapsuleSwitchProps> = ({
  options,
  active,
  onChange,
  className,
  ariaLabel = '切换选项',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const isScrollingRef = useRef(false);
  const scrollTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isDraggingRef = useRef(false);
  const startXRef = useRef(0);
  const scrollLeftRef = useRef(0);
  const hasDraggedRef = useRef(false);
  const [indicatorStyle, setIndicatorStyle] = useState<{
    left: number;
    width: number;
    baseWidth: number;
  }>({ left: 0, width: 0, baseWidth: 0 });
  const [animateIndicator, setAnimateIndicator] = useState(false);

  const activeIndex = options.findIndex((opt) => opt.value === active);
  // 选项集合变化时需要重新定位（如联动切换后默认项回到第 0 个，activeIndex 不变）
  const optionsSignature = options.map((opt) => opt.value).join(',');

  // 更新指示器位置（仅更新位置，不触发滚动）
  const updateIndicatorPosition = (autoScroll = false) => {
    if (
      activeIndex >= 0 &&
      buttonRefs.current[activeIndex] &&
      containerRef.current &&
      scrollContainerRef.current
    ) {
      const button = buttonRefs.current[activeIndex];
      const scrollContainer = scrollContainerRef.current;

      if (button) {
        const buttonOffsetLeft = button.offsetLeft;
        const buttonWidth = button.offsetWidth;

        // 位置未变化时复用旧对象，避免滚动事件触发无效重渲染
        setIndicatorStyle((prev) => {
          const nextBaseWidth = prev.baseWidth > 0 ? prev.baseWidth : buttonWidth;
          if (
            prev.left === buttonOffsetLeft &&
            prev.width === buttonWidth &&
            prev.baseWidth === nextBaseWidth
          ) {
            return prev;
          }
          return {
            left: buttonOffsetLeft,
            width: buttonWidth,
            baseWidth: nextBaseWidth,
          };
        });

        // 只在需要自动滚动时才执行
        if (autoScroll && !isScrollingRef.current) {
          const buttonRect = button.getBoundingClientRect();
          const scrollContainerRect = scrollContainer.getBoundingClientRect();
          const isVisible =
            buttonRect.left >= scrollContainerRect.left &&
            buttonRect.right <= scrollContainerRect.right;

          if (!isVisible) {
            // 将选中项滚动到视图中心
            const scrollToPosition =
              buttonOffsetLeft -
              scrollContainer.offsetWidth / 2 +
              buttonWidth / 2;
            scrollContainer.scrollTo({
              left: scrollToPosition,
              behavior: smoothScrollBehavior(),
            });
          }
        }
      }
    }
  };

  // 使用 layoutEffect 在首帧绘制前同步计算位置，避免首次渲染指示器跳动
  useIsomorphicLayoutEffect(() => {
    updateIndicatorPosition(true);
    const scrollContainer = scrollContainerRef.current;
    const observer =
      typeof ResizeObserver === 'undefined' || !scrollContainer
        ? null
        : new ResizeObserver(() => updateIndicatorPosition(false));
    if (scrollContainer) observer?.observe(scrollContainer);
    return () => {
      observer?.disconnect();
    };
  }, [activeIndex, optionsSignature]);

  // 首帧定位完成后再启用过渡，屏蔽初始渲染跳动
  useEffect(() => {
    if (indicatorStyle.width <= 0 || animateIndicator) return;
    const rafId = window.requestAnimationFrame(() => {
      setAnimateIndicator(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [indicatorStyle.width, animateIndicator]);

  // 监听滚动事件，仅更新指示器位置
  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    const handleScroll = () => {
      // 标记正在滚动
      isScrollingRef.current = true;

      // 清除之前的超时
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }

      // 仅更新指示器位置，不触发自动滚动
      updateIndicatorPosition(false);

      // 滚动结束后重置标记
      scrollTimeoutRef.current = setTimeout(() => {
        isScrollingRef.current = false;
      }, 150);
    };

    scrollContainer.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      scrollContainer.removeEventListener('scroll', handleScroll);
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current);
      }
    };
  }, [activeIndex]);

  // 鼠标拖动功能
  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    const handleMouseDown = (e: MouseEvent) => {
      isDraggingRef.current = true;
      hasDraggedRef.current = false;
      startXRef.current = e.pageX - scrollContainer.offsetLeft;
      scrollLeftRef.current = scrollContainer.scrollLeft;
      scrollContainer.style.cursor = 'grabbing';
      scrollContainer.style.userSelect = 'none';
    };

    const handleMouseLeave = () => {
      isDraggingRef.current = false;
      scrollContainer.style.cursor = 'grab';
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
      scrollContainer.style.cursor = 'grab';
      // 短暂延迟后重置拖动标记，防止点击事件被触发
      setTimeout(() => {
        hasDraggedRef.current = false;
      }, 50);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingRef.current) return;
      e.preventDefault();
      const x = e.pageX - scrollContainer.offsetLeft;
      const walk = (x - startXRef.current) * 1.5; // 调整拖动速度

      // 如果移动距离超过5px，标记为已拖动
      if (Math.abs(walk) > 5) {
        hasDraggedRef.current = true;
      }

      scrollContainer.scrollLeft = scrollLeftRef.current - walk;
    };

    scrollContainer.style.cursor = 'grab';
    scrollContainer.addEventListener('mousedown', handleMouseDown);
    scrollContainer.addEventListener('mouseleave', handleMouseLeave);
    scrollContainer.addEventListener('mouseup', handleMouseUp);
    scrollContainer.addEventListener('mousemove', handleMouseMove);

    return () => {
      scrollContainer.removeEventListener('mousedown', handleMouseDown);
      scrollContainer.removeEventListener('mouseleave', handleMouseLeave);
      scrollContainer.removeEventListener('mouseup', handleMouseUp);
      scrollContainer.removeEventListener('mousemove', handleMouseMove);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      role='group'
      aria-label={ariaLabel}
      className={`apex-segmented relative inline-flex max-w-full p-1 ${
        className || ''
      }`}
    >
      {/* 可滚动容器 */}
      <div
        ref={scrollContainerRef}
        className='relative flex overflow-x-auto scrollbar-hide'
        style={{
          scrollbarWidth: 'none',
          msOverflowStyle: 'none',
        }}
      >
        {/* 滑动的背景指示器：仅使用 GPU transform (translateX + scaleX) 替代 width 过渡 */}
        {indicatorStyle.width > 0 && indicatorStyle.baseWidth > 0 && (
          <div
            className={`apex-segment-indicator absolute left-0 top-0 bottom-0 origin-left pointer-events-none ${
              animateIndicator
                ? 'transition-transform duration-[220ms] ease-[var(--f1-ease-enter)]'
                : 'transition-none'
            }`}
            style={{
              width: `${indicatorStyle.baseWidth}px`,
              transform: `translate3d(${indicatorStyle.left}px, 0, 0) scaleX(${
                indicatorStyle.width / indicatorStyle.baseWidth
              })`,
            }}
          />
        )}

        {options.map((opt, index) => {
          const isActive = active === opt.value;
          return (
            <button
              key={opt.value}
              type='button'
              aria-pressed={isActive}
              ref={(el) => {
                buttonRefs.current[index] = el;
              }}
              onClick={(e) => {
                // 如果正在拖动，阻止点击
                if (hasDraggedRef.current) {
                  e.preventDefault();
                  return;
                }
                onChange(opt.value);
              }}
              className={`relative z-10 flex items-center justify-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs sm:px-4 sm:py-2 sm:text-sm rounded-lg font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap flex-shrink-0 ${
                isActive
                  ? 'font-semibold text-apex-accent'
                  : 'text-apex-muted-on-soft hover:text-apex-text'
              }`}
            >
              {opt.icon && <span className='inline-flex items-center'>{opt.icon}</span>}
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

const GlassCapsuleSwitch: React.FC<CapsuleSwitchProps> = ({
  options,
  active,
  onChange,
  className,
  ariaLabel = '切换选项',
}) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const optionsSignature = options.map((opt) => opt.value).join(',');

  const scrollSelectedIntoView = (behavior: ScrollBehavior) => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    // 仅在内容真实超出可视宽度时调整横向滚动位置
    if (scrollContainer.scrollWidth <= scrollContainer.clientWidth + 1) {
      if (scrollContainer.scrollLeft !== 0) {
        scrollContainer.scrollTo({ left: 0, behavior: 'auto' });
      }
      return;
    }

    const selectedEl =
      scrollContainer.querySelector<HTMLElement>(
        '[role="radio"][aria-checked="true"]'
      ) ??
      (scrollContainer.querySelector<HTMLElement>('[data-glass-highlight]')
        ?.parentElement as HTMLElement | null);

    if (!selectedEl) return;

    const containerRect = scrollContainer.getBoundingClientRect();
    const itemRect = selectedEl.getBoundingClientRect();
    const edgePadding = 8;
    const isFullyVisible =
      itemRect.left >= containerRect.left + edgePadding &&
      itemRect.right <= containerRect.right - edgePadding;

    if (!isFullyVisible) {
      const itemCenter =
        scrollContainer.scrollLeft +
        (itemRect.left - containerRect.left) +
        itemRect.width / 2;
      const maxScrollLeft =
        scrollContainer.scrollWidth - scrollContainer.clientWidth;
      const targetLeft = Math.max(
        0,
        Math.min(maxScrollLeft, itemCenter - scrollContainer.clientWidth / 2)
      );
      scrollContainer.scrollTo({ left: targetLeft, behavior });
    }
  };

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      scrollSelectedIntoView(smoothScrollBehavior());
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [active, optionsSignature]);

  useEffect(() => {
    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    const handleResize = () => {
      scrollSelectedIntoView('auto');
    };

    const observer =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(handleResize);
    observer?.observe(scrollContainer);
    window.addEventListener('resize', handleResize);

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, [active, optionsSignature]);

  return (
    <div
      ref={scrollContainerRef}
      className='inline-flex items-center min-w-0 max-w-[calc(100%+1.5rem)] overflow-x-auto scrollbar-hide px-3 -mx-3 py-3 -my-3'
      style={{
        scrollbarWidth: 'none',
        msOverflowStyle: 'none',
      }}
    >
      <GlassTabs
        size='sm'
        aria-label={ariaLabel}
        value={active}
        onValueChange={onChange}
        options={options}
        className={className ? `shrink-0 ${className}` : 'shrink-0'}
      />
    </div>
  );
};

const CapsuleSwitch: React.FC<CapsuleSwitchProps> = ({
  options,
  active,
  onChange,
  className,
  ariaLabel = '切换选项',
}) => {
  if (options.length <= GLASS_TABS_MAX_OPTIONS) {
    return (
      <GlassCapsuleSwitch
        options={options}
        active={active}
        onChange={onChange}
        className={className}
        ariaLabel={ariaLabel}
      />
    );
  }

  return (
    <ScrollableCapsuleSwitch
      options={options}
      active={active}
      onChange={onChange}
      className={className}
      ariaLabel={ariaLabel}
    />
  );
};

export default CapsuleSwitch;
