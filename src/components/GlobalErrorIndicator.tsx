'use client';

import { useEffect, useState } from 'react';

import { usePresence } from '@/hooks/usePresence';
import { normalizeAppError, reportAppError, type AppErrorInfo } from '@/lib/app-error';

import ErrorNotice from './ErrorNotice';

export function GlobalErrorIndicator() {
  const [error, setError] = useState<AppErrorInfo | null>(null);
  const [open, setOpen] = useState(false);
  const { mounted, closing } = usePresence(open, 150);

  useEffect(() => {
    const show = (cause: unknown, context: string) => {
      const info = reportAppError(cause, context);
      if (!info.cancelled) {
        setError(info);
        setOpen(true);
      }
    };
    const custom = (event: Event) => {
      const detail = (event as CustomEvent).detail || {};
      show(detail.error || detail.message, detail.context || '数据操作');
    };
    const runtime = (event: ErrorEvent) => {
      if (
        !event.message ||
        /^(?:chrome|moz|edge)-extension:/i.test(event.filename || '') ||
        /^ResizeObserver loop (?:completed with undelivered notifications|limit exceeded)/i.test(
          event.message
        )
      ) {
        return;
      }
      show(event.error || { code: 'CLIENT_RUNTIME_ERROR', message: event.message }, '页面运行');
    };
    const rejected = (event: PromiseRejectionEvent) => show(event.reason, '异步操作');
    window.addEventListener('globalError', custom);
    window.addEventListener('error', runtime);
    window.addEventListener('unhandledrejection', rejected);
    return () => {
      window.removeEventListener('globalError', custom);
      window.removeEventListener('error', runtime);
      window.removeEventListener('unhandledrejection', rejected);
    };
  }, []);

  if (!mounted || !error) return null;
  return (
    <aside
      className='apex-global-error'
      data-closing={closing ? 'true' : undefined}
      aria-label='错误通知'
    >
      <ErrorNotice
        error={error}
        context={error.context}
        onDismiss={() => setOpen(false)}
      />
    </aside>
  );
}

export function triggerGlobalError(error: unknown, context = '数据操作') {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('globalError', {
        detail: { error: normalizeAppError(error, context), context },
      })
    );
  }
}
