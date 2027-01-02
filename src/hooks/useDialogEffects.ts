'use client';

import { useEffect } from 'react';

export function useEscapeKey(active: boolean, onClose: () => void) {
  useEffect(() => {
    if (!active) return;
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [active, onClose]);
}

export function useBodyOverflowLock(
  active: boolean,
  { compensateScrollbar = false }: { compensateScrollbar?: boolean } = {}
) {
  useEffect(() => {
    if (!active) return;
    const { style } = document.body;
    const { overflow, paddingRight } = style;
    const width = compensateScrollbar
      ? window.innerWidth - document.documentElement.clientWidth
      : 0;

    style.overflow = 'hidden';
    if (width > 0) style.paddingRight = `${width}px`;

    return () => {
      style.overflow = overflow;
      if (compensateScrollbar) style.paddingRight = paddingRight;
    };
  }, [active, compensateScrollbar]);
}
