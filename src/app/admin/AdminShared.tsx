'use client';

/* eslint-disable @typescript-eslint/no-explicit-any, no-console, @typescript-eslint/no-non-null-assertion,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

import { AlertCircle, AlertTriangle, CheckCircle } from 'lucide-react';

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import { AdminConfig } from '@/lib/admin.types';

import { formatAppError, reportAppError } from '@/lib/app-error';

import { ALL_FEATURE_PERMISSION_KEYS } from '@/lib/feature-permissions';

import { AnimatedNumber } from '@/components/motion';

import { ApexButton } from '@/components/ui/ApexButton';

let lastAdminActionFocus: HTMLElement | null = null;
export function rememberAdminAction(el: HTMLElement) {
  lastAdminActionFocus = el;
}

// 统一按钮样式系统
export const buttonStyles = {
  // 保存与添加使用品牌实色，其余操作使用描边与语义色。
  primary: 'apex-admin-button apex-admin-button--secondary',
  // 成功操作按钮（绿色）- 用于添加、启用、保存等
  success: 'apex-admin-button apex-admin-button--primary',
  // 危险操作按钮（红色）- 用于删除、禁用、重置等
  danger: 'apex-admin-button apex-admin-button--danger',
  // 次要操作按钮（灰色）- 用于取消、关闭等
  secondary: 'apex-admin-button apex-admin-button--neutral',
  // 警告操作按钮（黄色）- 用于批量禁用等
  warning: 'apex-admin-button apex-admin-button--warning',
  // 小尺寸主要按钮
  primarySmall:
    'apex-admin-button apex-admin-button--secondary apex-admin-button--compact',
  // 小尺寸成功按钮
  successSmall:
    'apex-admin-button apex-admin-button--primary apex-admin-button--compact',
  // 小尺寸危险按钮
  dangerSmall:
    'apex-admin-button apex-admin-button--danger apex-admin-button--compact',
  // 小尺寸次要按钮
  secondarySmall:
    'apex-admin-button apex-admin-button--neutral apex-admin-button--compact',
  // 小尺寸警告按钮
  warningSmall:
    'apex-admin-button apex-admin-button--warning apex-admin-button--compact',
  // 圆角小按钮（用于表格操作）
  roundedPrimary:
    'apex-admin-button apex-admin-button--secondary apex-admin-button--compact',
  roundedSuccess:
    'apex-admin-button apex-admin-button--success apex-admin-button--compact',
  roundedDanger:
    'apex-admin-button apex-admin-button--danger apex-admin-button--compact',
  roundedSecondary:
    'apex-admin-button apex-admin-button--neutral apex-admin-button--compact',
  roundedWarning:
    'apex-admin-button apex-admin-button--warning apex-admin-button--compact',
  roundedPurple:
    'apex-admin-button apex-admin-button--secondary apex-admin-button--compact',
  // 禁用状态
  disabled: 'apex-admin-button apex-admin-button--disabled',
  disabledSmall:
    'apex-admin-button apex-admin-button--disabled apex-admin-button--compact',
  // 开关按钮样式
  toggleOn: 'bg-green-600 dark:bg-green-600',
  toggleOff: 'bg-gray-200 dark:bg-gray-700',
  toggleThumb: 'bg-white',
  toggleThumbOn: 'translate-x-6',
  toggleThumbOff: 'translate-x-1',
  // 快速操作按钮样式
  quickAction:
    'apex-admin-button apex-admin-button--neutral apex-admin-button--compact',
};

export const adminBtnTone = {
  danger: 'apex-admin-tone--danger',
  warning: 'apex-admin-tone--warning',
  success: 'apex-admin-tone--success',
  compact: '!px-3 !text-xs',
};

export const DEFAULT_GROUP_PERMISSIONS = [...ALL_FEATURE_PERMISSION_KEYS];

/**
 * 在 ApexButton（内部使用 GlassSwap）的计数徽章中保持 AnimatedNumber 稳定挂载，
 * 避免数值更新触发整段按钮文案重建，让数字能够平滑滚动。
 */
export const AdminPillCount = ({ data }: { data: { value: number } }) => (
  <AnimatedNumber value={data.value} />
);

/**
 * 备用源列表按索引存展开 / 检测状态，删除某项后需要平移索引，否则状态会错位到别的卡片上。
 */
export const shiftIndexSetAfterRemove = (
  prev: Set<number>,
  removed: number
) => {
  const next = new Set<number>();
  prev.forEach((n) => {
    if (n < removed) next.add(n);
    else if (n > removed) next.add(n - 1);
  });
  return next;
};

// 通用弹窗组件
export interface AlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'success' | 'error' | 'warning';
  title: string;
  message?: string;
  timer?: number;
  showConfirm?: boolean;
  confirmText?: string;
  onConfirm?: () => void;
}

export const resolveAlertConfirmLabel = (
  title: string,
  message?: string,
  confirmText?: string
) => {
  if (confirmText?.trim()) return confirmText.trim();
  const intent = `${title} ${message || ''}`;
  if (intent.includes('批量删除')) return '批量删除';
  if (intent.includes('删除')) return '删除';
  if (intent.includes('清空')) return '清空';
  if (intent.includes('重置')) return '重置';
  if (intent.includes('迁移')) return '开始迁移';
  if (intent.includes('移除')) return '移除';
  if (intent.includes('覆盖')) return '覆盖';
  return '确认操作';
};

export const AlertModal = ({
  isOpen,
  onClose,
  type,
  title,
  message,
  timer,
  showConfirm = false,
  confirmText,
  onConfirm,
}: AlertModalProps) => {
  // 关闭时延迟卸载，让 -out 动画播完；入场由 CSS 动画负责
  const [rendered, setRendered] = useState(isOpen);
  const [closing, setClosing] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const titleId = useId();
  const messageId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const confirmInFlight = useRef(false);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setRendered(true);
      setClosing(false);
      return;
    }
    if (!rendered) return;
    setClosing(true);
    const closeTimer = setTimeout(() => {
      setRendered(false);
      setClosing(false);
    }, 160);
    return () => clearTimeout(closeTimer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !timer) return;
    const hideTimer = setTimeout(() => {
      onCloseRef.current();
    }, timer);
    return () => clearTimeout(hideTimer);
  }, [isOpen, timer]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!isOpen || !rendered || !dialog) return;
    const activeEl =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previous =
      activeEl && activeEl !== document.body ? activeEl : lastAdminActionFocus;
    dialog.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirmInFlight.current) {
        event.preventDefault();
        onCloseRef.current();
      }
      if (event.key !== 'Tab') return;
      const buttons = Array.from(
        dialog.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
      );
      const first = buttons[0],
        last = buttons[buttons.length - 1];
      if (!first) {
        event.preventDefault();
        return;
      }
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    dialog.addEventListener('keydown', onKeyDown);
    return () => {
      dialog.removeEventListener('keydown', onKeyDown);
      if (previous?.isConnected) {
        window.requestAnimationFrame(() => {
          if (
            previous.isConnected &&
            (!document.activeElement ||
              document.activeElement === document.body)
          ) {
            previous.focus();
          }
        });
      }
    };
  }, [isOpen, rendered]);

  if (!rendered) return null;

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <CheckCircle className='w-8 h-8 text-green-500' />;
      case 'error':
        return <AlertCircle className='w-8 h-8 text-red-500' />;
      case 'warning':
        return <AlertTriangle className='w-8 h-8 text-yellow-500' />;
      default:
        return null;
    }
  };

  return createPortal(
    <div
      className={`ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10050] flex items-center justify-center p-4 ${
        closing ? 'ptv-scrim-out pointer-events-none' : 'ptv-scrim-in'
      }`}
    >
      <div
        ref={dialogRef}
        role={showConfirm && onConfirm ? 'alertdialog' : 'dialog'}
        aria-modal='true'
        aria-labelledby={titleId}
        aria-describedby={message ? messageId : undefined}
        className={`ptv-modal-surface apex-admin-feedback rounded-lg max-w-sm w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain border ${
          closing ? 'ptv-modal-out' : 'ptv-modal-in'
        }`}
      >
        <div className='apex-admin-feedback-copy p-6'>
          <div className='flex mb-4' aria-hidden='true'>
            {getIcon()}
          </div>

          <h3
            id={titleId}
            className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2'
          >
            {title}
          </h3>

          {message && (
            <p id={messageId} className='text-gray-600 dark:text-gray-400 mb-4'>
              {message}
            </p>
          )}

          {showConfirm ? (
            onConfirm ? (
              // 确认操作：显示取消和确定按钮
              <div className='apex-admin-feedback-actions'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  disabled={confirming}
                  onClick={() => {
                    onClose();
                  }}
                >
                  取消
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  disabled={confirming}
                  onClick={async () => {
                    if (confirmInFlight.current) return;
                    confirmInFlight.current = true;
                    setConfirming(true);
                    try {
                      await onConfirm?.();
                    } catch (error) {
                      reportAppError(error, '确认操作失败');
                    } finally {
                      confirmInFlight.current = false;
                      setConfirming(false);
                    }
                  }}
                  className={adminBtnTone.danger}
                >
                  {confirming
                    ? '处理中…'
                    : resolveAlertConfirmLabel(title, message, confirmText)}
                </ApexButton>
              </div>
            ) : (
              // 普通提示：只显示确定按钮
              <ApexButton
                type='button'
                tone='primary'
                size='md'
                pull={false}
                onClick={onClose}
              >
                确定
              </ApexButton>
            )
          ) : timer ? null : (
            // 既没有确认框、也没有自动关闭定时器时兜底一个关闭按钮，
            // 否则这类提示弹窗没有任何关闭途径（点背景也不关）。
            <ApexButton
              type='button'
              tone='primary'
              size='md'
              pull={false}
              onClick={onClose}
            >
              确定
            </ApexButton>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export type AlertModalConfig = Omit<AlertModalProps, 'isOpen' | 'onClose'>;

// 弹窗状态管理
export const useAlertModal = () => {
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    type: 'success' | 'error' | 'warning';
    title: string;
    message?: string;
    timer?: number;
    showConfirm?: boolean;
    confirmText?: string;
    onConfirm?: () => void;
  }>({
    isOpen: false,
    type: 'success',
    title: '',
  });

  const showAlert = useCallback((config: AlertModalConfig) => {
    setAlertModal({ ...config, isOpen: true });
  }, []);

  const hideAlert = useCallback(() => {
    setAlertModal((prev) => ({ ...prev, isOpen: false }));
  }, []);

  return { alertModal, showAlert, hideAlert };
};

interface AdminAlertContextValue {
  showAlert: (config: AlertModalConfig) => void;
  hideAlert: () => void;
}

const AdminAlertContext = createContext<AdminAlertContextValue | null>(null);

const fallbackAdminAlertContext: AdminAlertContextValue = {
  showAlert: (config) => {
    if (config.type === 'error') {
      reportAppError(config.message || config.title, '管理设置');
    } else if (
      config.type === 'warning' &&
      config.showConfirm &&
      config.onConfirm
    ) {
      if (
        typeof window !== 'undefined' &&
        window.confirm(config.message || config.title)
      ) {
        void config.onConfirm();
      }
    } else {
      console.log(config.message || config.title);
    }
  },
  hideAlert: () => {},
};

export const AdminAlertProvider = ({ children }: { children: ReactNode }) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const value = useMemo(
    () => ({ showAlert, hideAlert }),
    [showAlert, hideAlert]
  );

  return (
    <AdminAlertContext.Provider value={value}>
      {children}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        timer={alertModal.timer}
        showConfirm={alertModal.showConfirm}
        confirmText={alertModal.confirmText}
        onConfirm={alertModal.onConfirm}
      />
    </AdminAlertContext.Provider>
  );
};

export const useAdminAlert = (): AdminAlertContextValue => {
  const context = useContext(AdminAlertContext);
  return context ?? fallbackAdminAlertContext;
};

// 统一弹窗方法（必须在首次使用前定义）
export const showError = (
  message: string,
  showAlert?: (config: any) => void
) => {
  message = formatAppError(reportAppError(message, '管理设置'), '管理设置');
  if (showAlert) {
    showAlert({ type: 'error', title: '错误', message, showConfirm: true });
  } else {
    reportAppError(message, '管理设置');
  }
};

export const showSuccess = (
  message: string,
  showAlert?: (config: any) => void
) => {
  if (showAlert) {
    showAlert({ type: 'success', title: '成功', message, timer: 2000 });
  } else {
    console.log(message);
  }
};

export const confirmAdminDelete = (
  showAlert: (config: any) => void,
  hideAlert: () => void,
  {
    target,
    description = '删除后不会自动恢复。',
    onConfirm,
  }: {
    target: string;
    description?: string;
    onConfirm: () => void | Promise<unknown>;
  }
) => {
  showAlert({
    type: 'warning',
    title: '确认删除',
    message: `确定删除「${target}」吗？${description}`,
    showConfirm: true,
    onConfirm: async () => {
      hideAlert();
      try {
        await onConfirm();
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '删除失败，请重试',
          showAlert
        );
      }
    },
  });
};

// 通用加载状态管理系统
interface LoadingState {
  [key: string]: boolean;
}

export const useLoadingState = () => {
  const [loadingStates, setLoadingStates] = useState<LoadingState>({});

  const setLoading = (key: string, loading: boolean) => {
    setLoadingStates((prev) => ({ ...prev, [key]: loading }));
  };

  const isLoading = (key: string) => loadingStates[key] || false;

  const withLoading = async (
    key: string,
    operation: () => Promise<any>
  ): Promise<any> => {
    const activeEl =
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    if (activeEl) {
      lastAdminActionFocus = activeEl;
    }
    setLoading(key, true);
    try {
      const result = await operation();
      return result;
    } finally {
      setLoading(key, false);
      if (activeEl?.isConnected && typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          if (
            activeEl.isConnected &&
            (!document.activeElement ||
              document.activeElement === document.body) &&
            !document.querySelector('.apex-admin-overlay')
          ) {
            activeEl.focus();
          }
        });
      }
    }
  };

  return { loadingStates, setLoading, isLoading, withLoading };
};

export interface StandaloneSourceScript {
  id: string;
  key: string;
  name: string;
  description?: string;
  enabled: boolean;
  version: string;
  code: string;
  createdAt: number;
  updatedAt: number;
}

// 站点表单与服务端共享同一个类型，避免新增字段在保存时遗漏。
export type SiteConfig = AdminConfig['SiteConfig'];

// 视频源数据类型
export interface DataSource {
  name: string;
  key: string;
  api: string;
  detail?: string;
  disabled?: boolean;
  from: 'config' | 'custom';
  proxyMode?: boolean;
  weight?: number;
  special?: boolean;
}

// 直播源数据类型
export interface LiveDataSource {
  name: string;
  key: string;
  url: string;
  ua?: string;
  epg?: string;
  channelNumber?: number;
  disabled?: boolean;
  from: 'config' | 'custom';
  proxyMode?: 'full' | 'm3u8-only' | 'direct'; // 代理模式
}

// 自定义分类数据类型
export interface CustomCategory {
  name?: string;
  type: 'movie' | 'tv';
  query: string;
  disabled?: boolean;
  from: 'config' | 'custom';
}
