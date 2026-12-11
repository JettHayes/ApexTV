'use client';

import { ArrowUpRight, Search, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';

import { reportAppError } from '@/lib/app-error';
import { getDoubanCategories } from '@/lib/douban.client';
import { readLocalSetting } from '@/lib/local-settings';
import { DoubanItem } from '@/lib/types';

import ProxyImage from './ProxyImage';

type DiscoveryItem = DoubanItem & { kind: 'movie' | 'tv' };
const CACHE_KEY = 'apex:search-discovery:v1';
const CACHE_TTL = 10 * 60 * 1000;

export default function SearchDiscovery({ onSelect }: { onSelect: (title: string) => void }) {
  const [items, setItems] = useState<DiscoveryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [scopeRevision, setScopeRevision] = useState(0);

  useEffect(() => {
    const update = () => setScopeRevision((value) => value + 1);
    const onStorage = (event: StorageEvent) => { if (!event.key || event.key === 'homeModules') update(); };
    window.addEventListener('homeModulesUpdated', update);
    window.addEventListener('storage', onStorage);
    return () => { window.removeEventListener('homeModulesUpdated', update); window.removeEventListener('storage', onStorage); };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setItems([]);
    const enabled = new Set(readLocalSetting('homeModules').filter((item) => item.enabled).map((item) => item.id));
    const kinds = (['movie', 'tv'] as const).filter((kind) => enabled.has(kind === 'movie' ? 'hotMovies' : 'hotTvShows'));
    const scope = kinds.join(',');
    const validItems = (data: unknown): data is DiscoveryItem[] => Array.isArray(data) && data.every((item) => item && typeof item.title === 'string' && typeof item.poster === 'string' && (item.kind === 'movie' || item.kind === 'tv'));

    const load = async () => {
      try {
        try {
          const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
          if (cached?.scope === scope && Date.now() - cached.timestamp < CACHE_TTL && validItems(cached.items) && cached.items.length > 0) {
            setItems(cached.items.slice(0, 6));
            return;
          }
        } catch { /* 浏览器缓存不可用时继续读取真实数据。 */ }

        const groups = await Promise.all(kinds.map(async (kind) => {
          try {
            const cacheKey = kind === 'movie' ? 'homepage_movies' : 'homepage_tvshows';
            try {
              const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
              if (cached && Date.now() - cached.timestamp < 60 * 60 * 1000 && Array.isArray(cached.data) && cached.data.length) {
                return cached.data.filter((item: DoubanItem) => item?.title && item.poster).slice(0, 6).map((item: DoubanItem) => ({ ...item, kind }));
              }
            } catch { /* 与首页共用缓存格式，不覆盖首页的完整片单。 */ }
            const result = await getDoubanCategories({ kind, category: kind === 'movie' ? '热门' : 'tv', type: kind === 'movie' ? '全部' : 'tv', pageLimit: 6 });
            if (result.code !== 200 || !Array.isArray(result.list)) {
              if (!cancelled) reportAppError({ code: result.code !== 200 ? result.code : 'INVALID_RESPONSE', message: result.message || '发现内容的数据结构不完整' }, '加载搜索发现内容', { level: 'warn' });
              return [];
            }
            return result.list.filter((item) => item.title && item.poster).map((item) => ({ ...item, kind }));
          } catch (error) {
            if (!cancelled) reportAppError(error, '加载搜索发现内容', { level: 'warn' });
            return [];
          }
        }));
        if (cancelled) return;
        const selected: DiscoveryItem[] = [];
        const seen = new Set<string>();
        for (let index = 0; index < 6; index++) {
          for (const group of groups) {
            const item = group[index];
            if (!item || selected.length >= 6) continue;
            const key = item.id ? `douban:${item.id}` : `${item.title}:${item.year}`;
            if (seen.has(key)) continue;
            seen.add(key);
            selected.push(item);
          }
        }
        setItems(selected);
        if (selected.length > 0) {
          try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ scope, timestamp: Date.now(), items: selected })); } catch { /* 不阻塞搜索。 */ }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [scopeRevision]);

  if (!loading && items.length === 0) return null;

  return <section className='f1-search-discovery ptv-content-in' aria-labelledby='search-discovery-title' aria-busy={loading}>
    <header className='f1-search-discovery-heading'>
      <div><span className='f1-search-eyebrow'>DISCOVER</span><h2 id='search-discovery-title'><Sparkles size={18} aria-hidden />发现好片</h2></div>
      <span>从热门片名开始</span>
    </header>
    {items.length > 0 && <div className='f1-discovery-queries' aria-label='试试这些片名'>
      <span>试试</span>{items.slice(0, 4).map((item) => <button type='button' key={`${item.kind}-${item.id}`} onClick={() => onSelect(item.title)}><Search size={13} aria-hidden /><span>{item.title}</span></button>)}
    </div>}
    <div className='f1-discovery-grid'>
      {loading && items.length === 0 ? Array.from({ length: 6 }, (_, index) => <div key={index} className='f1-discovery-skeleton apex-skeleton' aria-hidden />) : items.map((item) => <button type='button' key={`${item.kind}-${item.id}`} className='f1-discovery-card' onClick={() => onSelect(item.title)} aria-label={`搜索 ${item.title}`}>
        <div className='f1-discovery-poster'><ProxyImage originalSrc={item.poster} alt='' loading='lazy' /><span className='f1-discovery-kind'>{item.kind === 'movie' ? '电影' : '剧集'}</span><span className='f1-discovery-action'><Search size={16} aria-hidden />搜索此片<ArrowUpRight size={14} aria-hidden /></span></div>
        <strong>{item.title}</strong><span className='f1-discovery-meta'>{item.year || '年份待补充'}{Number(item.rate) > 0 && <span>★ {item.rate}</span>}</span>
      </button>)}
    </div>
  </section>;
}
