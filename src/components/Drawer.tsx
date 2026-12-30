'use client';

import { X } from 'lucide-react';
import { AnimatePresence, type PanInfo, useDragControls } from 'motion/react';
import * as m from 'motion/react-m';
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import { useDialogFocusTrap } from '@/hooks/useDialogFocusTrap';
import { F1_SPRING, F1_TRANSITIONS } from '@/lib/motion';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  position?: 'left' | 'right';
  width?: string;
}

export default function Drawer({
  isOpen,
  onClose,
  title,
  children,
  position = 'right',
  width = 'w-full md:w-96',
}: DrawerProps) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );
  const dragControls = useDragControls();
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap(isOpen && mounted, dialogRef);

  useEffect(() => {
    if (!isOpen || !mounted) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [isOpen, mounted, onClose]);

  if (!mounted) return null;

  const isLeft = position === 'left';
  const offscreenX = isLeft ? '-100%' : '100%';

  const handleDragEnd = (
    _event: MouseEvent | TouchEvent | PointerEvent,
    info: PanInfo
  ) => {
    const directionalOffset = isLeft ? -info.offset.x : info.offset.x;
    const directionalVelocity = isLeft ? -info.velocity.x : info.velocity.x;
    if (directionalOffset > 90 || directionalVelocity > 450) {
      onClose();
    }
  };

  const content = (
    <AnimatePresence>
      {isOpen && (
        <div
          key='drawer-container'
          className={`fixed inset-0 z-[10000] flex items-center ${
            isLeft ? 'justify-start' : 'justify-end'
          }`}
        >
          <m.div
            key='drawer-scrim'
            className='absolute inset-0 ptv-modal-scrim'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onClick={onClose}
            aria-hidden='true'
          />
          <m.div
            key='drawer-surface'
            ref={dialogRef}
            tabIndex={-1}
            role='dialog'
            aria-modal='true'
            aria-label={title}
            className={`ptv-dialog ptv-dialog-edge rounded-none relative ${width} h-full flex flex-col outline-none`}
            style={{
              paddingLeft: isLeft ? 'env(safe-area-inset-left)' : undefined,
              paddingRight: isLeft ? undefined : 'env(safe-area-inset-right)',
            }}
            initial={{ x: offscreenX }}
            animate={{ x: 0, transition: F1_SPRING.drawer }}
            exit={{ x: offscreenX, transition: F1_TRANSITIONS.modalExit }}
            drag='x'
            dragControls={dragControls}
            dragListener={false}
            dragDirectionLock
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={
              isLeft ? { left: 0.4, right: 0.04 } : { left: 0.04, right: 0.4 }
            }
            onDragEnd={handleDragEnd}
          >
            <div
              className='flex shrink-0 items-center justify-between gap-3 px-4 pb-4 border-b border-gray-200 dark:border-gray-700 select-none cursor-grab active:cursor-grabbing'
              style={{
                touchAction: 'none',
                paddingTop: 'max(1rem, env(safe-area-inset-top))',
              }}
              onPointerDown={(e) => {
                if ((e.target as HTMLElement).closest('button')) return;
                dragControls.start(e);
              }}
            >
              <h2 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                {title}
              </h2>
              <button
                type='button'
                onClick={onClose}
                aria-label='关闭'
                className='flex h-11 w-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors'
              >
                <X size={20} className='text-gray-500 dark:text-gray-400' aria-hidden='true' />
              </button>
            </div>

            <div className='min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]'>
              {children}
            </div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );

  return createPortal(content, document.body);
}
