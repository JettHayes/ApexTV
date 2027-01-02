'use client';

import { useEffect } from 'react';

export function useFixedBodyScrollLock(
  active: boolean,
  { skipIfFixed = false }: { skipIfFixed?: boolean } = {}
) {
  useEffect(() => {
    if (!active) return;
    const body = document.body;
    if (skipIfFixed && body.style.position === 'fixed') return;

    const { scrollX, scrollY } = window;
    const scrollBarWidth = window.innerWidth - document.documentElement.clientWidth;
    const originalBodyStyle = {
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
      paddingRight: body.style.paddingRight,
      overflow: body.style.overflow,
    };

    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = `-${scrollX}px`;
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
    body.style.paddingRight = `${scrollBarWidth}px`;

    return () => {
      Object.assign(body.style, originalBodyStyle);
      requestAnimationFrame(() => window.scrollTo(scrollX, scrollY));
    };
  }, [active, skipIfFixed]);
}
