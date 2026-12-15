import type { CSSProperties } from 'react';

interface FilterPopoverOptions {
  width: number;
  tabletWidth?: number;
  desktopMaxWidth?: number;
  gap?: number;
  maxHeight?: number;
  heightRatio?: number;
}

/** Portal 中的 fixed 筛选面板使用布局视口坐标，同时避开软键盘和页面导航。 */
export function getFilterPopoverStyle(
  trigger: HTMLElement,
  { width, tabletWidth, desktopMaxWidth, gap = 6, maxHeight = 440, heightRatio = 0.5 }: FilterPopoverOptions
): CSSProperties {
  const rect = trigger.getBoundingClientRect();
  const viewport = window.visualViewport;
  const viewWidth = viewport?.width ?? window.innerWidth;
  const viewHeight = viewport?.height ?? window.innerHeight;
  const viewLeft = viewport?.offsetLeft ?? 0;
  const viewTop = viewport?.offsetTop ?? 0;
  const page = trigger.closest('.ptv-page');
  const content = trigger.closest('.f1-search-page, .f1-catalog-page, .f1-private-library');
  const padding = content && window.getComputedStyle(content);
  const leftEdge = viewLeft + Math.max(16, parseFloat(padding?.paddingLeft || '0'));
  const rightEdge = viewLeft + viewWidth - Math.max(16, parseFloat(padding?.paddingRight || '0'));
  const compact = viewWidth < 1280 || window.matchMedia('(pointer: coarse), (hover: none)').matches;
  const preferred = compact && tabletWidth && viewWidth >= 640 ? tabletWidth : width;
  const panelWidth = Math.min(Math.max(rect.width, preferred), Math.max(0, rightEdge - leftEdge));
  const left = Math.max(leftEdge, Math.min(rect.left, rightEdge - panelWidth));

  const header = page?.querySelector(window.innerWidth < 768 ? '.ptv-mobile-header' : '.f1-site-header');
  const nav = page?.querySelector('.ptv-mobile-nav')?.getBoundingClientRect();
  const topEdge = Math.max(viewTop + 12, (header?.getBoundingClientRect().bottom ?? 0) + 4);
  const bottomEdge = Math.min(viewTop + viewHeight - 12, nav?.height ? nav.top - 4 : Infinity);
  const belowStart = Math.max(topEdge, rect.bottom + gap);
  const aboveEnd = Math.min(bottomEdge, rect.top - gap);
  const below = Math.max(0, bottomEdge - belowStart);
  const above = Math.max(0, aboveEnd - topEdge);
  const limit = Math.min(viewHeight * heightRatio, maxHeight);
  const opensAbove = below < Math.min(limit, above);

  return {
    left,
    ...(desktopMaxWidth && !compact
      ? { minWidth: panelWidth, maxWidth: Math.min(desktopMaxWidth, rightEdge - left) }
      : { width: panelWidth }),
    ...(opensAbove ? { bottom: window.innerHeight - aboveEnd } : { top: belowStart }),
    maxHeight: Math.min(limit, opensAbove ? above : below),
  };
}
