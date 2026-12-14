'use client';

import { useCallback, useSyncExternalStore } from 'react';

/**
 * Tracks whether window.scrollY has passed `threshold` pixels while `enabled`.
 * Uses useSyncExternalStore so React only re-renders when the boolean crosses the threshold.
 * Safe for SSR (server snapshot is always false).
 */
export function useScrolledPast(enabled: boolean, threshold = 28): boolean {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      if (!enabled || typeof window === 'undefined') return () => {};
      window.addEventListener('scroll', onStoreChange, { passive: true });
      return () => window.removeEventListener('scroll', onStoreChange);
    },
    [enabled]
  );

  const getSnapshot = useCallback(() => {
    if (!enabled || typeof window === 'undefined') return false;
    return window.scrollY > threshold;
  }, [enabled, threshold]);

  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
