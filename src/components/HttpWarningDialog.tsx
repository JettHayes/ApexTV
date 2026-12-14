'use client';

import { AlertTriangle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth';

interface HttpWarningDialogProps {
  onClose: () => void;
}

export default function HttpWarningDialog({ onClose }: HttpWarningDialogProps) {
  const [isVisible, setIsVisible] = useState(false);
  const [shouldShow, setShouldShow] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const primaryButtonRef = useRef<HTMLButtonElement>(null);
  const previousActiveRef = useRef<HTMLElement | null>(null);

  const handleClose = useCallback(() => {
    setIsVisible(false);
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
    }
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      previousActiveRef.current?.focus?.();
      onClose();
    }, 200);
  }, [onClose]);

  useEffect(() => {
    // 检查是否应该显示弹窗
    const checkShouldShow = () => {
      // 只在客户端执行
      if (typeof window === 'undefined') return false;

      // 检查是否已经选择不再提示
      const dontShowAgain = localStorage.getItem('httpWarningDismissed');
      if (dontShowAgain === 'true') return false;

      // 检查是否是站长
      const authInfo = getAuthInfoFromBrowserCookie();
      if (!authInfo || authInfo.role !== 'owner') return false;

      // 检查是否是 HTTP 环境（非 localhost 和 127.0.0.1）
      const { protocol, hostname } = window.location;
      const isHttp = protocol === 'http:';
      const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';

      // 只在 HTTP 且非本地环境下显示
      return isHttp && !isLocalhost;
    };

    const shouldDisplay = checkShouldShow();
    setShouldShow(shouldDisplay);

    let raf1: number | null = null;
    let raf2: number | null = null;
    if (shouldDisplay) {
      previousActiveRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      // 双 rAF 触发入场动画
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setIsVisible(true);
          primaryButtonRef.current?.focus();
        });
      });
    }

    return () => {
      if (raf1 !== null) window.cancelAnimationFrame(raf1);
      if (raf2 !== null) window.cancelAnimationFrame(raf2);
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!shouldShow) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [shouldShow, handleClose]);

  const handleDontShowAgain = () => {
    localStorage.setItem('httpWarningDismissed', 'true');
    handleClose();
  };

  // 如果不需要显示，直接返回 null
  if (!shouldShow) return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-[9999] flex items-center justify-center bg-black/55 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] transition-opacity duration-200 ease-[cubic-bezier(.16,1,.3,1)] ${
        isVisible ? 'opacity-100' : 'opacity-0'
      }`}
      onClick={handleClose}
    >
      <div
        role='dialog'
        aria-modal='true'
        aria-labelledby='http-warning-title'
        aria-describedby='http-warning-desc'
        className={`max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-[rgb(var(--apex-warning-rgb)/0.36)] bg-[var(--ptv-elevated)] text-apex-text shadow-xl transition-transform duration-200 ease-[cubic-bezier(.16,1,.3,1)] ${
          isVisible ? 'scale-100' : 'scale-95'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className='p-5 sm:p-6'>
          {/* 图标和标题 */}
          <div className='mb-4 flex items-start gap-3.5 sm:gap-4'>
            <div className='flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[rgb(var(--apex-warning-rgb)/0.3)] bg-[var(--ptv-warning-bg)] text-apex-warning'>
              <AlertTriangle className='h-5 w-5' aria-hidden='true' />
            </div>
            <div className='min-w-0 flex-1'>
              <h3
                id='http-warning-title'
                className='mb-2 text-lg font-semibold text-apex-text'
              >
                HTTP 环境功能限制提示
              </h3>
              <div
                id='http-warning-desc'
                className='space-y-2 text-sm leading-relaxed text-apex-muted'
              >
                <p>
                  检测到您正在使用 HTTP 协议访问本站。由于浏览器安全策略限制，以下功能将无法正常使用：
                </p>
                <ul className='ml-1 list-inside list-disc space-y-1'>
                  <li>视频超分（AI 画质增强）</li>
                  <li>麦克风语音功能</li>
                  <li>其他需要安全上下文的高级功能</li>
                </ul>
                <p className='mt-3 rounded-lg border border-[rgb(var(--apex-warning-rgb)/0.3)] bg-[var(--ptv-warning-bg)] px-3 py-2 font-medium text-apex-warning'>
                  建议配置 HTTPS 证书以获得完整功能体验。
                </p>
              </div>
            </div>
          </div>

          {/* 按钮组 */}
          <div className='mt-6 flex flex-col-reverse gap-2.5 sm:flex-row sm:gap-3'>
            <button
              type='button'
              onClick={handleDontShowAgain}
              className='min-h-[44px] flex-1 rounded-full border border-[var(--glass-border-strong)] bg-[var(--glass-inner-bg)] px-4 py-2 text-sm font-semibold text-apex-text transition-colors hover:bg-[var(--glass-hover-row)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent focus-visible:ring-offset-2'
            >
              不再提示
            </button>
            <button
              ref={primaryButtonRef}
              type='button'
              onClick={handleClose}
              className='min-h-[44px] flex-1 rounded-full bg-apex-action px-4 py-2 text-sm font-semibold text-apex-action-ink transition-colors hover:bg-apex-action-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent focus-visible:ring-offset-2'
            >
              我知道了
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
