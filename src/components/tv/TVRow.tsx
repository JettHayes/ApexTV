'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

import { ApexButton } from '@/components/ui/ApexButton';

import TVCard from './TVCard';
import { TVSection } from './types';

export default function TVRow({ section }: { section: TVSection }) {
  return (
    <section className='f1-tv-row' data-layout={section.layout || 'poster'}>
      <div className='f1-tv-row-heading flex items-end justify-between gap-4'>
        <div className='min-w-0'>
          <h2 className='f1-tv-section-heading font-bold tracking-tight'>{section.title}</h2>
          {section.subtitle && <p className='mt-2 truncate text-xl text-apex-muted'>{section.subtitle}</p>}
        </div>
        {section.href && (
          <ApexButton
            asChild
            tone='surface'
            size='md'
            pull={false}
            icon={<ChevronRight className='h-6 w-6' aria-hidden='true' />}
            iconPosition='end'
            className='tv-focusable !h-auto shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-xl font-semibold'
          >
            <Link href={section.href}>查看更多</Link>
          </ApexButton>
        )}
      </div>
      <div data-tv-focus-row='horizontal' className='f1-tv-row-track flex gap-5 overflow-x-auto [scrollbar-width:none]'>
        {section.items.map((item) => <TVCard landscape={section.layout === 'continue'} key={`${section.title}-${item.id}`} item={item} />)}
      </div>
    </section>
  );
}
