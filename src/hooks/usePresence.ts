'use client';

import { useEffect, useRef, useState } from 'react';

import { motionDuration } from '@/lib/motion';

export interface PresenceState {
  /** 是否保留在 DOM 中（打开中或退场动画期间为 true） */
  mounted: boolean;
  /** 是否正在执行退场动画 */
  closing: boolean;
}

/**
 * 轻量延迟卸载 Hook：为条件渲染的弹窗、抽屉、下拉浮层提供对称的 GPU 退场动画，
 * 并在用户开启 prefers-reduced-motion 时零延迟卸载。
 */
export function usePresence(open: boolean, exitMs = 150): PresenceState {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }

    if (!mounted) {
      setClosing(false);
      return;
    }

    const duration = motionDuration(exitMs);
    if (duration <= 0) {
      setMounted(false);
      setClosing(false);
      return;
    }

    setClosing(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setMounted(false);
      setClosing(false);
    }, duration);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [open, exitMs, mounted]);

  return { mounted: open || mounted, closing: !open && closing };
}
