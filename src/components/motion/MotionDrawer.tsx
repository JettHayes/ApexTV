'use client';

import { AnimatePresence, type PanInfo } from 'motion/react';
import * as m from 'motion/react-m';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import { useDialogFocusTrap } from '@/hooks/useDialogFocusTrap';
import { F1_SPRING, F1_TRANSITIONS } from '@/lib/motion';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export interface MotionDrawerProps {
  open: boolean;
  onClose: () => void;
  position?: 'left' | 'right';
  ariaLabel?: string;
  children: React.ReactNode;
  containerClassName?: string;
  surfaceClassName?: string;
  surfaceStyle?: React.CSSProperties;
  /** 允许水平拖动手势关闭（默认 true） */
  swipeToDismiss?: boolean;
  dismissOffset?: number;
  dismissVelocity?: number;
  portal?: boolean;
  lockBodyScroll?: boolean;
}

export function MotionDrawer({
  open,
  onClose,
  position = 'right',
  ariaLabel,
  children,
  containerClassName,
  surfaceClassName = 'ptv-dialog ptv-dialog-edge rounded-none relative w-full md:w-96 h-full flex flex-col',
  surfaceStyle,
  swipeToDismiss = true,
  dismissOffset = 90,
  dismissVelocity = 450,
  portal = true,
  lockBodyScroll = false,
}: MotionDrawerProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap(open && isClient, dialogRef);

  useEffect(() => {
    if (!open || !isClient) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [open, isClient, onClose]);

  useEffect(() => {
    if (!open || !isClient || !lockBodyScroll) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open, isClient, lockBodyScroll]);

  const isLeft = position === 'left';
  const offscreenX = isLeft ? '-100%' : '100%';

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    const directionalOffset = isLeft ? -info.offset.x : info.offset.x;
    const directionalVelocity = isLeft ? -info.velocity.x : info.velocity.x;
    if (
      directionalOffset > dismissOffset ||
      directionalVelocity > dismissVelocity
    ) {
      onClose();
    }
  };

  const resolvedContainerClass =
    containerClassName ||
    `fixed inset-0 z-[10000] flex items-center ${
      isLeft ? 'justify-start' : 'justify-end'
    }`;

  const content = (
    <AnimatePresence>
      {open && (
        <div key='motion-drawer-root' className={resolvedContainerClass}>
          <m.div
            key='motion-drawer-scrim'
            className='absolute inset-0 ptv-modal-scrim'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onClick={onClose}
            aria-hidden='true'
          />
          <m.div
            key='motion-drawer-surface'
            ref={dialogRef}
            tabIndex={-1}
            role='dialog'
            aria-modal='true'
            aria-label={ariaLabel}
            className={`${surfaceClassName} outline-none`}
            style={{
              paddingTop: 'var(--safe-top, 0px)',
              paddingBottom: 'env(safe-area-inset-bottom)',
              ...(isLeft
                ? { paddingLeft: 'env(safe-area-inset-left)' }
                : { paddingRight: 'env(safe-area-inset-right)' }),
              ...surfaceStyle,
            }}
            initial={{ x: offscreenX }}
            animate={{ x: 0, transition: F1_SPRING.drawer }}
            exit={{ x: offscreenX, transition: F1_TRANSITIONS.modalExit }}
            drag={swipeToDismiss ? 'x' : false}
            dragDirectionLock
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={
              isLeft
                ? { left: 0.4, right: 0.04 }
                : { left: 0.04, right: 0.4 }
            }
            onDragEnd={swipeToDismiss ? handleDragEnd : undefined}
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
