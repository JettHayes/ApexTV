'use client';

import {
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { smoothScrollBehavior } from '@/lib/motion';

// 实际滚动容器是 document.body，这里同时兼容 documentElement
export const getPageScrollTop = () =>
  document.body.scrollTop || document.documentElement.scrollTop || 0;

export const scrollPageTo = (top: number) => {
  document.body.scrollTop = top;
  document.documentElement.scrollTop = top;
};

// 恢复动作需要在绘制前完成，避免闪现顶部；SSR 下退化为 useEffect
export const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect;

// 读取并消费快照：只在观影返回后恢复一次
export function consumeBrowseSnapshot<T>(
  storageKey: string,
  validate: (parsed: T) => boolean
): T | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(storageKey);
    sessionStorage.removeItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    if (!parsed || !validate(parsed)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveBrowseSnapshot<T extends { scrollTop: number }>(
  storageKey: string,
  snapshot: T | null | undefined,
  canSave: (snapshot: T) => boolean
): void {
  if (!snapshot || !canSave(snapshot)) return;
  try {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({ ...snapshot, scrollTop: getPageScrollTop() })
    );
  } catch {
    // 忽略 sessionStorage 写入失败（如超出配额）
  }
}

export function useInfiniteScrollSentinel({
  targetRef,
  enabled,
  hasMore,
  isLoading,
  onLoadMore,
  rootMargin,
  threshold = 0.1,
}: {
  targetRef: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  hasMore: boolean;
  isLoading: boolean;
  onLoadMore: () => void;
  rootMargin?: string;
  threshold?: number;
}) {
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  useEffect(() => {
    if (!enabled || !targetRef.current) return;

    const options: IntersectionObserverInit =
      rootMargin !== undefined ? { rootMargin, threshold } : { threshold };
    const observer = new IntersectionObserver((entries) => {
      const target = entries[0];
      if (target.isIntersecting && hasMore && !isLoading) {
        onLoadMoreRef.current();
      }
    }, options);

    observer.observe(targetRef.current);

    return () => {
      observer.disconnect();
    };
  }, [targetRef, enabled, hasMore, isLoading, rootMargin, threshold]);
}

export function useBackToTop(threshold = 300) {
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setShowBackToTop(getPageScrollTop() > threshold);
    };

    handleScroll();
    document.body.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      document.body.removeEventListener('scroll', handleScroll);
      window.removeEventListener('scroll', handleScroll);
    };
  }, [threshold]);

  const scrollToTop = useCallback(() => {
    try {
      document.body.scrollTo({ top: 0, behavior: smoothScrollBehavior() });
      document.documentElement.scrollTo({
        top: 0,
        behavior: smoothScrollBehavior(),
      });
    } catch {
      scrollPageTo(0);
    }
  }, []);

  return { showBackToTop, scrollToTop };
}
