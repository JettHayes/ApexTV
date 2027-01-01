'use client';

import { Bell, KeyRound, Monitor, X } from 'lucide-react';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

import { ApexButton } from '@/components/ui/ApexButton';
import { usePresence } from '@/hooks/usePresence';

interface PersonalCenterPanelProps {
  isOpen: boolean;
  mounted: boolean;
  onClose: () => void;
  username: string;
  roleText: string;
  avatarText: string;
  showDeviceManagement: boolean;
  showChangePassword: boolean;
  onOpenEmailSettings: () => void;
  onOpenDeviceManagement: () => void;
  onOpenChangePassword: () => void;
}

export function PersonalCenterPanel({
  isOpen,
  mounted,
  onClose,
  username,
  roleText,
  avatarText,
  showDeviceManagement,
  showChangePassword,
  onOpenEmailSettings,
  onOpenDeviceManagement,
  onOpenChangePassword,
}: PersonalCenterPanelProps) {
  const { mounted: panelMounted, closing } = usePresence(isOpen, 150);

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

  if (!panelMounted || !mounted) return null;

  return createPortal(
    <>
      <div
        className={`${closing ? 'ptv-scrim-out' : 'ptv-scrim-in'} fixed inset-0 ptv-modal-scrim z-[1000]`}
        onClick={onClose}
        onTouchMove={(e) => {
          e.preventDefault();
        }}
        onWheel={(e) => {
          e.preventDefault();
        }}
        style={{ touchAction: 'none' }}
      />

      <div
        role='dialog'
        aria-modal='true'
        aria-label='个人中心'
        className={`ptv-dialog ${closing ? 'ptv-modal-out' : 'ptv-modal-in'} ptv-personal-center fixed top-1/2 left-1/2 z-[1001] max-h-[calc(100dvh-2rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl`}
      >
        <div
          className='p-6'
          data-panel-content
          onTouchMove={(e) => {
            e.stopPropagation();
          }}
          style={{ touchAction: 'auto' }}
        >
          <div className='relative mb-6 flex items-center gap-4 pr-12 text-left'>
            <button
              onClick={onClose}
              className='absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 dark:hover:bg-gray-800'
              aria-label='关闭'
            >
              <X className='w-5 h-5' />
            </button>
            <div className='ptv-personal-avatar'>
              {avatarText}
            </div>
            <div className='min-w-0'>
              <h3 className='ptv-account-name'>{username}</h3>
              <span className='ptv-account-role block mt-1'>{roleText}</span>
            </div>
          </div>

          <div className='ptv-personal-actions'>
            <ApexButton
              tone='surface'
              size='lg'
              pull={false}
              onClick={onOpenEmailSettings}
              className='!h-auto w-full !justify-start !gap-3 !rounded-2xl !px-4 !py-4 !font-normal !whitespace-normal text-left'
            >
              <div className='flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300'>
                <Bell className='!h-6 !w-6' aria-hidden='true' />
              </div>
              <div className='min-w-0 flex-1'>
                <div className='text-base font-semibold text-gray-900 dark:text-gray-100'>
                  通知设置
                </div>
                <div className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                  管理邮件通知和浏览器系统通知
                </div>
              </div>
            </ApexButton>

            {showDeviceManagement && (
              <ApexButton
                tone='surface'
                size='lg'
                pull={false}
                onClick={onOpenDeviceManagement}
                className='!h-auto w-full !justify-start !gap-3 !rounded-2xl !px-4 !py-4 !font-normal !whitespace-normal text-left'
              >
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-apex-selected text-apex-accent-on-soft dark:bg-apex-selected/30 dark:text-apex-accent-on-soft">
                  <Monitor className='!h-6 !w-6' aria-hidden='true' />
                </div>
                <div className='min-w-0 flex-1'>
                  <div className='text-base font-semibold text-gray-900 dark:text-gray-100'>
                    设备管理
                  </div>
                  <div className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                    查看并管理当前账号的登录设备
                  </div>
                </div>
              </ApexButton>
            )}

            {showChangePassword && (
              <ApexButton
                tone='surface'
                size='lg'
                pull={false}
                onClick={onOpenChangePassword}
                className='!h-auto w-full !justify-start !gap-3 !rounded-2xl !px-4 !py-4 !font-normal !whitespace-normal text-left'
              >
                <div className='flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-300'>
                  <KeyRound className='!h-6 !w-6' aria-hidden='true' />
                </div>
                <div className='min-w-0 flex-1'>
                  <div className='text-base font-semibold text-gray-900 dark:text-gray-100'>
                    修改密码
                  </div>
                  <div className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                    修改当前账号密码
                  </div>
                </div>
              </ApexButton>
            )}
          </div>
        </div>
      </div>
    </>,
    document.body
  );
}
