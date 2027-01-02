'use client';

import { AlertTriangle } from 'lucide-react';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';

import { ApexButton } from '@/components/ui/ApexButton';

import { adminBtnTone } from './AdminShared';

export const DEFAULT_ADMIN_DISCLAIMER_MESSAGE =
  '本功能仅供个人学习和技术研究使用，请勿将其部署在公网环境中，更不得用于任何违法违规行为。使用本功能所产生的一切法律责任由使用者自行承担，与开发者无关。启用此功能即表示您已充分理解并同意承担相应风险。';

export interface AdminDisclaimerModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  confirming?: boolean;
  title?: string;
  message?: ReactNode;
  countdownSeconds?: number;
  cancelLabel?: string;
  confirmLabel?: string;
  confirmingLabel?: string;
}

export const AdminDisclaimerModal = ({
  open,
  onClose,
  onConfirm,
  confirming = false,
  title = '免责声明',
  message = DEFAULT_ADMIN_DISCLAIMER_MESSAGE,
  countdownSeconds = 10,
  cancelLabel = '取消',
  confirmLabel = '确认启用',
  confirmingLabel = '启用中...',
}: AdminDisclaimerModalProps) => {
  const [countdown, setCountdown] = useState(countdownSeconds);
  const [prevOpen, setPrevOpen] = useState(open);
  const titleId = useId();
  const messageId = useId();

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setCountdown(countdownSeconds);
    }
  }

  useEffect(() => {
    if (!open || countdown <= 0) return;
    const timer = setTimeout(() => setCountdown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [open, countdown]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirming) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, confirming, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10050] flex items-center justify-center p-4'
      onClick={() => {
        if (!confirming) onClose();
      }}
    >
      <div
        role='alertdialog'
        aria-modal='true'
        aria-labelledby={titleId}
        aria-describedby={messageId}
        className='ptv-modal-surface ptv-modal-in rounded-lg max-w-md w-full border'
        onClick={(e) => e.stopPropagation()}
      >
        <div className='p-6'>
          <div className='flex justify-center mb-4'>
            <AlertTriangle className='w-12 h-12 text-red-500' />
          </div>

          <h3
            id={titleId}
            className='text-xl font-bold text-gray-900 dark:text-gray-100 mb-4 text-center'
          >
            {title}
          </h3>

          <div
            id={messageId}
            className='bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-6'
          >
            <p className='text-sm text-gray-700 dark:text-gray-300 leading-relaxed'>
              {message}
            </p>
          </div>

          <div className='flex gap-3 justify-center'>
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              onClick={onClose}
              disabled={confirming}
            >
              {cancelLabel}
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              onClick={() => {
                void Promise.resolve(onConfirm()).catch(() => {});
              }}
              disabled={countdown > 0 || confirming}
              className={adminBtnTone.danger}
            >
              {confirming
                ? confirmingLabel
                : countdown > 0
                  ? `确认 (${countdown}s)`
                  : confirmLabel}
            </ApexButton>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
