'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import {
  MouseEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal, flushSync } from 'react-dom';

import { usePresence } from '@/hooks/usePresence';

import { GlassCard } from '@/components/liquid-glass';
import type { GlassButtonSize } from '@/components/liquid-glass/glass-button';
import {
  AnimatedCheckIcon,
  AnimatedChevronIcon,
  AnimatedThemeIcon,
} from '@/components/motion';
import { ApexButton, type ApexButtonTone } from '@/components/ui/ApexButton';

import { useTheme } from './ThemeProvider';

type ThemePreference = 'system' | 'light' | 'dark';

type ThemeTransition = {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition: () => void;
};

type TransitionDocument = Document & {
  startViewTransition?: (update: () => void) => ThemeTransition;
};

type MenuPlacement = {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  origin: string;
};

const THEME_OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  icon: typeof Monitor;
}> = [
  { value: 'system', label: '跟随系统', icon: Monitor },
  { value: 'light', label: '浅色模式', icon: Sun },
  { value: 'dark', label: '深色模式', icon: Moon },
];

export function ThemeToggle({
  className = '',
  variant = 'icon',
  tone = 'surface',
  size = 'sm',
}: {
  className?: string;
  variant?: 'icon' | 'pill';
  tone?: ApexButtonTone;
  size?: GlassButtonSize;
}) {
  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const { mounted: menuMounted, closing: menuClosing } = usePresence(isOpen, 130);
  const [menuBox, setMenuBox] = useState<MenuPlacement | null>(null);
  const { setTheme, resetToSystem, preference, resolvedTheme } = useTheme();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const transitionRef = useRef<ThemeTransition | null>(null);
  const frameRef = useRef<number | null>(null);
  const ownsSwitch = useRef(false);

  const activePreference: ThemePreference = mounted ? preference : 'system';
  const currentResolvedLabel = resolvedTheme === 'dark' ? '深色' : '浅色';
  const shortLabel =
    activePreference === 'system'
      ? '跟随系统'
      : activePreference === 'dark'
        ? '深色'
        : '浅色';

  const triggerLabel =
    activePreference === 'system'
      ? `外观主题：跟随系统（当前${currentResolvedLabel}）`
      : activePreference === 'dark'
        ? '外观主题：深色模式'
        : '外观主题：浅色模式';

  const finishSwitch = useCallback(() => {
    transitionRef.current?.skipTransition();
    transitionRef.current = null;
    if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
    if (!ownsSwitch.current) return;
    ownsSwitch.current = false;
    const root = document.documentElement;
    delete root.dataset.themeSwitching;
    root.style.removeProperty('--ptv-theme-origin');
    root.style.removeProperty('--ptv-theme-radius');
  }, []);

  useEffect(() => {
    setMounted(true);
    const handleVisibility = () => {
      if (document.hidden) finishSwitch();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      finishSwitch();
    };
  }, [finishSwitch]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const place = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) {
        setIsOpen(false);
        return;
      }
      const estimatedMenuHeight = 168;
      const openUpward = rect.bottom + estimatedMenuHeight > window.innerHeight - 12;
      const alignLeft = rect.left < window.innerWidth * 0.45;
      const next: MenuPlacement = {
        origin: `${openUpward ? 'bottom' : 'top'} ${alignLeft ? 'left' : 'right'}`,
      };
      if (openUpward) {
        next.bottom = Math.max(12, window.innerHeight - rect.top + 8);
      } else {
        next.top = rect.bottom + 8;
      }
      if (alignLeft) {
        next.left = Math.max(12, rect.left);
      } else {
        next.right = Math.max(12, window.innerWidth - rect.right);
      }
      setMenuBox(next);
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const selectTheme = async (
    nextPref: ThemePreference,
    event: MouseEvent<HTMLButtonElement>
  ) => {
    setIsOpen(false);
    const root = document.documentElement;
    if (root.dataset.themeSwitching || root.dataset.themeSyncing) return;

    const targetResolved =
      nextPref === 'system'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : nextPref;

    const commitPreference = () => {
      if (nextPref === 'system') {
        resetToSystem();
      } else {
        setTheme(nextPref);
      }
    };

    // 实际渲染深浅色未变化时直接更新偏好，避免无意义的扩散重绘
    if (targetResolved === resolvedTheme) {
      commitPreference();
      return;
    }

    const doc = document as TransitionDocument;
    const anchorRect =
      triggerRef.current?.getBoundingClientRect() ??
      event.currentTarget.getBoundingClientRect();
    const x = event.detail ? event.clientX : anchorRect.left + anchorRect.width / 2;
    const y = event.detail ? event.clientY : anchorRect.top + anchorRect.height / 2;
    const radius = Math.ceil(
      Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y)
      )
    );

    let applied = false;
    const applyTheme = () => {
      if (applied) return;
      flushSync(() => commitPreference());
      applied = true;
    };
    const switchWithoutAnimation = () => {
      try {
        applyTheme();
      } finally {
        frameRef.current = window.requestAnimationFrame(() => {
          frameRef.current = window.requestAnimationFrame(finishSwitch);
        });
      }
    };

    ownsSwitch.current = true;
    root.dataset.themeSwitching = 'true';
    if (
      !doc.startViewTransition ||
      document.hidden ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      switchWithoutAnimation();
      return;
    }

    root.style.setProperty('--ptv-theme-origin', `${x}px ${y}px`);
    root.style.setProperty('--ptv-theme-radius', `${radius}px`);
    let transition: ThemeTransition;
    try {
      transition = doc.startViewTransition(applyTheme);
    } catch {
      switchWithoutAnimation();
      return;
    }
    transitionRef.current = transition;
    // 后台切换或浏览器跳过动画时 ready 可以拒绝，主题更新仍然有效。
    void transition.ready.catch(() => {});
    try {
      await transition.finished;
    } catch {
      applyTheme();
    } finally {
      if (transitionRef.current === transition) finishSwitch();
    }
  };

  return (
    <>
      <ApexButton
        ref={triggerRef}
        type='button'
        tone={tone}
        size={size}
        iconOnly={variant !== 'pill'}
        icon={
          variant !== 'pill' ? (
            <AnimatedThemeIcon theme={activePreference} />
          ) : undefined
        }
        onClick={() => setIsOpen((prev) => !prev)}
        disabled={!mounted}
        data-open={isOpen ? 'true' : undefined}
        data-variant={variant}
        className={
          variant === 'pill'
            ? `ptv-theme-toggle ptv-theme-toggle--pill w-full !justify-between !px-3 ${className}`
            : `ptv-theme-toggle ${className}`
        }
        aria-label={triggerLabel}
        aria-haspopup='menu'
        aria-expanded={isOpen}
        title={triggerLabel}
      >
        {variant === 'pill' ? (
          <>
            <span className='ptv-theme-icon inline-flex items-center' aria-hidden='true'>
              <AnimatedThemeIcon theme={activePreference} />
            </span>
            <span className='f1-theme-pill-label'>{shortLabel}</span>
            <span
              className='f1-theme-pill-chevron shrink-0 !transform-none'
              aria-hidden='true'
            >
              <AnimatedChevronIcon rotated={isOpen} />
            </span>
          </>
        ) : undefined}
      </ApexButton>

      {menuMounted &&
        mounted &&
        createPortal(
          <>
            <div
              className={`fixed inset-0 z-[1000] bg-transparent ${
                menuClosing ? 'pointer-events-none' : ''
              }`}
              onClick={() => setIsOpen(false)}
            />
            <GlassCard
              blur={10}
              tint={0.62}
              role='menu'
              aria-label='外观主题'
              className={`f1-theme-glass-menu rounded-2xl ${menuClosing ? 'ptv-pop-out' : 'ptv-pop-in'}`}
              data-placement={menuBox?.bottom != null ? 'top' : 'bottom'}
              style={
                menuBox
                  ? {
                      top: menuBox.top,
                      bottom: menuBox.bottom,
                      left: menuBox.left,
                      right: menuBox.right,
                      transformOrigin: menuBox.origin,
                    }
                  : undefined
              }
            >
              <div className='f1-theme-menu-heading'>外观主题</div>
              {THEME_OPTIONS.map(({ value, label, icon: OptionIcon }) => {
                const selected = activePreference === value;
                return (
                  <button
                    key={value}
                    type='button'
                    role='menuitemradio'
                    aria-checked={selected}
                    data-active={selected ? 'true' : undefined}
                    onClick={(event) => void selectTheme(value, event)}
                    className='f1-theme-menu-item'
                  >
                    <OptionIcon className='h-4 w-4 shrink-0' aria-hidden='true' />
                    <span className='f1-theme-menu-label'>{label}</span>
                    {value === 'system' && (
                      <span className='f1-theme-menu-hint'>
                        {currentResolvedLabel}
                      </span>
                    )}
                    <span className='f1-theme-menu-check' aria-hidden='true'>
                      {selected ? (
                        <AnimatedCheckIcon size={14} className='h-3.5 w-3.5' />
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </GlassCard>
          </>,
          document.body
        )}
    </>
  );
}
