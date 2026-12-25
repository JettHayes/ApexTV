'use client';

import { BookmarkCheck, BookmarkPlus } from 'lucide-react';

import { cn } from '@/lib/cn';

import { ApexButton } from '@/components/ui/ApexButton';

/**
 * 封面右下角的书架开关，书墙（推荐页）与搜索结果共用。
 * 封面之上统一采用 ApexButton media 透光毛玻璃，已收藏切换为品牌强调底色。
 */
export default function ShelfChipButton({
  active,
  onClick,
  className,
}: {
  active: boolean;
  onClick: () => void | Promise<void>;
  className?: string;
}) {
  return (
    <ApexButton
      tone='media'
      size='md'
      iconOnly
      pull={false}
      touchExpand
      data-button='true'
      aria-pressed={active}
      aria-label={active ? '移出书架' : '加入书架'}
      onClick={() => onClick()}
      className={cn(
        'h-11 w-11 shadow-md',
        active &&
          '!border-transparent !bg-library-action !bg-none !text-library-action-ink hover:!bg-[var(--ptv-action-hover)] hover:!text-library-action-ink',
        className
      )}
    >
      {active ? (
        <BookmarkCheck className='h-4 w-4' aria-hidden='true' />
      ) : (
        <BookmarkPlus className='h-4 w-4' aria-hidden='true' />
      )}
    </ApexButton>
  );
}
