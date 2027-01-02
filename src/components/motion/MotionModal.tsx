'use client';

import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import React, { useRef } from 'react';
import { createPortal } from 'react-dom';

import { useBodyOverflowLock, useEscapeKey } from '@/hooks/useDialogEffects';
import { useDialogFocusTrap } from '@/hooks/useDialogFocusTrap';
import { useHydrated } from '@/hooks/useHydrated';
import { F1_TRANSITIONS } from '@/lib/motion';

export interface MotionModalProps {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  children: React.ReactNode;
  containerClassName?: string;
  surfaceClassName?: string;
  surfaceStyle?: React.CSSProperties;
  portal?: boolean;
  lockBodyScroll?: boolean;
}

/**
 * 桌面端对话框动画容器：仅动画 opacity + 轻微 y 位移（不使用 scale），
 * 避免内部 ApexButton 等 liquid-glass 组件的折射几何在动画中错位。
 */
export function MotionModal({
  open,
  onClose,
  ariaLabel,
  children,
  containerClassName = 'fixed inset-0 z-[9999] flex items-center justify-center p-4',
  surfaceClassName = 'ptv-modal-surface relative w-full max-w-2xl rounded-2xl',
  surfaceStyle,
  portal = true,
  lockBodyScroll = true,
}: MotionModalProps) {
  const isClient = useHydrated();
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap(open && isClient, dialogRef);

  useEscapeKey(open && isClient, onClose);
  useBodyOverflowLock(open && isClient && lockBodyScroll);

  const content = (
    <AnimatePresence>
      {open && (
        <div key='motion-modal-root' className={containerClassName}>
          <m.div
            key='motion-modal-scrim'
            className='absolute inset-0 ptv-modal-scrim'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onClick={onClose}
            aria-hidden='true'
          />
          <m.div
            key='motion-modal-surface'
            ref={dialogRef}
            tabIndex={-1}
            role='dialog'
            aria-modal='true'
            aria-label={ariaLabel}
            className={`${surfaceClassName} outline-none`}
            style={surfaceStyle}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
            exit={{ opacity: 0, y: 8, transition: F1_TRANSITIONS.modalExit }}
          >
            {children}
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (!isClient) return null;
  return portal ? createPortal(content, document.body) : content;
}
