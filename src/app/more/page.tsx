'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';

import { useNavigationItems } from '@/components/NavigationItems';
import PageLayout from '@/components/PageLayout';

export default function MorePage() {
  const { primary, categories, personal, other } = useNavigationItems();
  const common = primary.filter((item) => ['/music/rankings', '/books', '/manga'].includes(item.href));
  const sections = [
    { id: 'common', title: '', items: common.filter(Boolean) },
    { id: 'categories', title: '影视分类', items: categories.filter(Boolean) },
    { id: 'personal', title: '我的', items: personal.filter(Boolean) },
    { id: 'other', title: '观看工具', items: other.filter(Boolean) },
  ].filter((section) => section.items.length > 0);
  return (
    <PageLayout activePath='/more'>
      <div className='ptv-more apex-more-page f1-more-page'>
        <div className='apex-page-heading'><h1>更多</h1><p>音乐、阅读与更多观看方式</p></div>
        {sections.length === 0 ? (
          <div className='mt-8 rounded-xl border border-dashed border-apex-line bg-apex-panel/60 px-6 py-12 text-center text-sm text-apex-muted'>
            暂无可用的更多入口
          </div>
        ) : (
          sections.map(({ id, title, items }, index) => (
            <section
              key={id}
              className={index === 0 ? 'mt-4' : 'mt-8'}
              aria-label={title || '常用功能'}
            >
              {title && <h2 className='mb-3 text-lg font-semibold'>{title}</h2>}
              <div className='apex-destination-grid'>
                {items.map(({ icon: Icon, label, href }) => (
                  <Link
                    key={href}
                    href={href}
                    prefetch={false}
                    className='ptv-more-card group flex min-h-16 items-center gap-3.5 rounded-xl border p-4 transition-[border-color,background-color,color,transform] duration-150 hover:border-apex-accent/45 hover:bg-apex-selected/40 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent focus-visible:ring-offset-2'
                  >
                    <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-apex-selected/70 text-apex-accent transition-colors duration-150 group-hover:bg-apex-selected'>
                      <Icon className='h-5 w-5 shrink-0' aria-hidden='true' />
                    </span>
                    <span className='min-w-0 flex-1 truncate font-medium text-apex-text'>
                      {label}
                    </span>
                    <ChevronRight
                      className='h-4 w-4 shrink-0 text-apex-muted transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-apex-accent'
                      aria-hidden='true'
                    />
                  </Link>
                ))}
              </div>
            </section>
          ))
        )}
      </div>
    </PageLayout>
  );
}
