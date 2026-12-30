'use client';

import {
  AnimatePresence,
  type PanInfo,
  useDragControls,
} from 'motion/react';
import * as m from 'motion/react-m';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import { useDialogFocusTrap } from '@/hooks/useDialogFocusTrap';
import { F1_SPRING, F1_TRANSITIONS } from '@/lib/motion';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export interface MotionSheetProps {
  open: boolean;
  onClose: () => void;
  ariaLabel?: string;
  children: React.ReactNode;
  /** 外层容器附加类（默认 fixed inset-0 z-[9999] flex items-end justify-center） */
  containerClassName?: string;
  /** 面板表面附加类（默认自动附带 ptv-modal-surface） */
  surfaceClassName?: string;
  /** 面板附加 style */
  surfaceStyle?: React.CSSProperties;
  /** 是否显示顶部内置拖动手柄（默认 true） */
  showHandle?: boolean;
  /** 自定义手柄区内容（如果传入则替代内置横条，绑定 dragControls） */
  dragHeader?: React.ReactNode;
  /** 拖动关闭的位移阈值（px，默认 100） */
  dismissOffset?: number;
  /** 拖动关闭的速度阈值（px/s，默认 500） */
  dismissVelocity?: number;
  /** 是否启用 Portal 到 document.body（默认 true） */
  portal?: boolean;
  /** 点击遮罩前必须先在遮罩按下（用于避免长按松手产生的悬空 click） */
  guardBackdropClick?: boolean;
  /** 是否锁定 body 滚动（默认 true） */
  lockBodyScroll?: boolean;
}

export function MotionSheet({
  open,
  onClose,
  ariaLabel,
  children,
  containerClassName = 'fixed inset-0 z-[9999] flex items-end justify-center',
  surfaceClassName = 'relative w-full max-w-lg rounded-t-2xl',
  surfaceStyle,
  showHandle = true,
  dragHeader,
  dismissOffset = 100,
  dismissVelocity = 500,
  portal = true,
  guardBackdropClick = false,
  lockBodyScroll = true,
}: MotionSheetProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );
  const dragControls = useDragControls();
  const backdropPressStarted = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap(open && isClient, dialogRef);

  useEffect(() => {
    backdropPressStarted.current = false;
  }, [open]);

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
    const body = document.body;
    const html = document.documentElement;
    const scrollBarWidth = window.innerWidth - html.clientWidth;
    const originalOverflow = body.style.overflow;
    const originalPaddingRight = body.style.paddingRight;

    body.style.overflow = 'hidden';
    if (scrollBarWidth > 0) {
      body.style.paddingRight = `${scrollBarWidth}px`;
    }

    return () => {
      body.style.overflow = originalOverflow;
      body.style.paddingRight = originalPaddingRight;
    };
  }, [open, isClient, lockBodyScroll]);

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    if (info.offset.y > dismissOffset || info.velocity.y > dismissVelocity) {
      onClose();
    }
  };

  const handleBackdropClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (guardBackdropClick && !backdropPressStarted.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    backdropPressStarted.current = false;
    onClose();
  };

  const content = (
    <AnimatePresence>
      {open && (
        <div key='motion-sheet-root' className={containerClassName}>
          <m.div
            key='motion-sheet-scrim'
            className='absolute inset-0 ptv-modal-scrim'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onPointerDown={() => {
              backdropPressStarted.current = true;
            }}
            onTouchStart={() => {
              backdropPressStarted.current = true;
            }}
            onClick={handleBackdropClick}
            aria-hidden='true'
            style={{ touchAction: 'none' }}
          />
          <m.div
            key='motion-sheet-surface'
            ref={dialogRef}
            tabIndex={-1}
            role='dialog'
            aria-modal='true'
            aria-label={ariaLabel}
            className={`ptv-modal-surface outline-none ${surfaceClassName}`}
            style={{
              overscrollBehavior: 'contain',
              paddingBottom: 'env(safe-area-inset-bottom)',
              paddingLeft: 'env(safe-area-inset-left)',
              paddingRight: 'env(safe-area-inset-right)',
              ...surfaceStyle,
            }}
            initial={{ y: '100%' }}
            animate={{ y: 0, transition: F1_SPRING.sheet }}
            exit={{ y: '100%', transition: F1_TRANSITIONS.modalExit }}
            drag='y'
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0.04, bottom: 0.45 }}
            onDragEnd={handleDragEnd}
          >
            {dragHeader ? (
              <div
                onPointerDown={(e) => dragControls.start(e)}
                style={{ touchAction: 'none' }}
              >
                {dragHeader}
              </div>
            ) : showHandle ? (
              <div
                onPointerDown={(e) => dragControls.start(e)}
                style={{ touchAction: 'none' }}
                className='flex justify-center pt-2.5 pb-1.5 cursor-grab active:cursor-grabbing select-none'
                aria-hidden='true'
              >
                <span className='h-1 w-9 rounded-full bg-current opacity-25' />
              </div>
            ) : null}
            {children}
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (!isClient) return null;
  return portal ? createPortal(content, document.body) : content;
}
