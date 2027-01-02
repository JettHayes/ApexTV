'use client';

import { useEffect, useRef } from 'react';

import { ApexButton, type ApexButtonTone } from '@/components/ui/ApexButton';

export interface TVRemoteButtonProps {
  label: string;
  onPress: (repeat?: boolean) => void;
  repeatable?: boolean;
  tone?: ApexButtonTone;
  variant?: 'panel' | 'virtual';
  className?: string;
  children: React.ReactNode;
}

export function TVRemoteButton({
  label,
  onPress,
  repeatable = false,
  tone,
  variant = 'panel',
  className = '',
  children,
}: TVRemoteButtonProps) {
  const delayRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);

  const clearRepeat = () => {
    if (delayRef.current) window.clearTimeout(delayRef.current);
    if (intervalRef.current) window.clearInterval(intervalRef.current);
    delayRef.current = null;
    intervalRef.current = null;
  };

  useEffect(() => clearRepeat, []);

  const resolvedTone: ApexButtonTone =
    tone ?? (variant === 'virtual' ? 'media' : 'surface');
  const widthClass = /(^|\s)!?w-/.test(className) ? '' : '!w-full';
  const roundedClass = /(^|\s)!?rounded-/.test(className) ? '' : 'rounded-2xl';
  const variantClass =
    variant === 'virtual'
      ? '[backdrop-filter:none] [-webkit-backdrop-filter:none] shadow-lg shadow-black/30 focus-visible:ring-4 focus-visible:ring-apex-action/70'
      : 'shadow-sm';

  return (
    <ApexButton
      type='button'
      tone={resolvedTone}
      size='lg'
      iconOnly
      pull={false}
      aria-label={label}
      title={label}
      onClick={() => {
        if (!repeatable) onPress(false);
      }}
      onPointerDown={(event) => {
        event.preventDefault();
        if (!repeatable) return;
        onPress(false);
        clearRepeat();
        delayRef.current = window.setTimeout(() => {
          intervalRef.current = window.setInterval(() => onPress(true), 130);
        }, 360);
      }}
      onPointerUp={clearRepeat}
      onPointerCancel={clearRepeat}
      onPointerLeave={clearRepeat}
      onMouseDown={(event) => event.preventDefault()}
      className={`${widthClass} ${roundedClass} ${variantClass} ${className}`.trim()}
    >
      {children}
    </ApexButton>
  );
}
