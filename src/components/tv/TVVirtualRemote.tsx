'use client';

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CornerDownLeft,
  Home,
  Menu,
  Power,
  RotateCcw,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { smoothScrollBehavior } from '@/lib/motion';
import { fireTVRemoteKey } from '@/lib/tv-remote-core';

import { ApexButton, type ApexButtonTone } from '@/components/ui/ApexButton';

const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

function isVisible(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  const style = window.getComputedStyle(element);
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    style.visibility !== 'hidden' &&
    style.display !== 'none'
  );
}

function getScopedFocusableElements() {
  const scope = document.querySelector<HTMLElement>(
    '[data-tv-focus-scope="active"]'
  );
  if (scope) {
    return Array.from(scope.querySelectorAll<HTMLElement>(focusableSelector))
      .filter((element) => !element.closest('[data-tv-remote]'))
      .filter((element) => !element.closest('[data-tv-no-focus="true"]'))
      .filter(isVisible);
  }

  return null;
}

function getFocusableElements() {
  const scopedElements = getScopedFocusableElements();
  if (scopedElements) {
    return Array.from(
      new Set([...getTopNavigationElements(), ...scopedElements])
    );
  }

  return Array.from(document.querySelectorAll<HTMLElement>(focusableSelector))
    .filter((element) => !element.closest('[data-tv-remote]'))
    .filter((element) => !element.closest('[data-tv-no-focus="true"]'))
    .filter(isVisible);
}

function getScrollableParent(element: HTMLElement) {
  let current = element.parentElement;
  while (current && current !== document.body) {
    const style = window.getComputedStyle(current);
    const canScrollY =
      /(auto|scroll)/.test(style.overflowY) &&
      current.scrollHeight > current.clientHeight;
    const canScrollX =
      /(auto|scroll)/.test(style.overflowX) &&
      current.scrollWidth > current.clientWidth;
    if (canScrollY || canScrollX) return current;
    current = current.parentElement;
  }
  return null;
}

// 方向键长按（key repeat）时为 true：连续触发的平滑滚动会互相打断，改用瞬时滚动
let isKeyRepeat = false;

function getFocusScrollBehavior(): ScrollBehavior {
  return isKeyRepeat ? 'auto' : smoothScrollBehavior();
}

function scrollIntoScrollableParent(element: HTMLElement) {
  const parent = getScrollableParent(element);
  if (!parent) return false;

  const elementRect = element.getBoundingClientRect();
  const parentRect = parent.getBoundingClientRect();
  const padding = 16;
  const behavior = getFocusScrollBehavior();

  if (elementRect.top < parentRect.top + padding) {
    parent.scrollBy({
      top: elementRect.top - parentRect.top - padding,
      behavior,
    });
  } else if (elementRect.bottom > parentRect.bottom - padding) {
    parent.scrollBy({
      top: elementRect.bottom - parentRect.bottom + padding,
      behavior,
    });
  }

  if (elementRect.left < parentRect.left + padding) {
    parent.scrollBy({
      left: elementRect.left - parentRect.left - padding,
      behavior,
    });
  } else if (elementRect.right > parentRect.right - padding) {
    parent.scrollBy({
      left: elementRect.right - parentRect.right + padding,
      behavior,
    });
  }

  return true;
}

// 一次性算出最终滚动位置：先滚内层容器（并累计它们造成的位移），再对 window 只调用一次 scrollTo，
// 避免 scrollIntoView 平滑滚动进行中再按中途位置二次 scrollBy 造成抖动。
function scrollElementIntoViewOnce(element: HTMLElement) {
  const behavior = getFocusScrollBehavior();
  const rect = element.getBoundingClientRect();
  let top = rect.top;
  let bottom = rect.bottom;
  let left = rect.left;
  let right = rect.right;

  let parent = getScrollableParent(element);
  while (parent) {
    const parentRect = parent.getBoundingClientRect();
    let dx = 0;
    let dy = 0;

    if (top < parentRect.top) dy = top - parentRect.top;
    else if (bottom > parentRect.bottom) dy = bottom - parentRect.bottom;

    if (left < parentRect.left) dx = left - parentRect.left;
    else if (right > parentRect.right) dx = right - parentRect.right;

    if (dx !== 0 || dy !== 0) {
      parent.scrollBy({ left: dx, top: dy, behavior });
      top -= dy;
      bottom -= dy;
      left -= dx;
      right -= dx;
    }
    parent = getScrollableParent(parent);
  }

  const safeTop = 150;
  const safeBottom = window.innerHeight - 96;
  let delta = 0;
  if (top < safeTop) delta = top - safeTop;
  else if (bottom > safeBottom) delta = bottom - safeBottom;

  if (delta !== 0) {
    window.scrollTo({ top: window.scrollY + delta, behavior });
  }
}

function isTopNavigationElement(element: HTMLElement) {
  return Boolean(element.closest('header'));
}

function getTopNavigationElements() {
  const header = document.querySelector<HTMLElement>('header');
  if (!header) return [];

  return Array.from(header.querySelectorAll<HTMLElement>(focusableSelector))
    .filter((element) => !element.closest('[data-tv-no-focus="true"]'))
    .filter(isVisible);
}

function getContentFocusableElements() {
  const scopedElements = getScopedFocusableElements();
  if (scopedElements) return scopedElements;

  return Array.from(document.querySelectorAll<HTMLElement>(focusableSelector))
    .filter((element) => !element.closest('header'))
    .filter((element) => !element.closest('[data-tv-remote]'))
    .filter((element) => !element.closest('[data-tv-no-focus="true"]'))
    .filter(isVisible);
}

function focusNearestTopNavigationElement(active: HTMLElement) {
  const topNavigationElements = getTopNavigationElements();
  if (topNavigationElements.length === 0) return false;

  const pathname = window.location.pathname;
  const activeNavigationElement = topNavigationElements.find((element) => {
    if (!(element instanceof HTMLAnchorElement)) return false;
    const href = element.getAttribute('href');
    if (!href) return false;
    return href === '/tv'
      ? pathname === '/tv'
      : pathname === href || pathname.startsWith(`${href}/`);
  });

  if (activeNavigationElement) {
    focusElement(activeNavigationElement);
    return true;
  }

  const activeRect = active.getBoundingClientRect();
  const activeCenterX = activeRect.left + activeRect.width / 2;
  const bestNavigationElement =
    topNavigationElements.reduce<HTMLElement | null>((best, element) => {
      if (!best) return element;
      const rect = element.getBoundingClientRect();
      const bestRect = best.getBoundingClientRect();
      const distance = Math.abs(rect.left + rect.width / 2 - activeCenterX);
      const bestDistance = Math.abs(
        bestRect.left + bestRect.width / 2 - activeCenterX
      );
      return distance < bestDistance ? element : best;
    }, null);

  if (!bestNavigationElement) return false;
  focusElement(bestNavigationElement);
  return true;
}

function moveTopNavigationFocus(
  active: HTMLElement,
  direction: 'left' | 'right'
) {
  const topNavigationElements = getTopNavigationElements();
  const currentIndex = topNavigationElements.indexOf(active);
  if (currentIndex === -1) return false;

  const nextIndex =
    direction === 'right'
      ? Math.min(currentIndex + 1, topNavigationElements.length - 1)
      : Math.max(currentIndex - 1, 0);

  if (nextIndex === currentIndex) return true;

  focusElement(topNavigationElements[nextIndex]);
  return true;
}

function moveHorizontalRowFocus(
  active: HTMLElement,
  direction: 'left' | 'right'
) {
  const row = active.closest<HTMLElement>('[data-tv-focus-row="horizontal"]');
  if (!row) return false;

  const rowElements = Array.from(
    row.querySelectorAll<HTMLElement>(focusableSelector)
  )
    .filter((element) => !element.closest('[data-tv-no-focus="true"]'))
    .filter(isVisible);
  const currentIndex = rowElements.indexOf(active);
  if (currentIndex === -1) return false;

  const nextIndex =
    direction === 'right'
      ? Math.min(currentIndex + 1, rowElements.length - 1)
      : Math.max(currentIndex - 1, 0);

  if (nextIndex === currentIndex) return true;

  focusElement(rowElements[nextIndex]);
  return true;
}

function focusElement(element: HTMLElement) {
  element.focus({ preventScroll: true });

  const isInFixedChrome = Boolean(
    element.closest(
      'header, [data-tv-remote], [data-tv-player-control], [data-tv-player-root]'
    )
  );

  // 播放页浮层是 fixed/absolute，不能 scrollIntoView，否则会把全屏播放器滚出视口。
  if (!isInFixedChrome) {
    scrollElementIntoViewOnce(element);
  } else {
    scrollIntoScrollableParent(element);
  }
}

function moveSpatialFocus(
  direction: 'up' | 'down' | 'left' | 'right',
  lastFocused?: HTMLElement | null
) {
  const elements = getFocusableElements();
  if (elements.length === 0) return;

  const active =
    document.activeElement instanceof HTMLElement &&
    !document.activeElement.closest('[data-tv-remote]')
      ? document.activeElement
      : lastFocused && document.body.contains(lastFocused)
      ? lastFocused
      : null;

  if (!active || !elements.includes(active)) {
    focusElement(elements[0]);
    return;
  }

  if (
    (direction === 'left' || direction === 'right') &&
    isTopNavigationElement(active)
  ) {
    if (moveTopNavigationFocus(active, direction)) return;
  }

  if (direction === 'left' || direction === 'right') {
    if (moveHorizontalRowFocus(active, direction)) return;
  }

  if (direction === 'down' && isTopNavigationElement(active)) {
    const firstContentElement = getContentFocusableElements()[0];
    if (firstContentElement) {
      focusElement(firstContentElement);
      return;
    }
  }

  if (direction === 'up' && !isTopNavigationElement(active)) {
    const activeRect = active.getBoundingClientRect();
    const activeCenterY = activeRect.top + activeRect.height / 2;
    const hasContentAbove = getContentFocusableElements().some((element) => {
      if (element === active) return false;
      const rect = element.getBoundingClientRect();
      return rect.top + rect.height / 2 < activeCenterY - 8;
    });

    if (!hasContentAbove) {
      if (focusNearestTopNavigationElement(active)) return;
    }
  }

  const current = active.getBoundingClientRect();
  const cx = current.left + current.width / 2;
  const cy = current.top + current.height / 2;

  const candidates: Array<{ element: HTMLElement; score: number }> = [];

  for (const element of elements) {
    if (element === active) continue;
    const rect = element.getBoundingClientRect();
    const tx = rect.left + rect.width / 2;
    const ty = rect.top + rect.height / 2;
    const dx = tx - cx;
    const dy = ty - cy;

    const inDirection =
      direction === 'right'
        ? dx > 8 && Math.abs(dx) >= Math.abs(dy) * 0.25
        : direction === 'left'
        ? dx < -8 && Math.abs(dx) >= Math.abs(dy) * 0.25
        : direction === 'down'
        ? dy > 8 && Math.abs(dy) >= Math.abs(dx) * 0.25
        : dy < -8 && Math.abs(dy) >= Math.abs(dx) * 0.25;

    if (!inDirection) continue;

    const primary =
      direction === 'left' || direction === 'right'
        ? Math.abs(dx)
        : Math.abs(dy);
    const secondary =
      direction === 'left' || direction === 'right'
        ? Math.abs(dy)
        : Math.abs(dx);
    const score = primary + secondary * 2.4;

    candidates.push({ element, score });
  }

  let eligibleCandidates = candidates;
  if (direction === 'up' && !isTopNavigationElement(active)) {
    const contentCandidates = candidates.filter(
      ({ element }) => !isTopNavigationElement(element)
    );
    if (contentCandidates.length > 0) {
      eligibleCandidates = contentCandidates;
    }
  }

  const best = eligibleCandidates.reduce<{
    element: HTMLElement;
    score: number;
  } | null>(
    (currentBest, candidate) =>
      !currentBest || candidate.score < currentBest.score
        ? candidate
        : currentBest,
    null
  );

  if (best) focusElement(best.element);
}

function activateFocused() {
  const active = document.activeElement;
  if (active instanceof HTMLElement && !active.closest('[data-tv-remote]')) {
    active.click();
  }
}

function RemoteButton({
  label,
  onClick,
  onRepeat,
  repeatable = false,
  tone = 'media',
  className = '',
  children,
}: {
  label: string;
  onClick: () => void;
  onRepeat?: () => void;
  repeatable?: boolean;
  tone?: ApexButtonTone;
  className?: string;
  children: React.ReactNode;
}) {
  const delayRef = useRef<number | null>(null);
  const intervalRef = useRef<number | null>(null);

  const clearRepeat = () => {
    if (delayRef.current) window.clearTimeout(delayRef.current);
    if (intervalRef.current) window.clearInterval(intervalRef.current);
    delayRef.current = null;
    intervalRef.current = null;
  };

  useEffect(() => clearRepeat, []);

  const widthClass = /(^|\s)!?w-/.test(className) ? '' : '!w-full';
  const roundedClass = /(^|\s)!?rounded-/.test(className) ? '' : 'rounded-2xl';

  return (
    <ApexButton
      type='button'
      tone={tone}
      size='lg'
      iconOnly
      pull={false}
      aria-label={label}
      title={label}
      onClick={() => {
        if (!repeatable) onClick();
      }}
      onPointerDown={(event) => {
        event.preventDefault();
        if (!repeatable) return;
        onClick();
        clearRepeat();
        delayRef.current = window.setTimeout(() => {
          intervalRef.current = window.setInterval(onRepeat || onClick, 130);
        }, 360);
      }}
      onPointerUp={clearRepeat}
      onPointerCancel={clearRepeat}
      onPointerLeave={clearRepeat}
      onMouseDown={(event) => event.preventDefault()}
      className={`${widthClass} ${roundedClass} [backdrop-filter:none] [-webkit-backdrop-filter:none] shadow-lg shadow-black/30 focus-visible:ring-4 focus-visible:ring-apex-action/70 ${className}`.trim()}
    >
      {children}
    </ApexButton>
  );
}

export default function TVVirtualRemote() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const lastFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        !target.closest('[data-tv-remote]')
      ) {
        lastFocusedRef.current = target;
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'F1') {
        event.preventDefault();
        setOpen((value) => !value);
        return;
      }

      if (event.defaultPrevented) return;

      if (
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown' ||
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight'
      ) {
        // 播放页选集弹窗有自己的方向键导航和焦点陷阱；
        // 这里如果也执行全局空间焦点移动，会导致一次按键移动两格。
        if (document.querySelector('[data-tv-episode-panel]')) {
          return;
        }

        if (event.isComposing) {
          return;
        }

        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          active.closest('[data-tv-danmaku-settings]')
        ) {
          return;
        }

        if (
          active instanceof HTMLInputElement &&
          active.type === 'range' &&
          active.closest('[data-tv-danmaku-settings]')
        ) {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            return;
          }
        }

        if (
          active instanceof HTMLInputElement &&
          active.type === 'range' &&
          active.closest('[data-tv-no-focus="true"]')
        ) {
          return;
        }

        // Preserve text cursor editing inside text inputs / textareas:
        // ArrowLeft/Right move the caret within text and only leave at boundary.
        const isTextInput =
          (active instanceof HTMLInputElement &&
            !['range', 'checkbox', 'radio', 'button', 'submit', 'reset'].includes(
              active.type
            )) ||
          active instanceof HTMLTextAreaElement;
        if (isTextInput) {
          const valLen = active.value.length;
          const start = active.selectionStart;
          const end = active.selectionEnd;
          const hasSelection = start !== null && end !== null && start !== end;
          if (event.key === 'ArrowLeft') {
            if (valLen > 0 && (hasSelection || (start !== null && start > 0))) {
              return;
            }
          } else if (event.key === 'ArrowRight') {
            if (
              valLen > 0 &&
              (hasSelection || (end !== null && end < valLen))
            ) {
              return;
            }
          } else if (active instanceof HTMLTextAreaElement) {
            return;
          }
        }

        event.preventDefault();
        const direction = event.key.replace('Arrow', '').toLowerCase() as
          | 'up'
          | 'down'
          | 'left'
          | 'right';
        isKeyRepeat = event.repeat;
        moveSpatialFocus(direction, lastFocusedRef.current);
        return;
      }

      if (event.key === 'Enter') {
        const playerRoot = document.querySelector<HTMLElement>(
          '[data-tv-player-root]'
        );
        if (playerRoot?.dataset.tvControlsOpen === 'false') {
          return;
        }

        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          !active.closest('input, textarea, select') &&
          !active.closest('[data-tv-remote]')
        ) {
          event.preventDefault();
          activateFocused();
        }
        return;
      }

      if (event.key === 'Escape') {
        const path = window.location.pathname;
        const playerPage = path === '/tv/play' || path === '/tv/live/play';
        // 播放页需要优先用返回键关闭选集/频道面板，不能被全局遥控器直接 history.back。
        if (!playerPage) {
          event.preventDefault();
          window.history.back();
        }
        return;
      }

      if (event.key === 'Home') {
        event.preventDefault();
        router.push('/tv');
      }
    };

    document.addEventListener('focusin', onFocusIn);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [router]);

  if (!open) return null;

  return (
    <aside
      data-tv-remote
      aria-label='虚拟遥控器'
      className='ptv-content-in fixed bottom-3 right-3 z-[80] max-h-[calc(100dvh-24px)] w-[min(280px,calc(100vw-24px))] overflow-y-auto rounded-[30px] border border-white/12 bg-slate-950/90 p-4 text-white shadow-2xl shadow-black/70 backdrop-blur-2xl sm:bottom-6 sm:right-6 sm:rounded-[34px] sm:p-5'
    >
      <div className='mb-4 flex items-center justify-between gap-2'>
        <div className='min-w-0'>
          <div className='text-lg font-black sm:text-xl'>虚拟遥控器</div>
          <div className='text-xs text-slate-400 sm:text-sm'>F1 打开 / 关闭</div>
        </div>
        <RemoteButton
          label='关闭遥控器'
          tone='primary'
          onClick={() => setOpen(false)}
          className='!h-11 !w-11 shrink-0 rounded-full'
        >
          <Power className='h-5 w-5' />
        </RemoteButton>
      </div>

      <div className='grid grid-cols-3 gap-2.5 sm:gap-3'>
        <RemoteButton
          label='返回'
          onClick={() => fireTVRemoteKey('back')}
          className='!h-12 sm:!h-14'
        >
          <RotateCcw className='h-5 w-5 sm:h-6 sm:w-6' />
        </RemoteButton>
        <RemoteButton
          label='主页'
          onClick={() => fireTVRemoteKey('home')}
          className='!h-12 sm:!h-14'
        >
          <Home className='h-5 w-5 sm:h-6 sm:w-6' />
        </RemoteButton>
        <RemoteButton
          label='菜单'
          onClick={() => fireTVRemoteKey('menu')}
          className='!h-12 sm:!h-14'
        >
          <Menu className='h-5 w-5 sm:h-6 sm:w-6' />
        </RemoteButton>

        <div />
        <RemoteButton
          label='上'
          onClick={() => fireTVRemoteKey('up')}
          onRepeat={() => fireTVRemoteKey('up', true)}
          repeatable
          className='!h-14 sm:!h-16'
        >
          <ChevronUp className='h-8 w-8 sm:h-9 sm:w-9' />
        </RemoteButton>
        <div />

        <RemoteButton
          label='左'
          onClick={() => fireTVRemoteKey('left')}
          onRepeat={() => fireTVRemoteKey('left', true)}
          repeatable
          className='!h-14 sm:!h-16'
        >
          <ChevronLeft className='h-8 w-8 sm:h-9 sm:w-9' />
        </RemoteButton>
        <RemoteButton
          label='确认'
          tone='primary'
          onClick={() => fireTVRemoteKey('ok')}
          className='!h-14 rounded-full sm:!h-16'
        >
          <CornerDownLeft className='h-7 w-7 sm:h-8 sm:w-8' />
        </RemoteButton>
        <RemoteButton
          label='右'
          onClick={() => fireTVRemoteKey('right')}
          onRepeat={() => fireTVRemoteKey('right', true)}
          repeatable
          className='!h-14 sm:!h-16'
        >
          <ChevronRight className='h-8 w-8 sm:h-9 sm:w-9' />
        </RemoteButton>

        <div />
        <RemoteButton
          label='下'
          onClick={() => fireTVRemoteKey('down')}
          onRepeat={() => fireTVRemoteKey('down', true)}
          repeatable
          className='!h-14 sm:!h-16'
        >
          <ChevronDown className='h-8 w-8 sm:h-9 sm:w-9' />
        </RemoteButton>
        <div />
      </div>

      <div className='mt-3.5 rounded-2xl bg-white/[0.06] p-3 text-center text-xs text-slate-300 sm:mt-4 sm:text-sm'>
        点击按钮会向当前页面发送方向键 / Enter / Esc
      </div>
    </aside>
  );
}
