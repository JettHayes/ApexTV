'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { Bell, Check, Settings, Trash2, X } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { F1_TRANSITIONS } from '@/lib/motion';
import { Notification } from '@/lib/types';

import { AnimatedNumber } from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';

interface NotificationPanelProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenNotificationSettings?: () => void;
}

export const NotificationPanel: React.FC<NotificationPanelProps> = ({
  isOpen,
  onClose,
  onOpenNotificationSettings,
}) => {
  const router = useRouter();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  // 加载通知
  const loadNotifications = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/notifications');
      const data = await readJsonResponse<{ notifications: Notification[] }>(response, '加载通知');
      setNotifications(data.notifications || []);
      setError('');
    } catch (error) {
      reportAppError(error, '加载通知');
      setError(formatAppError(error, '加载通知'));
    } finally {
      setLoading(false);
    }
  };

  // 标记为已读
  const markAsRead = async (notificationId: string) => {
    try {
      const response = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'mark_read',
          notificationId,
        }),
      });

      await readJsonResponse(response, '标记通知已读');
      if (response.ok) {
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === notificationId ? { ...n, read: true } : n
          )
        );
        // 触发事件通知 UserMenu 更新未读计数
        window.dispatchEvent(new Event('notificationsUpdated'));
      }
    } catch (error) {
      reportAppError(error, '标记通知已读');
      setError(formatAppError(error, '标记通知已读'));
    }
  };

  // 删除通知
  const deleteNotification = async (notificationId: string) => {
    try {
      const response = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete',
          notificationId,
        }),
      });

      await readJsonResponse(response, '删除通知');
      if (response.ok) {
        const deletedNotification = notifications.find((n) => n.id === notificationId);
        setNotifications((prev) => prev.filter((n) => n.id !== notificationId));
        // 如果删除的是未读通知，触发事件更新 UserMenu
        if (deletedNotification && !deletedNotification.read) {
          window.dispatchEvent(new Event('notificationsUpdated'));
        }
      }
    } catch (error) {
      reportAppError(error, '删除通知');
      setError(formatAppError(error, '删除通知'));
    }
  };

  // 清空所有通知
  const clearAll = async () => {
    try {
      const response = await fetch('/api/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'clear_all',
        }),
      });

      await readJsonResponse(response, '清空通知');
      if (response.ok) {
        setNotifications([]);
        // 触发事件通知 UserMenu 更新未读计数
        window.dispatchEvent(new Event('notificationsUpdated'));
      }
    } catch (error) {
      reportAppError(error, '清空通知');
      setError(formatAppError(error, '清空通知'));
    }
  };

  // 处理通知点击
  const handleNotificationClick = (notification: Notification) => {
    // 标记为已读
    if (!notification.read) {
      markAsRead(notification.id);
    }

    // 根据通知类型跳转
    if (notification.type === 'favorite_update' && notification.metadata) {
      const { source, id, title } = notification.metadata;
      router.push(`/play?source=${source}&id=${id}&title=${encodeURIComponent(title)}`);
      onClose();
    } else if (notification.type === 'manga_update' && notification.metadata) {
      const { sourceId, mangaId, title, cover, sourceName } = notification.metadata;
      const params = new URLSearchParams({
        sourceId,
        mangaId,
        title: title || '',
        cover: cover || '',
        sourceName: sourceName || '',
      });
      router.push(`/manga/detail?${params.toString()}`);
      onClose();
    } else if (notification.type === 'movie_request') {
      // 获取用户角色
      const authInfo = getAuthInfoFromBrowserCookie();
      const isAdmin = authInfo?.role === 'owner' || authInfo?.role === 'admin';

      // 管理员跳转到管理面板，普通用户跳转到我的求片
      router.push(isAdmin ? '/admin' : '/movie-request');
      onClose();
    }
  };

  const handleOpenNotificationSettings = () => {
    onOpenNotificationSettings?.();
  };

  // 打开面板时加载通知，并支持 Escape 关闭与初始焦点
  useEffect(() => {
    if (!isOpen) return;
    void loadNotifications();
    const timer = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          key='notification-panel-overlay'
          className='fixed inset-0 z-[1000] flex items-end justify-center pt-[env(safe-area-inset-top)] sm:items-center sm:pt-[calc(1rem+env(safe-area-inset-top))] sm:pr-[calc(1rem+env(safe-area-inset-right))] sm:pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pl-[calc(1rem+env(safe-area-inset-left))]'
        >
          {/* 背景遮罩 */}
          <m.div
            key='notification-panel-scrim'
            className='absolute inset-0 ptv-modal-scrim'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onClick={onClose}
            aria-hidden='true'
          />

          {/* 通知面板 */}
          <m.div
            key='notification-panel-dialog'
            role='dialog'
            aria-modal='true'
            aria-labelledby='ptv-notification-title'
            className='ptv-dialog ptv-dialog-edge ptv-notification-panel relative z-10 flex flex-col overflow-hidden sm:w-full sm:max-w-lg sm:h-[min(520px,calc(100dvh-2rem))] sm:rounded-[var(--f1-radius-xl)] max-sm:h-[min(82dvh,600px)] max-sm:w-full max-sm:rounded-t-2xl max-sm:rounded-b-none'
            style={{
              paddingBottom: 'env(safe-area-inset-bottom)',
              paddingLeft: 'env(safe-area-inset-left)',
              paddingRight: 'env(safe-area-inset-right)',
            }}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
            exit={{ opacity: 0, y: 8, transition: F1_TRANSITIONS.modalExit }}
          >
        {/* 标题栏 */}
        <div className='flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6 border-b border-gray-200 dark:border-gray-700'>
          <div className='flex min-w-0 flex-wrap items-center gap-2'>
            <Bell className='w-5 h-5 text-gray-600 dark:text-gray-400' aria-hidden='true' />
            <h3 id='ptv-notification-title' className='text-lg font-bold text-gray-800 dark:text-gray-200'>
              通知中心
            </h3>
            {notifications.length > 0 && (
              <span className='px-2 py-0.5 text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300 rounded-full'>
                <AnimatedNumber value={notifications.filter((n) => !n.read).length} /> 条未读
              </span>
            )}
          </div>
          <div className='flex items-center gap-2'>
            <button
              ref={closeButtonRef}
              type='button'
              onClick={onClose}
              className='w-10 h-10 p-2 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors'
              aria-label='关闭通知中心'
            >
              <X className='w-5 h-5' aria-hidden='true' />
            </button>
          </div>
        </div>

        {/* 通知列表 */}
        <div className='flex min-h-0 flex-1 flex-col overflow-y-auto p-4'>
          <div className='ptv-notification-toolbar'>
          {onOpenNotificationSettings && (
              <button
                type='button'
                onClick={handleOpenNotificationSettings}
                className="ptv-notification-config mb-3 flex w-full items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2.5 text-left transition-colors hover:bg-blue-100 focus:outline-none focus:ring-2 focus:ring-apex-accent focus:ring-offset-2 dark:border-blue-800 dark:bg-blue-900/20 dark:hover:bg-blue-900/30 dark:focus:ring-offset-gray-900"
              >
                <div className='flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-300'>
                  <Settings className='h-4 w-4' />
                </div>
                <span className='min-w-0 flex-1 text-sm text-gray-700 dark:text-gray-200'>
                  开启邮件通知或当前设备浏览器系统通知后，重要更新可在站外提醒您
                </span>
                <span className='shrink-0 text-xs font-medium text-blue-700 dark:text-blue-200'>
                  去配置
                </span>
              </button>
            )}
            {notifications.length > 0 && (
              <ApexButton
                tone='surface'
                size='sm'
                pull={false}
                onClick={clearAll}
                className='ptv-notification-clear !text-red-600 dark:!text-red-400'
              >
                清空全部
              </ApexButton>
            )}
          </div>

          {error && <p role='alert' className='text-sm text-red-600'>{error}</p>}
          {loading ? (
            <div className='flex items-center justify-center py-12'>
              <div className='w-8 h-8 border-4 border-green-500 border-t-transparent rounded-full animate-spin'></div>
            </div>
          ) : notifications.length === 0 && error ? null : notifications.length === 0 ? (
            <div className='ptv-notification-empty flex flex-1 flex-col items-center justify-center py-12 text-gray-500 dark:text-gray-400'>
              <Bell className='w-12 h-12 mb-3 opacity-30' />
              <p className='text-sm'>暂无通知</p>
            </div>
          ) : (
            <div className='ptv-notification-list'>
              <AnimatePresence initial={false}>
                {notifications.map((notification) => (
                  <m.div
                    key={notification.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.base }}
                    exit={{
                      opacity: 0,
                      height: 0,
                      paddingTop: 0,
                      paddingBottom: 0,
                      borderTopWidth: 0,
                      borderBottomWidth: 0,
                      overflow: 'hidden',
                      transition: F1_TRANSITIONS.modalExit,
                    }}
                    className={`ptv-notification-row group relative flex gap-3 p-4 rounded-lg border transition-[background-color,border-color] duration-150 cursor-pointer ${
                      notification.read
                        ? 'bg-gray-50 dark:bg-gray-800/50 border-gray-200 dark:border-gray-700'
                        : 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800'
                    } hover:border-gray-300 dark:hover:border-gray-600`}
                    onClick={() => handleNotificationClick(notification)}
                  >
                    <span className='ptv-notification-icon' aria-hidden='true'><Bell className='h-4 w-4' /></span>

                    {/* 通知内容 */}
                    <div className={`min-w-0 flex-1 ${!notification.read ? 'pr-20' : 'pr-12'}`}>
                      <div className='flex items-center gap-2 mb-1'>
                        <h4 className='text-sm font-semibold text-gray-900 dark:text-gray-100'>
                          {notification.title}
                        </h4>
                        {!notification.read && (
                          <span
                            className='inline-block h-2 w-2 shrink-0 rounded-full bg-green-500'
                            aria-label='未读'
                          />
                        )}
                      </div>
                      <p className='text-sm text-gray-600 dark:text-gray-400 mb-2'>
                        {notification.message}
                      </p>
                      <p className='text-xs text-gray-500 dark:text-gray-500'>
                        {new Date(notification.timestamp).toLocaleString('zh-CN')}
                      </p>
                    </div>

                    {/* 操作按钮 */}
                    <div className='absolute top-2 right-2 flex items-center gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 [@media(hover:none)]:opacity-100'>
                      {!notification.read && (
                        <ApexButton
                          tone='surface'
                          size='sm'
                          iconOnly
                          pull={false}
                          onClick={(e) => {
                            e.stopPropagation();
                            markAsRead(notification.id);
                          }}
                          icon={<Check className='w-3.5 h-3.5 text-green-600 dark:text-green-400' aria-hidden='true' />}
                          className='!inline-flex'
                          aria-label='标记为已读'
                          title='标记为已读'
                        />
                      )}
                      <ApexButton
                        tone='surface'
                        size='sm'
                        iconOnly
                        pull={false}
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNotification(notification.id);
                        }}
                        icon={<Trash2 className='w-3.5 h-3.5 text-red-600 dark:text-red-400' aria-hidden='true' />}
                        className='!inline-flex'
                        aria-label='删除通知'
                        title='删除'
                      />
                    </div>
                  </m.div>
                ))}
              </AnimatePresence>
            </div>
          )}
        </div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );
};
