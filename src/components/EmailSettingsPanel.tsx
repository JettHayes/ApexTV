'use client';

import { Bell, Info, Mail, MonitorSmartphone, Send, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';

import { ApexButton } from '@/components/ui/ApexButton';

interface EmailSettingsPanelProps {
  isOpen: boolean;
  mounted: boolean;
  onClose: () => void;
  userEmail: string;
  onUserEmailChange: (value: string) => void;
  emailNotifications: boolean;
  onEmailNotificationsChange: (value: boolean) => void;
  pushNotifications: boolean;
  onPushNotificationsChange: (value: boolean) => void;
  pushNotificationsSupported: boolean;
  pushNotificationsConfigured: boolean;
  pushNotificationsBusy: boolean;
  telegramEnabled?: boolean;
  telegramBound?: boolean;
  telegramUsername?: string;
  telegramBindCode?: string;
  telegramDeepLink?: string;
  telegramBindingBusy?: boolean;
  onCreateTelegramBindCode?: () => void;
  emailSettingsLoading: boolean;
  emailSettingsSaving: boolean;
  onSave: () => void;
  statusMessage?: string;
  statusType?: 'success' | 'error' | null;
}

type NotificationTab = 'email' | 'push' | 'telegram';

function Toggle({
  checked,
  disabled,
  busy,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  busy?: boolean;
  label: string;
  onChange: () => void;
}) {
  return (
    <button
      type='button'
      role='switch'
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      disabled={disabled}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 focus:ring-offset-white disabled:cursor-not-allowed disabled:opacity-50 dark:focus:ring-offset-gray-900 ${
        checked ? 'bg-blue-600' : 'bg-gray-200 dark:bg-gray-700'
      }`}
    >
      <span
        data-switch-thumb=''
        className={`inline-flex h-5 w-5 transform items-center justify-center rounded-full bg-white shadow-sm transition-transform duration-200 ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      >
        {busy ? (
          <span className='h-3 w-3 animate-spin rounded-full border-2 border-blue-600 border-t-transparent' />
        ) : null}
      </span>
    </button>
  );
}

export function EmailSettingsPanel({
  isOpen,
  mounted,
  onClose,
  userEmail,
  onUserEmailChange,
  emailNotifications,
  onEmailNotificationsChange,
  pushNotifications,
  onPushNotificationsChange,
  pushNotificationsSupported,
  pushNotificationsConfigured,
  pushNotificationsBusy,
  telegramEnabled,
  telegramBound,
  telegramUsername,
  telegramBindCode,
  telegramDeepLink,
  telegramBindingBusy,
  onCreateTelegramBindCode,
  emailSettingsLoading,
  emailSettingsSaving,
  onSave,
  statusMessage,
  statusType,
}: EmailSettingsPanelProps) {
  const [notificationTab, setNotificationTab] = useState<NotificationTab>('email');
  const emailInputId = useId();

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

  if (!isOpen || !mounted) return null;

  const pushDisabled =
    emailSettingsSaving ||
    pushNotificationsBusy ||
    (!pushNotifications && (!pushNotificationsConfigured || !pushNotificationsSupported));

  const telegramNotifyEnabled = Boolean(telegramEnabled);

  const tabs = [
    { key: 'email' as const, label: '邮件通知', icon: Mail },
    { key: 'push' as const, label: '浏览器通知', icon: MonitorSmartphone },
    { key: 'telegram' as const, label: 'Telegram', icon: Send },
  ];

  return createPortal(
    <>
      <div
        className='ptv-scrim-in fixed inset-0 z-[1000] ptv-modal-scrim'
        onClick={onClose}
        onTouchMove={(e) => e.preventDefault()}
        onWheel={(e) => e.preventDefault()}
        style={{ touchAction: 'none' }}
      />

      <div
        role='dialog'
        aria-modal='true'
        aria-label='邮件通知设置'
        className='ptv-dialog ptv-notification-settings ptv-modal-in fixed left-1/2 top-1/2 z-[1001] flex max-h-[min(85dvh,calc(100dvh-2rem))] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl'
      >
        <div
          className='flex min-h-0 flex-1 flex-col overflow-hidden'
          data-panel-content
          onTouchMove={(e) => e.stopPropagation()}
          style={{ touchAction: 'auto' }}
        >
          {/* 固定头部 */}
          <div className='shrink-0 border-b border-gray-200/70 px-5 pt-5 pb-4 dark:border-gray-700/70 sm:px-6 sm:pt-6'>
            <div className='mb-4 flex items-start justify-between gap-4'>
              <div>
                <div className='mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-300'>
                  <Bell className='h-5 w-5' />
                </div>
                <h3 className='text-xl font-bold text-gray-900 dark:text-gray-100'>
                  通知设置
                </h3>
                <p className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                  管理邮件通知、浏览器系统通知和 Telegram Bot 通知。
                </p>
              </div>
              <button
                onClick={onClose}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-500 transition-colors hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent dark:hover:bg-gray-800"
                aria-label='关闭通知设置'
              >
                <X className='h-5 w-5' aria-hidden='true' />
              </button>
            </div>

            {/* 三区域切换式导航 — 与电视访问一致 */}
            <div className='grid grid-cols-3 rounded-2xl bg-gray-100 p-1 dark:bg-white/10'>
              {tabs.map((item) => {
                const Icon = item.icon;
                const active = notificationTab === item.key;
                return (
                  <button
                    key={item.key}
                    type='button'
                    onClick={() => setNotificationTab(item.key)}
                    className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/70 ${
                      active
                        ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-950 dark:text-white'
                        : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
                    }`}
                  >
                    <Icon className='h-4 w-4' />
                    <span className='hidden sm:inline'>{item.label}</span>
                    <span className='sm:hidden'>{item.key === 'email' ? '邮件' : item.key === 'push' ? '浏览器' : 'Telegram'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 独立滚动内容区 */}
          <div className='min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4 sm:px-6 sm:py-5'>

          {emailSettingsLoading ? (
            <div className='space-y-4' aria-live='polite'>
              <div className='motion-safe:animate-pulse rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800'>
                <div className='mb-3 h-5 w-28 rounded bg-gray-200 dark:bg-gray-700' />
                <div className='h-10 rounded bg-gray-200 dark:bg-gray-700' />
              </div>
              <div className='motion-safe:animate-pulse rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800'>
                <div className='mb-3 h-5 w-32 rounded bg-gray-200 dark:bg-gray-700' />
                <div className='h-16 rounded bg-gray-200 dark:bg-gray-700' />
              </div>
              <p className='text-center text-sm text-gray-500 dark:text-gray-400'>
                加载中...
              </p>
            </div>
          ) : (
            <>
              {/* 邮件通知 */}
              {notificationTab === 'email' && (
                <section className='rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800'>
                  <div className='mb-4 flex items-start gap-3'>
                    <div className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-600 dark:bg-sky-900/30 dark:text-sky-300'>
                      <Mail className='h-5 w-5' />
                    </div>
                    <div className='min-w-0 flex-1'>
                      <h4 className='text-base font-semibold text-gray-900 dark:text-gray-100'>
                        邮件通知
                      </h4>
                      <p className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                        用于接收收藏影视更新等异步提醒，可独立于系统通知关闭。
                      </p>
                    </div>
                  </div>

                  <label
                    htmlFor={emailInputId}
                    className='mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300'
                  >
                    邮箱地址
                  </label>
                  <input
                    id={emailInputId}
                    type='email'
                    autoComplete='email'
                    value={userEmail}
                    onChange={(e) => onUserEmailChange(e.target.value)}
                    placeholder='输入您的邮箱地址'
                    disabled={emailSettingsSaving}
                    className="mb-4 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 transition-colors placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-apex-accent disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-900 dark:text-white"
                  />

                  <div className='flex items-center justify-between gap-4 rounded-xl bg-white p-3 dark:bg-gray-900/70'>
                    <div>
                      <h5 className='text-sm font-medium text-gray-800 dark:text-gray-200'>
                        收藏更新邮件
                      </h5>
                      <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                        当收藏的影片有更新时发送邮件通知。
                      </p>
                    </div>
                    <Toggle
                      checked={emailNotifications}
                      disabled={emailSettingsSaving}
                      label='切换收藏更新邮件通知'
                      onChange={() => onEmailNotificationsChange(!emailNotifications)}
                    />
                  </div>
                </section>
              )}

              {/* 浏览器系统通知 */}
              {notificationTab === 'push' && (
                <section className='rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800'>
                  <div className='mb-4 flex items-start gap-3'>
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-apex-selected text-apex-accent-on-soft dark:bg-apex-selected/30 dark:text-apex-accent-on-soft">
                      <MonitorSmartphone className='h-5 w-5' />
                    </div>
                    <div className='min-w-0 flex-1'>
                      <h4 className='text-base font-semibold text-gray-900 dark:text-gray-100'>
                        当前设备浏览器系统通知
                      </h4>
                      <p className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                        当前设备收到站内通知时，通过浏览器推送到系统通知中心。
                      </p>
                    </div>
                    <Toggle
                      checked={pushNotifications}
                      disabled={pushDisabled}
                      busy={pushNotificationsBusy}
                      label='切换当前设备浏览器系统通知'
                      onChange={() => onPushNotificationsChange(!pushNotifications)}
                    />
                  </div>

                  <div className='space-y-2 rounded-xl bg-white p-3 dark:bg-gray-900/70'>
                    <div className='flex items-center justify-between gap-3 text-sm'>
                      <span className='text-gray-600 dark:text-gray-400'>当前设备</span>
                      <span className={`font-medium ${pushNotificationsSupported ? 'text-green-600 dark:text-green-400' : 'text-amber-600 dark:text-amber-400'}`}>
                        {pushNotificationsSupported ? '可用' : '需支持或授权'}
                      </span>
                    </div>
                    {!pushNotificationsConfigured && (
                      <p className='text-xs text-amber-600 dark:text-amber-400' role='alert'>
                        系统正在初始化 Web Push 密钥，请稍后重试。
                      </p>
                    )}
                    {pushNotificationsConfigured && !pushNotificationsSupported && (
                      <p className='text-xs text-amber-600 dark:text-amber-400' role='alert'>
                        当前浏览器、系统权限或登录模式暂不支持系统通知。
                      </p>
                    )}
                  </div>
                </section>
              )}

              {/* Telegram 通知 */}
              {notificationTab === 'telegram' && (
                <>
                {telegramNotifyEnabled ? (
                  <section className='rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800'>
                    <div className='mb-4 flex items-start gap-3'>
                      <div className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-600 dark:bg-sky-900/30 dark:text-sky-300'>
                        <Send className='h-5 w-5' />
                      </div>
                      <div className='min-w-0 flex-1'>
                        <h4 className='text-base font-semibold text-gray-900 dark:text-gray-100'>Telegram Bot 通知</h4>
                        <p className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                          绑定 Telegram 后可接收站内通知，也可在登录页使用 Telegram 确认登录。
                        </p>
                      </div>
                    </div>
                    <div className='space-y-3 rounded-xl bg-white p-3 dark:bg-gray-900/70'>
                      <div className='flex items-center justify-between gap-3 text-sm'>
                        <span className='text-gray-600 dark:text-gray-400'>绑定状态</span>
                        <span className={`font-medium ${telegramBound ? 'text-green-600 dark:text-green-400' : 'text-amber-600 dark:text-amber-400'}`}>
                          {telegramBound ? `已绑定${telegramUsername ? ` @${telegramUsername}` : ''}` : '未绑定'}
                        </span>
                      </div>
                      {!telegramBound && (
                        <>
                          {telegramBindCode && (
                            <div className='rounded-lg bg-sky-50 p-3 text-sm text-sky-800 dark:bg-sky-900/30 dark:text-sky-200'>
                              绑定码：<span className='font-mono text-base font-bold'>{telegramBindCode}</span>
                              <p className='mt-1 text-xs'>在 Bot 中发送 /bind {telegramBindCode}，或点击下方按钮打开 Telegram。</p>
                            </div>
                          )}
                          <div className='flex gap-2'>
                            <ApexButton
                              tone='primary'
                              size='md'
                              pull={false}
                              onClick={onCreateTelegramBindCode}
                              disabled={telegramBindingBusy}
                              className='flex-1 !rounded-xl'
                            >
                              {telegramBindingBusy ? '生成中...' : '生成绑定码'}
                            </ApexButton>
                            {telegramDeepLink && (
                              <ApexButton
                                tone='surface'
                                size='md'
                                pull={false}
                                onClick={() => window.open(telegramDeepLink, '_blank', 'noopener,noreferrer')}
                                className='flex-1 !rounded-xl'
                              >
                                打开 Telegram
                              </ApexButton>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </section>
                ) : (
                  <section className='rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-800'>
                    <div className='mb-4 flex items-start gap-3'>
                      <div className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'>
                        <Send className='h-5 w-5' />
                      </div>
                      <div className='min-w-0 flex-1'>
                        <h4 className='text-base font-semibold text-gray-900 dark:text-gray-100'>Telegram Bot 通知</h4>
                        <p className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                          当前站点未启用 Telegram Bot 通知功能。
                        </p>
                      </div>
                    </div>
                  </section>
                )}
                </>
              )}

              <div className='flex gap-2 rounded-xl border border-blue-200 bg-blue-50 p-3 dark:border-blue-800 dark:bg-blue-900/20'>
                <Info className='mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-300' />
                <p className='text-xs leading-5 text-blue-800 dark:text-blue-200'>
                  邮件通知需要管理员配置邮件服务；浏览器系统通知需要当前浏览器授权。
                </p>
              </div>
            </>
          )}
          </div>

          {/* 固定底栏 */}
          {!emailSettingsLoading && (
            <div className='shrink-0 border-t border-gray-200/70 px-5 py-4 space-y-2 dark:border-gray-700/70 sm:px-6'>
              <ApexButton
                tone='primary'
                size='md'
                pull={false}
                onClick={onSave}
                disabled={emailSettingsSaving}
                className='w-full !rounded-xl'
              >
                {emailSettingsSaving ? (
                  <span className='inline-flex items-center gap-2'>
                    <span className='h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent' />
                    <span>保存中...</span>
                  </span>
                ) : (
                  '保存通知设置'
                )}
              </ApexButton>

              {statusMessage ? (
                <p
                  role={statusType === 'error' ? 'alert' : 'status'}
                  className={`text-center text-xs ${
                    statusType === 'success'
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {statusMessage}
                </p>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </>,
    document.body
  );
}
