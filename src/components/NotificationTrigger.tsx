'use client';

import type { Ref } from 'react';

import { AnimatedBellIcon } from '@/components/motion';
import { ApexButton, type ApexButtonTone } from '@/components/ui/ApexButton';

export interface NotificationTriggerProps {
  unreadCount: number;
  disabled?: boolean;
  tone?: ApexButtonTone;
  buttonRef?: Ref<HTMLButtonElement>;
  onClick: () => void;
  className?: string;
}

export function NotificationTrigger({
  unreadCount,
  disabled = false,
  tone = 'surface',
  buttonRef,
  onClick,
  className = '',
}: NotificationTriggerProps) {
  const label =
    unreadCount > 0 ? `通知中心（${unreadCount} 条未读）` : '通知中心';

  return (
    <span className={`relative inline-flex shrink-0 ${className}`}>
      <ApexButton
        ref={buttonRef}
        tone={tone}
        iconOnly
        size='md'
        aria-label={label}
        title='通知中心'
        disabled={disabled}
        icon={<AnimatedBellIcon count={unreadCount} />}
        onClick={onClick}
      />
      {unreadCount > 0 && (
        <span
          className='f1-top-unread pointer-events-none'
          aria-hidden='true'
        />
      )}
    </span>
  );
}

export default NotificationTrigger;
