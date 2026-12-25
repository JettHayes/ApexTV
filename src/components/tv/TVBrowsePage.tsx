'use client';

import { Film, Loader2, PlayCircle, RotateCcw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import ErrorNotice from '@/components/ErrorNotice';
import { ApexButton } from '@/components/ui/ApexButton';
import { readJsonResponse, reportAppError } from '@/lib/app-error';
import { processImageUrl } from '@/lib/utils';

import TVLayout from './TVLayout';
import TVRow from './TVRow';
import { TVItem, TVSection } from './types';

async function loadDouban(kind: 'movie' | 'tv', tag: string, type: TVItem['type']): Promise<TVItem[]> {
  const res = await fetch(`/api/douban?type=${kind}&tag=${encodeURIComponent(tag)}&pageSize=12`, { cache: 'no-store' });
  if (!res.ok) await readJsonResponse(res, "电视端");
  const data = await readJsonResponse<any>(res, "电视端");
  return (data.list || []).map((item: TVItem) => ({ ...item, type }));
}

export default function TVBrowsePage({
  title,
  subtitle,
  heroTitle,
  heroSubtitle,
  sections,
}: {
  title: string;
  subtitle: string;
  heroTitle?: string;
  heroSubtitle?: string;
  sections: Array<{ title: string; subtitle?: string; kind: 'movie' | 'tv'; tag: string; type: TVItem['type']; href?: string }>;
}) {
  const [rows, setRows] = useState<TVSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [activeCategory, setActiveCategory] = useState<string>('全部');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setLoadError(null);
    setActiveCategory('全部');
    Promise.allSettled(sections.map(async (section) => ({
      title: section.title,
      subtitle: section.subtitle,
      href: section.href,
      items: await loadDouban(section.kind, section.tag, section.type),
    }))).then((results) => {
      if (!alive) return;
      const failed = results.find((result) => result.status === 'rejected');
      if (failed?.status === 'rejected') { setLoadError(failed.reason); reportAppError(failed.reason, '电视分类加载'); }
      const next = results.reduce<TVSection[]>((acc, result) => {
        if (result.status === 'fulfilled' && result.value.items.length > 0) {
          acc.push(result.value);
        }
        return acc;
      }, []);
      setRows(next);
      setLoading(false);
    });
    return () => { alive = false; };
  }, [sections]);

  const categories = useMemo(
    () => ['全部', ...sections.map((section) => section.title)],
    [sections]
  );

  const visibleRows = useMemo(
    () => activeCategory === '全部' ? rows : rows.filter((row) => row.title === activeCategory),
    [activeCategory, rows]
  );

  const hero = visibleRows[0]?.items[0] || rows[0]?.items[0];
  const heroPoster = hero?.poster && !heroImgFailed ? processImageUrl(hero.poster) : '';

  useEffect(() => {
    setHeroImgFailed(false);
  }, [hero?.poster]);

  return (
    <TVLayout>
      <section className='f1-tv-feature f1-tv-browse-feature relative overflow-hidden border border-white/10 bg-slate-950/70 p-10'>
        <div className='absolute inset-0 opacity-35 pointer-events-none' aria-hidden='true'>
          {heroPoster ? (
            <img
              src={heroPoster}
              alt=''
              onError={() => setHeroImgFailed(true)}
              className='h-full w-full object-cover blur-sm'
            />
          ) : (
            <div className='h-full w-full bg-gradient-to-br from-slate-800 via-slate-900 to-black' />
          )}
          <div className='absolute inset-0 bg-gradient-to-r from-black via-black/80 to-transparent' />
        </div>
        <div className='relative max-w-4xl py-12'>
          <p className='mb-4 inline-flex rounded-full bg-apex-action px-5 py-2 text-xl font-bold text-apex-action-ink'>{title}</p>
          <h1 className='line-clamp-2 break-words text-7xl font-black tracking-tight text-white drop-shadow-2xl'>{heroTitle || hero?.title || title}</h1>
          <p className='mt-5 line-clamp-3 max-w-3xl text-2xl leading-relaxed text-slate-200'>{heroSubtitle || subtitle}</p>
          {hero && (
            <ApexButton
              asChild
              tone='primary'
              size='md'
              pull={false}
              className='tv-focusable f1-tv-feature-action'
            >
              <Link href={'/tv/detail?' + new URLSearchParams({ title: hero.title, ...(hero.year ? { year: hero.year } : {}), ...(hero.type ? { stype: hero.type } : {}) })}>
                <PlayCircle className='h-6 w-6' aria-hidden='true' />
                <span>查看详情</span>
              </Link>
            </ApexButton>
          )}
        </div>
      </section>

      {categories.length > 2 && (
        <div
          role='toolbar'
          aria-label={`${title}分类筛选`}
          data-tv-focus-row='horizontal'
          className='f1-tv-browse-filters mt-6 flex gap-3 overflow-x-auto [scrollbar-width:none]'
        >
          {categories.map((category) => {
            const selected = activeCategory === category;
            return (
              <ApexButton
                key={category}
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={() => setActiveCategory(category)}
                data-selected={selected}
                aria-pressed={selected}
                className={`tv-focusable !h-auto shrink-0 rounded-xl px-5 py-3 text-lg font-bold outline-none ${
                  selected ? 'bg-apex-selected text-apex-accent' : ''
                }`}
              >
                {category}
              </ApexButton>
            );
          })}
        </div>
      )}

      {loadError != null && <ErrorNotice error={loadError} context='电视分类加载' onRetry={() => window.location.reload()} />}
      {loading ? (
        <div className='mt-16 flex items-center justify-center gap-4 text-2xl text-slate-300'>
          <Loader2 className='h-8 w-8 animate-spin' /> 正在加载大屏内容...
        </div>
      ) : visibleRows.length > 0 ? (
        visibleRows.map((section) => <TVRow key={section.title} section={section} />)
      ) : (
        <section className='f1-tv-empty-state mt-10 flex flex-col items-center justify-center gap-4 rounded-2xl border border-white/10 p-10 text-center'>
          <Film className='h-12 w-12 opacity-60' aria-hidden='true' />
          <p className='text-2xl font-bold'>
            {activeCategory === '全部' ? `暂无${title}内容` : `「${activeCategory}」分类暂无内容`}
          </p>
          <div className='flex flex-wrap justify-center gap-3'>
            {activeCategory !== '全部' && (
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={() => setActiveCategory('全部')}
                className='tv-focusable !h-auto rounded-xl px-6 py-3 text-lg font-bold'
              >
                查看全部{title}
              </ApexButton>
            )}
            <ApexButton
              type='button'
              tone='primary'
              size='md'
              pull={false}
              onClick={() => window.location.reload()}
              icon={<RotateCcw className='h-5 w-5' aria-hidden='true' />}
              iconPosition='start'
              className='tv-focusable !h-auto rounded-xl px-6 py-3 text-lg font-bold'
            >
              重新加载
            </ApexButton>
          </div>
        </section>
      )}
    </TVLayout>
  );
}
