'use client';

import ErrorNotice from '@/components/ErrorNotice';


import { readJsonResponse, reportAppError } from '@/lib/app-error';


import { CalendarDays, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { useAnimeSchedule } from '@/hooks/useAnimeSchedule';
import { ANIME_SCHEDULE_LABELS } from '@/lib/anime-schedule-source';
import { findBangumiTitleMatch } from '@/lib/anilist-schedule.client';

import TVCard from '@/components/tv/TVCard';
import TVLayout from '@/components/tv/TVLayout';
import TVRow from '@/components/tv/TVRow';
import { TVItem, TVSection } from '@/components/tv/types';

const weekdayMap: Record<string, string> = {
  Mon: '周一',
  Tue: '周二',
  Wed: '周三',
  Thu: '周四',
  Fri: '周五',
  Sat: '周六',
  Sun: '周日',
};

async function loadDouban(kind: 'movie' | 'tv', tag: string, type: TVItem['type']): Promise<TVItem[]> {
  const res = await fetch(`/api/douban?type=${kind}&tag=${encodeURIComponent(tag)}&pageSize=12`, { cache: 'no-store' });
  if (!res.ok) await readJsonResponse(res, "电视端");
  const data = await readJsonResponse<any>(res, "电视端");
  return (data.list || []).map((item: TVItem) => ({ ...item, type }));
}

export default function TVAnimePage() {
  const { schedule, titles, loading: scheduleLoading, error: scheduleError, reload: reloadSchedule } = useAnimeSchedule();
  const [rows, setRows] = useState<TVSection[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [activeDay, setActiveDay] = useState('');

  useEffect(() => {
    const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    setActiveDay(weekdays[new Date().getDay()]);
  }, []);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      setLoadError(null);
      const loadSection = (kind: 'movie' | 'tv', tag: string, type: TVItem['type']) => loadDouban(kind, tag, type).catch((error) => { if (alive) setLoadError(error); reportAppError(error, '电视动漫加载'); return [] as TVItem[]; });
      const [hotAnime, jpAnime, cnAnime, animeMovies] = await Promise.all([
        loadSection('tv', '动画', 'tv'),
        loadSection('tv', '日本动画', 'tv'),
        loadSection('tv', '国产动画', 'tv'),
        loadSection('movie', '动画', 'movie'),
      ]);
      if (!alive) return;
      setRows([
        { title: '热门动漫', subtitle: '热门动画与新番推荐', items: hotAnime },
        { title: '日本动画', subtitle: '番剧、经典与口碑动画', items: jpAnime },
        { title: '国产动画', subtitle: '国创动画专区', items: cnAnime },
        { title: '动画电影', subtitle: '适合大屏观看的剧场版', items: animeMovies },
      ].filter((section) => section.items.length > 0));
      setLoading(false);
    }
    load().catch((error) => { if (alive) setLoadError(error); reportAppError(error, '电视动漫加载'); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const calendar = useMemo(() => schedule?.data.days || [], [schedule]);
  const activeItems = useMemo<TVItem[]>(() => {
    const day = calendar.find((item) => item.en === activeDay);
    if (!day || !schedule) return [];
    const items = [...day.slots.flatMap((slot) => slot.items), ...(day.unknown || [])];
    const seen = new Set<string>();
    return items.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    }).map((item) => {
      const match = titles && findBangumiTitleMatch(item, titles);
      const title = item.name_cn || match?.name_cn || item.name;
      return {
        id: schedule.source + ':' + item.id,
        title,
        poster: item.images?.large || item.images?.common || item.images?.medium || item.images?.small || '',
        rate: item.rating || '新番',
        year: item.air_date?.split('-')[0] || '更新中',
        type: 'tv' as const,
        subtitle: [item.time, item.episode !== undefined ? `第 ${item.episode} 集` : item.scheduleLabel].filter(Boolean).join(' · '),
        href: `/tv/play?title=${encodeURIComponent(title)}&stype=tv`,
      };
    });
  }, [calendar, activeDay, schedule, titles]);

  return (
    <TVLayout>
      {scheduleError != null && <ErrorNotice error={scheduleError} context='电视番剧时刻表' onRetry={reloadSchedule} />}
      {loadError != null && <ErrorNotice error={loadError} context='电视动漫加载' onRetry={() => window.location.reload()} />}
      <section className='f1-tv-anime-browser rounded-[42px] border border-white/10 bg-slate-950/70 p-8 shadow-2xl shadow-black/60'>
        <div className='flex items-center gap-4'>
          <CalendarDays className='h-14 w-14 text-rose-500' />
          <div>
            <h1 className='text-6xl font-black'>动漫更新时间表</h1>
            <p className='mt-2 text-2xl text-slate-300'>按周查看新番放送，遥控器左右选择日期。</p>
          </div>
        </div>

        <div className='mt-8 flex justify-center gap-3 overflow-x-auto px-4 py-4 [scrollbar-width:none]'>
          {calendar.map((day) => (
            <button
              key={day.en}
              type='button'
              onClick={() => setActiveDay(day.en)}
              data-selected={activeDay === day.en}
              className={`tv-focusable cursor-pointer rounded-2xl px-7 py-4 text-2xl font-black outline-none transition ${
                activeDay === day.en
                  ? 'bg-rose-600 text-white'
                  : 'bg-white/8 text-slate-200 hover:bg-white/12'
              }`}
            >
              {weekdayMap[day.en] || day.en}
              <span className='ml-2 text-lg text-slate-300'>{day.slots.reduce((count, slot) => count + slot.items.length, 0) + (day.unknown?.length || 0)}</span>
            </button>
          ))}
        </div>
      </section>

      {loading || scheduleLoading ? (
        <div className='mt-16 flex items-center justify-center gap-4 text-2xl text-slate-300'>
          <Loader2 className='h-8 w-8 animate-spin' /> 正在加载动漫内容...
        </div>
      ) : (
        <>
          <section className='f1-tv-anime-schedule mt-10'>
            <div className='mb-5 flex items-end justify-between'>
              <div>
                <h2 className='text-4xl font-black tracking-tight text-white'>
                  {weekdayMap[activeDay] || activeDay} 更新
                </h2>
                <p className='mt-2 text-xl text-slate-400'>{schedule ? `数据来源：${ANIME_SCHEDULE_LABELS[schedule.source]}` : '当天放送的新番列表'}</p>
              </div>
            </div>
            {activeItems.length > 0 ? (
              <div className='flex gap-5 overflow-x-auto px-5 py-6 [scrollbar-width:none]'>
                {activeItems.map((item) => <TVCard key={item.id} item={item} />)}
              </div>
            ) : (
              <div className='rounded-3xl border border-white/10 bg-white/[0.04] p-8 text-2xl text-slate-300'>暂无更新时间表数据</div>
            )}
          </section>
          {rows.map((section) => <TVRow key={section.title} section={section} />)}
        </>
      )}
    </TVLayout>
  );
}
