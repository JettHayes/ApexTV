'use client';

import { LucideIcon, Monitor, X } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';

import { F1_TRANSITIONS } from '@/lib/motion';

import { ApexButton } from '@/components/ui/ApexButton';

interface DeviceItem {
  tokenId: string;
  deviceInfo: string;
  isCurrent: boolean;
  createdAt: string;
  lastUsed: string;
}

interface DeviceManagementPanelProps {
  isOpen: boolean;
  mounted: boolean;
  onClose: () => void;
  devices: DeviceItem[];
  devicesLoading: boolean;
  revoking: string | null;
  onRevokeDevice: (tokenId: string) => void;
  onRevokeAllDevices: () => void;
  getDeviceIcon: (deviceInfo: string) => LucideIcon;
}

export function DeviceManagementPanel({
  isOpen,
  mounted,
  onClose,
  devices,
  devicesLoading,
  revoking,
  onRevokeDevice,
  onRevokeAllDevices,
  getDeviceIcon,
}: DeviceManagementPanelProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!mounted) return null;

  return createPortal(
    <AnimatePresence>
      {isOpen && (
        <div
          key='device-management-overlay'
          className='fixed inset-0 z-[1000] flex items-center justify-center p-4'
        >
          <m.div
            key='device-management-scrim'
            className='absolute inset-0 ptv-modal-scrim'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onClick={onClose}
            onTouchMove={(e) => e.preventDefault()}
            onWheel={(e) => e.preventDefault()}
            style={{ touchAction: 'none' }}
            aria-hidden='true'
          />

          <m.div
            key='device-management-dialog'
            role='dialog'
            aria-modal='true'
            aria-label='设备管理'
            className='ptv-dialog ptv-device-panel relative z-10 w-full max-w-lg rounded-xl overflow-hidden'
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
            exit={{ opacity: 0, y: 8, transition: F1_TRANSITIONS.modalExit }}
          >
        <div
          className='max-h-[calc(100dvh-2rem)] flex flex-col'
          data-panel-content
          onTouchMove={(e) => e.stopPropagation()}
          style={{ touchAction: 'auto' }}
        >
          <div className='flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700'>
            <h3 className='flex items-center gap-2 text-xl font-bold text-gray-800 dark:text-gray-200'><Monitor className='h-5 w-5' aria-hidden='true' />
              设备管理
            </h3>
            <button
              type='button'
              onClick={onClose}
              className='flex h-11 w-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors'
              aria-label='关闭'
            >
              <X className='w-5 h-5' aria-hidden='true' />
            </button>
          </div>

          <div className='min-h-0 flex-1 overflow-y-auto p-6'>
            {devicesLoading ? (
              <div className='space-y-3'>
                {[1, 2, 3].map((i) => (
                  <div key={i} className='motion-safe:animate-pulse'>
                    <div className='h-20 bg-gray-200 dark:bg-gray-700 rounded-lg'></div>
                  </div>
                ))}
                <div className='text-center text-sm text-gray-500 dark:text-gray-400 mt-4'>
                  加载中...
                </div>
              </div>
            ) : devices.length === 0 ? (
              <div className='text-center py-8'>
                <Monitor className='w-12 h-12 mx-auto text-gray-400 dark:text-gray-500 mb-3' />
                <p className='text-sm font-medium text-gray-700 dark:text-gray-300'>暂无登录设备</p>
                <p className='mt-1.5 max-w-xs mx-auto text-xs text-gray-500 dark:text-gray-400'>
                  当前账号在其他终端登录后，可在此查看并管理会话。
                </p>
              </div>
            ) : (
              <div className='space-y-3'>
                <AnimatePresence initial={false}>
                  {devices
                    .slice()
                    .sort((a, b) => {
                      if (a.isCurrent && !b.isCurrent) return -1;
                      if (!a.isCurrent && b.isCurrent) return 1;
                      return 0;
                    })
                    .map((device) => {
                      const DeviceIcon = getDeviceIcon(device.deviceInfo);
                      return (
                        <m.div
                          key={device.tokenId}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{
                            opacity: 1,
                            y: 0,
                            transition: F1_TRANSITIONS.base,
                          }}
                          exit={{
                            opacity: 0,
                            height: 0,
                            marginTop: 0,
                            paddingTop: 0,
                            paddingBottom: 0,
                            borderTopWidth: 0,
                            borderBottomWidth: 0,
                            overflow: 'hidden',
                            transition: F1_TRANSITIONS.modalExit,
                          }}
                          className={`ptv-device-row p-4 bg-gray-50 dark:bg-gray-800 rounded-lg border ${
                            device.isCurrent
                              ? 'border-yellow-400 dark:border-yellow-500'
                              : 'border-gray-200 dark:border-gray-700'
                          }`}
                        >
                          <div className='flex items-center gap-3'>
                            <span className='ptv-device-icon' aria-hidden='true'><DeviceIcon className='h-5 w-5' /></span>
                            <div className='min-w-0 flex-1'>
                              <div className='flex flex-wrap items-center gap-2 mb-2'>
                                <span className='text-sm font-medium text-gray-900 dark:text-gray-100'>
                                  {device.deviceInfo}
                                </span>
                                {device.isCurrent && (
                                  <span className='px-2 py-0.5 text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300 rounded-full'>
                                    当前设备
                                  </span>
                                )}
                              </div>
                              <div className='space-y-1 text-xs text-gray-500 dark:text-gray-400'>
                                <div>登录时间: {new Date(device.createdAt).toLocaleString('zh-CN')}</div>
                                <div>最后活跃: {new Date(device.lastUsed).toLocaleString('zh-CN')}</div>
                              </div>
                            </div>
                            {!device.isCurrent && (
                              <ApexButton
                                tone='surface'
                                size='sm'
                                pull={false}
                                onClick={() => onRevokeDevice(device.tokenId)}
                                disabled={revoking === device.tokenId}
                                className='ml-3 !text-red-600 dark:!text-red-400 !border-red-200 dark:!border-red-800'
                              >
                                {revoking === device.tokenId ? '撤销中...' : '撤销'}
                              </ApexButton>
                            )}
                          </div>
                        </m.div>
                      );
                    })}
                </AnimatePresence>
              </div>
            )}
          </div>

          <div className='p-6 border-t border-gray-200 dark:border-gray-700 space-y-3'>
            <ApexButton
              tone='primary'
              size='md'
              pull={false}
              onClick={onRevokeAllDevices}
              disabled={devices.length === 0}
              className='w-full !bg-red-600 !text-white !border-red-600/30'
            >
              登出所有设备
            </ApexButton>
            <p className='text-xs text-gray-500 dark:text-gray-400 text-center'>
              登出所有设备后需要重新登录
            </p>
          </div>
        </div>
          </m.div>
        </div>
      )}
    </AnimatePresence>,
    document.body
  );
}
