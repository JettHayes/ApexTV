'use client';

import { useEffect, useRef } from 'react';

import { toast as glassToast } from '@/components/liquid-glass/glass-toast';

export interface ToastProps {
  message: string;
  type?: 'success' | 'error' | 'info';
  duration?: number;
  onClose?: () => void;
}

const DEFAULT_TOAST_DURATION: Record<NonNullable<ToastProps['type']>, number> = {
  success: 2200,
  info: 2600,
  error: Infinity,
};

export default function Toast({
  message,
  type = 'info',
  duration,
  onClose,
}: ToastProps) {
  const effectiveDuration = duration ?? DEFAULT_TOAST_DURATION[type];
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    let cleanedUp = false;
    let closed = false;

    const notifyClose = () => {
      if (cleanedUp || closed) return;
      closed = true;
      onCloseRef.current?.();
    };

    const show =
      type === 'success'
        ? glassToast.success
        : type === 'error'
          ? glassToast.error
          : glassToast.info;

    const lines = message.split('\n');
    const title = lines[0] || message;
    const description =
      lines.length > 1 ? lines.slice(1).join('\n').trim() : undefined;

    const id = show(title, {
      description: description || undefined,
      duration: effectiveDuration,
      onDismiss: notifyClose,
    });

    return () => {
      cleanedUp = true;
      glassToast.dismiss(id);
    };
  }, [message, type, effectiveDuration]);

  return null;
}
