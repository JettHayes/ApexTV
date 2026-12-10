import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { smoothScrollBehavior } from '@/lib/motion';

interface ScrollableRowProps {
  children: React.ReactNode;
  scrollDistance?: number;
  bottomPadding?: string;
}

export default function ScrollableRow({
  children,
  scrollDistance = 1000,
  bottomPadding = 'pb-12 sm:pb-14',
}: ScrollableRowProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [showLeftScroll, setShowLeftScroll] = useState(false);
  const [showRightScroll, setShowRightScroll] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const checkScroll = () => {
    if (containerRef.current) {
      const { scrollWidth, clientWidth, scrollLeft } = containerRef.current;

      // 计算是否需要左右滚动按钮
      const threshold = 1; // 容差值，避免浮点误差
      const canScrollRight =
        scrollWidth - (scrollLeft + clientWidth) > threshold;
      const canScrollLeft = scrollLeft > threshold;

      setShowRightScroll(canScrollRight);
      setShowLeftScroll(canScrollLeft);
    }
  };

  useEffect(() => {
    // 多次延迟检查，确保内容已完全渲染
    checkScroll();

    // 监听窗口大小变化
    window.addEventListener('resize', checkScroll);

    // 创建一个 ResizeObserver 来监听容器大小变化
    const resizeObserver = new ResizeObserver(() => {
      // 延迟执行检查
      checkScroll();
    });

    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      window.removeEventListener('resize', checkScroll);
      resizeObserver.disconnect();
    };
  }, [children]); // 依赖 children，当子组件变化时重新检查

  // 添加一个额外的效果来监听子组件的变化
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const observer = new MutationObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(checkScroll, 100);
    });

    observer.observe(container, {
      childList: true,
      subtree: true,
    });

    return () => {
      if (timer) clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  const handleScrollRightClick = () => {
    if (containerRef.current) {
      containerRef.current.scrollBy({
        left: scrollDistance,
        behavior: smoothScrollBehavior(),
      });
    }
  };

  const handleScrollLeftClick = () => {
    if (containerRef.current) {
      containerRef.current.scrollBy({
        left: -scrollDistance,
        behavior: smoothScrollBehavior(),
      });
    }
  };

  const leftArrowVisible = isHovered && showLeftScroll;
  const rightArrowVisible = isHovered && showRightScroll;

  return (
    <div
      className='apex-media-rail relative'
      onMouseEnter={() => {
        setIsHovered(true);
        // 当鼠标进入时重新检查一次
        checkScroll();
      }}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div
        ref={containerRef}
        className={`flex gap-3 sm:gap-4 overflow-x-auto scrollbar-hide py-1.5 sm:py-2 ${bottomPadding} px-1`}
        onScroll={checkScroll}
      >
        {children}
      </div>
      <div
        aria-hidden={!leftArrowVisible}
        className={`hidden sm:flex absolute left-0 top-0 bottom-0 w-14 items-center justify-start pl-1.5 z-20 transition-[opacity,transform] duration-200 ease-[var(--f1-ease-enter)] pointer-events-none ${
          leftArrowVisible
            ? 'opacity-100 translate-x-0'
            : 'opacity-0 -translate-x-1'
        }`}
      >
        <button
          type='button'
          onClick={handleScrollLeftClick}
          aria-label='向左滚动'
          tabIndex={showLeftScroll ? undefined : -1}
          className={`f1-rail-arrow flex h-10 w-10 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95 ${
            leftArrowVisible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <ChevronLeft className='h-5 w-5' />
        </button>
      </div>
      <div
        aria-hidden={!rightArrowVisible}
        className={`hidden sm:flex absolute right-0 top-0 bottom-0 w-14 items-center justify-end pr-1.5 z-20 transition-[opacity,transform] duration-200 ease-[var(--f1-ease-enter)] pointer-events-none ${
          rightArrowVisible
            ? 'opacity-100 translate-x-0'
            : 'opacity-0 translate-x-1'
        }`}
      >
        <button
          type='button'
          onClick={handleScrollRightClick}
          aria-label='向右滚动'
          tabIndex={showRightScroll ? undefined : -1}
          className={`f1-rail-arrow flex h-10 w-10 items-center justify-center rounded-full transition-transform duration-150 hover:scale-105 active:scale-95 ${
            rightArrowVisible ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <ChevronRight className='h-5 w-5' />
        </button>
      </div>
    </div>
  );
}
