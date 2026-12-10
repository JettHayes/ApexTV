'use client';

import { CheckCircle, Info, X, XCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { motionDuration } from '@/lib/motion';

export interface ToastProps {
  message: string;
  type?: 'success' | 'error' | 'info';
  duration?: number;
  onClose?: () => void;
}

export default function Toast({ message, type = 'info', duration = 3000, onClose }: ToastProps) {
  const [isVisible, setIsVisible] = useState(false);
  const autoCloseTimerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const clearTimers = useCallback(() => {
    if (autoCloseTimerRef.current !== null) {
      window.clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  }, []);

  const triggerClose = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    clearTimers();
    setIsVisible(false);

    const exitMs = motionDuration(160);
    if (exitMs <= 0) {
      onCloseRef.current?.();
      return;
    }

    exitTimerRef.current = window.setTimeout(() => {
      exitTimerRef.current = null;
      onCloseRef.current?.();
    }, exitMs);
  }, [clearTimers]);

  // 挂载后双 rAF 触发入场动画，减动效模式下直接显示
  useEffect(() => {
    if (motionDuration(200) <= 0) {
      setIsVisible(true);
      return;
    }
    let frame1 = 0;
    let frame2 = 0;
    frame1 = requestAnimationFrame(() => {
      frame2 = requestAnimationFrame(() => setIsVisible(true));
    });
    return () => {
      cancelAnimationFrame(frame1);
      cancelAnimationFrame(frame2);
    };
  }, []);

  useEffect(() => {
    closingRef.current = false;
    clearTimers();
    autoCloseTimerRef.current = window.setTimeout(triggerClose, duration);
    return clearTimers;
  }, [duration, message, type, clearTimers, triggerClose]);

  const icons = {
    success: <CheckCircle className='w-5 h-5' />,
    error: <XCircle className='w-5 h-5' />,
    info: <Info className='w-5 h-5' />,
  };

  const colors = {
    success: 'bg-green-500/90',
    error: 'bg-red-500/90',
    info: 'bg-blue-500/90',
  };

  return (
    <div
      className={`fixed top-20 left-1/2 -translate-x-1/2 z-[9999] transition-[opacity,transform] motion-reduce:transition-none ${
        isVisible
          ? 'opacity-100 translate-y-0 scale-100 duration-[200ms] ease-[cubic-bezier(0.16,1,0.3,1)]'
          : 'opacity-0 -translate-y-2 scale-[0.98] duration-[160ms] ease-[cubic-bezier(0.4,0,1,1)] pointer-events-none'
      }`}
    >
      <div className={`${colors[type]} text-white px-6 py-3 rounded-lg shadow-lg flex items-start gap-3 min-w-[300px] max-w-[min(90vw,560px)]`}>
        <div className='flex-shrink-0'>{icons[type]}</div>
        <div className='flex-1 text-sm font-medium whitespace-pre-wrap break-words'>{message}</div>
        <button
          onClick={triggerClose}
          className='flex-shrink-0 hover:bg-white/20 rounded p-1 transition-colors'
        >
          <X className='w-4 h-4' />
        </button>
      </div>
    </div>
  );
}
