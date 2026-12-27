'use client';

import {
  ArrowUpRight,
  Bot,
  Cat,
  Clapperboard,
  Clover,
  Compass,
  Film,
  Flame,
  ListVideo,
  Search,
  Sparkles,
  Tv,
} from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { GlassTabs } from '@/components/liquid-glass';
import { ApexButton } from '@/components/ui/ApexButton';
import { reportAppError } from '@/lib/app-error';
import { getDoubanCategories, getDoubanRecommends } from '@/lib/douban.client';
import { readLocalSetting } from '@/lib/local-settings';
import { DoubanItem } from '@/lib/types';

import ProxyImage from './ProxyImage';

type DiscoveryCategory = 'movie' | 'tv' | 'show' | 'anime';
type DiscoveryTab = 'all' | DiscoveryCategory;
type DiscoveryItem = DoubanItem & { kind: DiscoveryCategory };
type DiscoveryBuckets = Record<DiscoveryCategory, DiscoveryItem[]>;

interface SearchDiscoveryProps {
  onSelect: (title: string) => void;
  sourceSearchEnabled?: boolean;
  aiEnabled?: boolean;
}

const CACHE_KEY = 'apex:search-discovery:v2';
const CACHE_TTL = 10 * 60 * 1000;
const GRID_LIMIT = 12;
const TRENDING_LIMIT = 6;

const CATEGORY_ORDER: DiscoveryCategory[] = ['movie', 'tv', 'anime', 'show'];

const CATEGORY_META: Record<
  DiscoveryCategory,
  { label: string; moduleId: string; localCacheKey?: string }
> = {
  movie: { label: '电影', moduleId: 'hotMovies', localCacheKey: 'homepage_movies' },
  tv: { label: '剧集', moduleId: 'hotTvShows', localCacheKey: 'homepage_tvshows' },
  anime: { label: '动漫', moduleId: 'bangumiCalendar' },
  show: { label: '综艺', moduleId: 'hotVarietyShows', localCacheKey: 'homepage_variety' },
};

const EMPTY_BUCKETS: DiscoveryBuckets = {
  movie: [],
  tv: [],
  show: [],
  anime: [],
};

function isValidItem(item: unknown): item is DiscoveryItem {
  if (!item || typeof item !== 'object') return false;
  const record = item as Record<string, unknown>;
  return (
    typeof record.title === 'string' &&
    record.title.trim().length > 0 &&
    typeof record.poster === 'string' &&
    record.poster.trim().length > 0 &&
    (record.kind === 'movie' ||
      record.kind === 'tv' ||
      record.kind === 'show' ||
      record.kind === 'anime')
  );
}

function isValidBuckets(data: unknown): data is DiscoveryBuckets {
  if (!data || typeof data !== 'object') return false;
  const record = data as Record<string, unknown>;
  return CATEGORY_ORDER.every(
    (kind) => Array.isArray(record[kind]) && record[kind].every(isValidItem)
  );
}

function itemKey(item: DiscoveryItem): string {
  return item.id ? `douban:${item.id}` : `${item.title}:${item.year || ''}`;
}

export default function SearchDiscovery({
  onSelect,
  sourceSearchEnabled = false,
  aiEnabled = false,
}: SearchDiscoveryProps) {
  const [buckets, setBuckets] = useState<DiscoveryBuckets>(EMPTY_BUCKETS);
  const [activeTab, setActiveTab] = useState<DiscoveryTab>('all');
  const [loading, setLoading] = useState(true);
  const [scopeRevision, setScopeRevision] = useState(0);

  useEffect(() => {
    const update = () => setScopeRevision((value) => value + 1);
    const onStorage = (event: StorageEvent) => {
      if (!event.key || event.key === 'homeModules') update();
    };
    window.addEventListener('homeModulesUpdated', update);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('homeModulesUpdated', update);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setBuckets(EMPTY_BUCKETS);

    const enabled = new Set(
      readLocalSetting('homeModules')
        .filter((item) => item.enabled)
        .map((item) => item.id)
    );
    const kinds = CATEGORY_ORDER.filter((kind) =>
      enabled.has(CATEGORY_META[kind].moduleId)
    );
    const scope = kinds.join(',');

    if (kinds.length === 0) {
      setLoading(false);
      return;
    }

    const load = async () => {
      try {
        try {
          const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
          if (
            cached?.scope === scope &&
            Date.now() - cached.timestamp < CACHE_TTL &&
            isValidBuckets(cached.buckets)
          ) {
            const totalCached = CATEGORY_ORDER.reduce(
              (sum, kind) => sum + cached.buckets[kind].length,
              0
            );
            if (totalCached > 0) {
              setBuckets(cached.buckets);
              return;
            }
          }
        } catch {
          /* 浏览器缓存不可用时继续读取真实数据。 */
        }

        const nextBuckets: DiscoveryBuckets = {
          movie: [],
          tv: [],
          show: [],
          anime: [],
        };

        await Promise.all(
          kinds.map(async (kind) => {
            try {
              const localCacheKey = CATEGORY_META[kind].localCacheKey;
              if (localCacheKey) {
                try {
                  const cached = JSON.parse(
                    localStorage.getItem(localCacheKey) || 'null'
                  );
                  if (
                    cached &&
                    Date.now() - cached.timestamp < 60 * 60 * 1000 &&
                    Array.isArray(cached.data) &&
                    cached.data.length > 0
                  ) {
                    nextBuckets[kind] = cached.data
                      .filter((item: DoubanItem) => item?.title && item.poster)
                      .slice(0, GRID_LIMIT)
                      .map((item: DoubanItem) => ({ ...item, kind }));
                    return;
                  }
                } catch {
                  /* 与首页共用缓存格式，不覆盖首页的完整片单。 */
                }
              }

              const result =
                kind === 'anime'
                  ? await getDoubanRecommends({
                      kind: 'tv',
                      category: '动画',
                      format: '电视剧',
                      pageLimit: GRID_LIMIT,
                    })
                  : await getDoubanCategories({
                      kind: kind === 'movie' ? 'movie' : 'tv',
                      category:
                        kind === 'movie'
                          ? '热门'
                          : kind === 'show'
                          ? 'show'
                          : 'tv',
                      type:
                        kind === 'movie'
                          ? '全部'
                          : kind === 'show'
                          ? 'show'
                          : 'tv',
                      pageLimit: GRID_LIMIT,
                    });

              if (result.code !== 200 || !Array.isArray(result.list)) {
                if (!cancelled) {
                  reportAppError(
                    {
                      code: result.code !== 200 ? result.code : 'INVALID_RESPONSE',
                      message: result.message || '发现内容的数据结构不完整',
                    },
                    '加载搜索发现内容',
                    { level: 'warn' }
                  );
                }
                return;
              }

              nextBuckets[kind] = result.list
                .filter((item) => item?.title && item.poster)
                .slice(0, GRID_LIMIT)
                .map((item) => ({ ...item, kind }));
            } catch (error) {
              if (!cancelled) {
                reportAppError(error, '加载搜索发现内容', { level: 'warn' });
              }
            }
          })
        );

        if (cancelled) return;
        setBuckets(nextBuckets);
        const total = CATEGORY_ORDER.reduce(
          (sum, kind) => sum + nextBuckets[kind].length,
          0
        );
        if (total > 0) {
          try {
            sessionStorage.setItem(
              CACHE_KEY,
              JSON.stringify({
                scope,
                timestamp: Date.now(),
                buckets: nextBuckets,
              })
            );
          } catch {
            /* 不阻塞搜索。 */
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [scopeRevision]);

  const availableCategories = useMemo(
    () => CATEGORY_ORDER.filter((kind) => buckets[kind].length > 0),
    [buckets]
  );

  useEffect(() => {
    if (activeTab !== 'all' && !availableCategories.includes(activeTab)) {
      setActiveTab('all');
    }
  }, [activeTab, availableCategories]);

  const interleavedAll = useMemo(() => {
    const selected: DiscoveryItem[] = [];
    const seen = new Set<string>();
    const maxLen = Math.max(
      0,
      ...availableCategories.map((kind) => buckets[kind].length)
    );
    for (let index = 0; index < maxLen && selected.length < GRID_LIMIT; index++) {
      for (const kind of availableCategories) {
        const item = buckets[kind][index];
        if (!item || selected.length >= GRID_LIMIT) continue;
        const key = itemKey(item);
        if (seen.has(key)) continue;
        seen.add(key);
        selected.push(item);
      }
    }
    return selected;
  }, [availableCategories, buckets]);

  const activeItems = useMemo(() => {
    if (activeTab === 'all') return interleavedAll;
    return buckets[activeTab].slice(0, GRID_LIMIT);
  }, [activeTab, buckets, interleavedAll]);

  const trendingItems = useMemo(() => {
    const pool =
      activeTab === 'all'
        ? (() => {
            const merged: DiscoveryItem[] = [];
            const seen = new Set<string>();
            for (const kind of availableCategories) {
              for (const item of buckets[kind]) {
                const key = itemKey(item);
                if (seen.has(key)) continue;
                seen.add(key);
                merged.push(item);
              }
            }
            return merged;
          })()
        : buckets[activeTab];

    return pool
      .map((item, idx) => ({
        item,
        idx,
        score: Number.parseFloat(item.rate || '0') || 0,
      }))
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.idx - b.idx;
      })
      .slice(0, TRENDING_LIMIT)
      .map((entry) => entry.item);
  }, [activeTab, availableCategories, buckets]);

  const channelShortcuts = useMemo(() => {
    const base = [
      { icon: Film, label: '电影库', desc: '院线与口碑佳作', href: '/douban?type=movie' },
      { icon: Tv, label: '剧集库', desc: '热播国产与海外剧', href: '/douban?type=tv' },
      { icon: Cat, label: '动漫番剧', desc: '新番与高分动画', href: '/douban?type=anime' },
      { icon: Clover, label: '热门综艺', desc: '真人秀与脱口秀', href: '/douban?type=show' },
    ];
    if (sourceSearchEnabled) {
      return [
        ...base,
        { icon: Clapperboard, label: '短剧频道', desc: '精选热播微短剧', href: '/duanju' },
        { icon: ListVideo, label: '源站寻片', desc: '按片源分类直览', href: '/source-search' },
      ];
    }
    return base;
  }, [sourceSearchEnabled]);

  const hasAnyDiscovery = interleavedAll.length > 0;

  if (!loading && !hasAnyDiscovery) {
    return (
      <section
        className='f1-search-discovery ptv-content-in'
        aria-label='频道快捷探索'
      >
        <div className='f1-discovery-shortcuts f1-discovery-card-shell' data-standalone='true'>
          <header className='f1-discovery-side-head'>
            <div>
              <span className='f1-search-eyebrow'>QUICK EXPLORE</span>
              <h2>
                <Compass size={16} aria-hidden />
                按频道探索
              </h2>
            </div>
          </header>
          <div className='f1-shortcut-grid'>
            {channelShortcuts.map((entry) => {
              const Icon = entry.icon;
              return (
                <Link key={entry.href} href={entry.href} className='f1-shortcut-tile'>
                  <span className='f1-shortcut-icon' aria-hidden>
                    <Icon size={16} />
                  </span>
                  <span className='f1-shortcut-copy'>
                    <strong>{entry.label}</strong>
                    <span>{entry.desc}</span>
                  </span>
                </Link>
              );
            })}
          </div>
          {aiEnabled && (
            <ApexButton
              asChild
              tone='primary'
              size='md'
              className='f1-discovery-ai-cta w-full !justify-between'
            >
              <Link href='/?action=ai-chat'>
                <span className='f1-discovery-ai-lead'>
                  <Bot aria-hidden='true' />
                  <span>不知道看什么？让「观影领航员」帮你挑片</span>
                </span>
                <ArrowUpRight aria-hidden='true' />
              </Link>
            </ApexButton>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      className='f1-search-discovery ptv-content-in'
      aria-labelledby='search-discovery-title'
      aria-busy={loading}
    >
      <div className='f1-discovery-bento'>
        {/* 左侧主卡：分类发现好片 12 宫格（桌面 6×2 / 平板 4×3 / 手机 3×4 满格对齐） */}
        <div className='f1-discovery-main f1-discovery-card-shell'>
          <header className='f1-search-discovery-heading'>
            <div>
              <span className='f1-search-eyebrow'>DISCOVER</span>
              <h2 id='search-discovery-title'>
                <Sparkles size={18} aria-hidden />
                发现好片
              </h2>
            </div>
            {availableCategories.length > 1 ? (
              <div
                className='f1-discovery-tabs inline-flex items-center min-w-0 max-w-[calc(100%+1.5rem)] overflow-x-auto scrollbar-hide px-3 -mx-3 py-3 -my-3 md:max-w-full md:overflow-visible md:p-0 md:m-0'
                style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
              >
                <GlassTabs<DiscoveryTab>
                  size='sm'
                  aria-label='发现分类'
                  value={activeTab}
                  onValueChange={setActiveTab}
                  className='shrink-0'
                  options={[
                    { value: 'all', label: '全部' },
                    ...availableCategories.map((kind) => ({
                      value: kind as DiscoveryTab,
                      label: CATEGORY_META[kind].label,
                    })),
                  ]}
                />
              </div>
            ) : (
              <span>从热门片名开始</span>
            )}
          </header>

          {activeItems.length > 0 && (
            <div className='f1-discovery-queries' aria-label='试试这些片名'>
              <span>试试</span>
              {activeItems.slice(0, 5).map((item) => (
                <button
                  type='button'
                  key={`q-${item.kind}-${itemKey(item)}`}
                  onClick={() => onSelect(item.title)}
                >
                  <Search size={12} aria-hidden />
                  <span>{item.title}</span>
                </button>
              ))}
            </div>
          )}

          <div className='f1-discovery-grid'>
            {loading && activeItems.length === 0
              ? Array.from({ length: GRID_LIMIT }, (_, index) => (
                  <div
                    key={index}
                    className='f1-discovery-skeleton apex-skeleton'
                    aria-hidden
                  />
                ))
              : activeItems.map((item) => (
                  <button
                    type='button'
                    key={`${item.kind}-${itemKey(item)}`}
                    className='f1-discovery-card'
                    onClick={() => onSelect(item.title)}
                    aria-label={`搜索 ${item.title}`}
                  >
                    <div className='f1-discovery-poster'>
                      <ProxyImage originalSrc={item.poster} alt='' loading='lazy' />
                      <span className='f1-discovery-kind'>
                        {CATEGORY_META[item.kind].label}
                      </span>
                      <span className='f1-discovery-action'>
                        <Search size={15} aria-hidden />
                        搜索此片
                        <ArrowUpRight size={13} aria-hidden />
                      </span>
                    </div>
                    <strong>{item.title}</strong>
                    <span className='f1-discovery-meta'>
                      <span className='f1-discovery-year'>{item.year || '热播'}</span>
                      {Number(item.rate) > 0 && <span className='f1-discovery-rate'>★ {item.rate}</span>}
                    </span>
                  </button>
                ))}
          </div>
        </div>

        {/* 右侧副栏：高分热搜榜 + 按频道探索与 AI 问片分流 */}
        <aside className='f1-discovery-aside' aria-label='热搜榜与快捷频道'>
          <div className='f1-discovery-trending f1-discovery-card-shell'>
            <header className='f1-discovery-side-head'>
              <div>
                <span className='f1-search-eyebrow'>TRENDING PICKS</span>
                <h3>
                  <Flame size={16} aria-hidden />
                  高分热搜榜
                </h3>
              </div>
              <span className='f1-discovery-side-tag'>
                {activeTab === 'all' ? '全站精选' : CATEGORY_META[activeTab].label}
              </span>
            </header>

            <ol className='f1-trending-list'>
              {loading && trendingItems.length === 0
                ? Array.from({ length: TRENDING_LIMIT }, (_, index) => (
                    <li key={index} className='f1-trending-skeleton apex-skeleton' aria-hidden />
                  ))
                : trendingItems.map((item, index) => (
                    <li key={`trend-${item.kind}-${itemKey(item)}`}>
                      <button
                        type='button'
                        className='f1-trending-row'
                        onClick={() => onSelect(item.title)}
                        aria-label={`搜索 ${item.title}`}
                      >
                        <span
                          className='f1-trending-rank'
                          data-top={index < 3 ? 'true' : undefined}
                        >
                          {String(index + 1).padStart(2, '0')}
                        </span>
                        <span className='f1-trending-thumb'>
                          <ProxyImage originalSrc={item.poster} alt='' loading='lazy' />
                        </span>
                        <span className='f1-trending-info'>
                          <strong>{item.title}</strong>
                          <span>
                            {CATEGORY_META[item.kind].label}
                            {item.year ? ` · ${item.year}` : ''}
                            {Number(item.rate) > 0 ? ` · ★ ${item.rate}` : ''}
                          </span>
                        </span>
                        <ArrowUpRight className='f1-trending-arrow' size={15} aria-hidden />
                      </button>
                    </li>
                  ))}
            </ol>
          </div>

          <div className='f1-discovery-shortcuts f1-discovery-card-shell'>
            <header className='f1-discovery-side-head'>
              <div>
                <span className='f1-search-eyebrow'>QUICK EXPLORE</span>
                <h3>
                  <Compass size={16} aria-hidden />
                  按频道探索
                </h3>
              </div>
            </header>

            <div className='f1-shortcut-grid'>
              {channelShortcuts.map((entry) => {
                const Icon = entry.icon;
                return (
                  <Link key={entry.href} href={entry.href} className='f1-shortcut-tile'>
                    <span className='f1-shortcut-icon' aria-hidden>
                      <Icon size={16} />
                    </span>
                    <span className='f1-shortcut-copy'>
                      <strong>{entry.label}</strong>
                      <span>{entry.desc}</span>
                    </span>
                  </Link>
                );
              })}
            </div>

            {aiEnabled && (
              <ApexButton
                asChild
                tone='primary'
                size='md'
                className='f1-discovery-ai-cta w-full !justify-between'
              >
                <Link href='/?action=ai-chat'>
                  <span className='f1-discovery-ai-lead'>
                    <Bot aria-hidden='true' />
                    <span>不知道看什么？AI 帮你挑片</span>
                  </span>
                  <ArrowUpRight aria-hidden='true' />
                </Link>
              </ApexButton>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
