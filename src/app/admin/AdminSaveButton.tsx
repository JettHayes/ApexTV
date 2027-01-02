'use client';

import { Loader2 } from 'lucide-react';

import { ApexButton, type ApexButtonProps } from '@/components/ui/ApexButton';

interface AdminSaveButtonProps {
  saving: boolean;
  savingLabel?: string;
  disabled?: boolean;
  onClick: NonNullable<ApexButtonProps['onClick']>;
}

export function AdminSaveButton({
  saving,
  savingLabel = '保存中...',
  disabled = saving,
  onClick,
}: AdminSaveButtonProps) {
  return (
    <ApexButton
      type='button'
      tone='primary'
      size='md'
      pull={false}
      icon={
        saving ? (
          <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
        ) : undefined
      }
      iconPosition='start'
      onClick={onClick}
      disabled={disabled}
    >
      {saving ? savingLabel : '保存修改'}
    </ApexButton>
  );
}
