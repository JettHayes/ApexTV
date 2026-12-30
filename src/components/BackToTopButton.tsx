'use client';

import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { F1_DUR, F1_EASE, smoothScrollBehavior } from '@/lib/motion';

import { AnimatedArrowUpIcon } from '@/components/motion';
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
  const [hovered, setHovered] = useState(false);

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
    setHovered(false);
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
    <AnimatePresence onExitComplete={() => setHovered(false)}>
      {visible && (
        <m.div
          key='back-to-top'
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 10 }}
          transition={{ duration: F1_DUR.enter, ease: F1_EASE.enter }}
          className='f1-back-to-top fixed right-[calc(0.875rem+env(safe-area-inset-right))] bottom-[calc(var(--apex-nav-mobile,56px)+env(safe-area-inset-bottom)+28px)] md:right-[calc(1.5rem+env(safe-area-inset-right))] md:bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-[75]'
        >
          <ApexButton
            type='button'
            tone='surface'
            iconOnly
            size='md'
            pull={false}
            touchExpand
            onClick={handleScrollToTop}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
            onFocus={() => setHovered(true)}
            onBlur={() => setHovered(false)}
            aria-label='返回顶部'
            title='返回顶部'
            icon={<AnimatedArrowUpIcon nudged={hovered} size={18} />}
          />
        </m.div>
      )}
    </AnimatePresence>
  );
}
