'use client';

import { useCallback } from 'react';

/** 只调整挂载中的浮层，避免软键盘和浏览器工具栏遮住操作区。 */
export function useOverlayViewport(active = true) {
  return useCallback((element: HTMLDivElement | null) => {
    if (!active || !element) return;
    const viewport = window.visualViewport;
    if (!viewport) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      // 捏合缩放时保留浏览器原生平移，不让面板追着视口移动。
      if (viewport.scale !== 1) return;
      element.style.setProperty('--overlay-top', viewport.offsetTop + 'px');
      element.style.setProperty('--overlay-height', viewport.height + 'px');
      element.toggleAttribute('data-compact-height', viewport.height <= 500);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);
    return () => {
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      cancelAnimationFrame(frame);
      element.style.removeProperty('--overlay-top');
      element.style.removeProperty('--overlay-height');
      element.removeAttribute('data-compact-height');
    };
  }, [active]);
}
