'use client';

import { ArrowUp } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { smoothScrollBehavior } from '@/lib/motion';

import { ApexButton } from '@/components/ui/ApexButton';

const EXCLUDED_EXACT_PATHS = new Set([
  '/search',
  '/duanju',
  '/duanju/play',
  '/source-search',
  '/watch-room/screen',
  '/books/read',
  '/manga/read',
  '/login',
  '/register',
  '/qr-login',
  '/oidc-register',
]);

function getScrollTop(): number {
  if (typeof window === 'undefined') return 0;
  return Math.max(
    window.scrollY || 0,
    document.documentElement?.scrollTop || 0,
    document.body?.scrollTop || 0
  );
}

export default function BackToTopButton() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);

  const isExcluded =
    !pathname ||
    EXCLUDED_EXACT_PATHS.has(pathname) ||
    pathname.startsWith('/tv');

  useEffect(() => {
    if (isExcluded) {
      setVisible(false);
      return;
    }

    const update = () => {
      const shouldShow = getScrollTop() > 360;
      setVisible((prev) => (prev === shouldShow ? prev : shouldShow));
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    document.body?.addEventListener('scroll', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      document.body?.removeEventListener('scroll', update);
    };
  }, [isExcluded, pathname]);

  if (isExcluded) return null;

  const handleScrollToTop = () => {
    const behavior = smoothScrollBehavior();
    try {
      window.scrollTo({ top: 0, behavior });
      document.documentElement?.scrollTo({ top: 0, behavior });
      document.body?.scrollTo({ top: 0, behavior });
    } catch {
      window.scrollTo(0, 0);
      if (document.documentElement) document.documentElement.scrollTop = 0;
      if (document.body) document.body.scrollTop = 0;
    }
  };

  return (
    <div
      className={`f1-back-to-top fixed right-3.5 bottom-[calc(var(--apex-nav-mobile,56px)+env(safe-area-inset-bottom)+28px)] md:right-6 md:bottom-6 z-[75] transition-[opacity,transform] duration-200 ease-[var(--f1-ease-enter)] ${
        visible
          ? 'opacity-100 translate-y-0 pointer-events-auto'
          : 'opacity-0 translate-y-2.5 pointer-events-none'
      }`}
    >
      <ApexButton
        type='button'
        tone='surface'
        iconOnly
        size='md'
        pull={false}
        touchExpand
        onClick={handleScrollToTop}
        tabIndex={visible ? 0 : -1}
        aria-hidden={!visible}
        aria-label='返回顶部'
        title='返回顶部'
        className='group'
        icon={
          <ArrowUp
            size={18}
            aria-hidden='true'
            className='transition-transform duration-150 group-hover:-translate-y-0.5'
          />
        }
      />
    </div>
  );
}
