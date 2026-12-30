'use client';

import { AlertTriangle, Info } from 'lucide-react';

import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogIcon,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
  variant?: 'danger' | 'warning' | 'info';
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmText = '确认操作',
  cancelText = '取消',
  onConfirm,
  onCancel,
  variant = 'warning',
}: ConfirmDialogProps) {
  const iconTone =
    variant === 'danger'
      ? 'text-apex-error'
      : variant === 'info'
        ? 'text-apex-info'
        : 'text-apex-warning';

  return (
    <GlassDialog
      alert
      open={isOpen}
      onOpenChange={(open, details) => {
        if (open) return;
        if (details.returnValue === 'confirm') {
          onConfirm();
        } else {
          onCancel();
        }
      }}
    >
      <GlassDialogContent>
        <GlassDialogIcon>
          {variant === 'info' ? (
            <Info className={iconTone} aria-hidden='true' />
          ) : (
            <AlertTriangle className={iconTone} aria-hidden='true' />
          )}
        </GlassDialogIcon>
        <GlassDialogTitle>{title}</GlassDialogTitle>
        <GlassDialogDescription className='min-h-0 overflow-y-auto whitespace-pre-line'>
          {message}
        </GlassDialogDescription>
        <GlassDialogFooter>
          <GlassDialogClose value='cancel'>{cancelText}</GlassDialogClose>
          <GlassDialogClose
            variant={variant === 'danger' ? 'destructive' : 'solid'}
            value='confirm'
          >
            {confirmText}
          </GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>
  );
}
