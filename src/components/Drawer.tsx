'use client';

import { X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { motionDuration } from '@/lib/motion';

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
  const [isVisible, setIsVisible] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let frame1 = 0;
    let frame2 = 0;
    let timer: number | null = null;

    if (isOpen) {
      setIsVisible(true);
      if (motionDuration(220) <= 0) {
        setIsAnimating(true);
      } else {
        frame1 = requestAnimationFrame(() => {
          frame2 = requestAnimationFrame(() => {
            setIsAnimating(true);
          });
        });
      }
    } else {
      setIsAnimating(false);
      const exitMs = motionDuration(160);
      if (exitMs <= 0) {
        setIsVisible(false);
      } else {
        timer = window.setTimeout(() => {
          setIsVisible(false);
        }, exitMs);
      }
    }

    return () => {
      if (frame1) cancelAnimationFrame(frame1);
      if (frame2) cancelAnimationFrame(frame2);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [isOpen]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isVisible) {
      document.addEventListener('keydown', handleEsc);
      return () => document.removeEventListener('keydown', handleEsc);
    }
  }, [isVisible, onClose]);

  if (!isVisible || !mounted) return null;

  const content = (
    <div
      className={`fixed inset-0 z-[10000] flex items-center ${
        position === 'left' ? 'justify-start' : 'justify-end'
      } pointer-events-none`}
    >
      <div
        className={`absolute inset-0 bg-black/45 transition-opacity motion-reduce:transition-none ${
          isAnimating
            ? 'opacity-100 duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] pointer-events-auto'
            : 'opacity-0 duration-[160ms] ease-[cubic-bezier(0.4,0,1,1)] pointer-events-none'
        }`}
        onClick={onClose}
        aria-hidden='true'
      />
      <div
        className={`ptv-dialog !rounded-none relative ${width} h-full bg-white dark:bg-gray-900 shadow-2xl flex flex-col transition-transform motion-reduce:transition-none pointer-events-auto ${
          isAnimating
            ? 'duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] translate-x-0'
            : position === 'right'
              ? 'duration-[160ms] ease-[cubic-bezier(0.4,0,1,1)] translate-x-full'
              : 'duration-[160ms] ease-[cubic-bezier(0.4,0,1,1)] -translate-x-full'
        }`}
      >
        <div className='flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700'>
          <h2 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
            {title}
          </h2>
          <button
            onClick={onClose}
            className='p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors'
          >
            <X size={20} className='text-gray-500 dark:text-gray-400' />
          </button>
        </div>

        <div className='min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]'>{children}</div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
