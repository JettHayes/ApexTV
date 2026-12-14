'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { RefObject } from 'react';

import { smoothScrollBehavior } from '@/lib/motion';

import { LIBRARY_MUTED } from '@/components/media/library';
import { ApexButton } from '@/components/ui/ApexButton';

function scrollListToTop(scrollTargetRef?: RefObject<HTMLElement | null>) {
  const behavior = smoothScrollBehavior();
  if (scrollTargetRef?.current) {
    scrollTargetRef.current.scrollIntoView({ behavior, block: 'start' });
    return;
  }
  window.scrollTo({ top: 0, behavior });
  if (document.documentElement.scrollTop > 0) {
    document.documentElement.scrollTo({ top: 0, behavior });
  }
  if (document.body.scrollTop > 0) {
    document.body.scrollTo({ top: 0, behavior });
  }
}

export default function BooksPagination({
  page,
  total,
  pageSize,
  onChange,
  scrollTargetRef,
}: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
  scrollTargetRef?: RefObject<HTMLElement | null>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1) return null;
  const current = Math.min(page, pages);
  const changePage = (next: number) => {
    onChange(next);
    window.requestAnimationFrame(() => scrollListToTop(scrollTargetRef));
  };
  return (
    <nav
      aria-label='书籍列表分页'
      className='flex flex-wrap items-center justify-between gap-3 border-t border-library-edge pt-5 dark:border-library-night-edge'
    >
      <span className={'text-sm tabular-nums ' + LIBRARY_MUTED}>
        {current} / {pages} 页 · 共 {total} 项
      </span>
      <div className='flex items-center gap-2'>
        <ApexButton
          tone='surface'
          size='md'
          touchExpand
          aria-label='上一页'
          disabled={current <= 1}
          icon={<ChevronLeft aria-hidden='true' />}
          iconPosition='start'
          onClick={() => changePage(current - 1)}
          className='min-h-[40px]'
        >
          上一页
        </ApexButton>
        <ApexButton
          tone='surface'
          size='md'
          touchExpand
          aria-label='下一页'
          disabled={current >= pages}
          icon={<ChevronRight aria-hidden='true' />}
          iconPosition='end'
          onClick={() => changePage(current + 1)}
          className='min-h-[40px]'
        >
          下一页
        </ApexButton>
      </div>
    </nav>
  );
}
