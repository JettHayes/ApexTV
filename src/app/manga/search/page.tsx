'use client';

import { Search } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { formatAppError, reportAppError, requestJson } from '@/lib/app-error';
import { cn } from '@/lib/cn';
import {
  deleteMangaShelf,
  getAllMangaShelf,
  saveMangaShelf,
} from '@/lib/db.client';
import {
  MangaSearchItem,
  MangaShelfItem,
  MangaSource,
} from '@/lib/manga.types';
import {
  groupMangaSearchResults,
  mangaSearchItemKey,
} from '@/lib/manga-search';

import {
  mangaCardItem,
  mangaItemDetailHref,
} from '@/components/media/adapters';
import EmptyState from '@/components/media/EmptyState';
import {
  LIBRARY_FIELD,
  LIBRARY_FOCUS,
  LIBRARY_MUTED,
  LIBRARY_PANEL,
} from '@/components/media/library';
import MediaCard from '@/components/media/MediaCard';
import MediaGrid from '@/components/media/MediaGrid';
import MediaGridSkeleton from '@/components/media/MediaGridSkeleton';
import MediaSectionHeader from '@/components/media/MediaSectionHeader';
import ShelfChipButton from '@/components/media/ShelfChipButton';
import { ApexButton } from '@/components/ui/ApexButton';

export default function MangaSearchPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get('q')?.trim() || '';
  const urlSourceId = searchParams.get('sourceId') || '';

  const [query, setQuery] = useState('');
  const [sources, setSources] = useState<MangaSource[]>([]);
  const [sourceId, setSourceId] = useState('');
  const [results, setResults] = useState<MangaSearchItem[]>([]);
  const [selectedSourceKey, setSelectedSourceKey] = useState<Record<string, string>>({});
  const [shelf, setShelf] = useState<Record<string, MangaShelfItem>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const [lastSearchedSourceId, setLastSearchedSourceId] = useState('');
  const forceNextUrlSearchRef = useRef(false);
  const eventSourceRef = useRef<EventSource | null>(null);
  const currentSearchKeyRef = useRef('');
  const pendingResultsRef = useRef<MangaSearchItem[]>([]);
  const flushTimerRef = useRef<number | null>(null);
  const [totalSources, setTotalSources] = useState(0);
  const [completedSources, setCompletedSources] = useState(0);
  const [useFluidSearch, setUseFluidSearch] = useState(true);

  const getCacheKey = useCallback(
    (keyword: string, selectedSourceId: string) => {
      return `manga_search_cache_${
        selectedSourceId || 'all'
      }_${keyword.trim()}`;
    },
    []
  );

  const getCachedResults = useCallback(
    (keyword: string, selectedSourceId: string) => {
      if (typeof window === 'undefined' || !keyword.trim()) return null;
      try {
        const cached = sessionStorage.getItem(
          getCacheKey(keyword, selectedSourceId)
        );
        return cached ? (JSON.parse(cached) as MangaSearchItem[]) : null;
      } catch {
        return null;
      }
    },
    [getCacheKey]
  );

  const setCachedResults = useCallback(
    (
      keyword: string,
      selectedSourceId: string,
      nextResults: MangaSearchItem[]
    ) => {
      if (typeof window === 'undefined' || !keyword.trim()) return;
      try {
        sessionStorage.setItem(
          getCacheKey(keyword, selectedSourceId),
          JSON.stringify(nextResults)
        );
      } catch {
        // ignore session cache failures
      }
    },
    [getCacheKey]
  );

  const readFluidSearchSetting = useCallback(() => {
    if (typeof window === 'undefined') return true;
    try {
      const savedFluidSearch = localStorage.getItem('fluidSearch');
      if (savedFluidSearch !== null)
        return JSON.parse(savedFluidSearch) !== false;
    } catch {
      // ignore invalid localStorage values
    }
    return (
      (window as Window & { RUNTIME_CONFIG?: { FLUID_SEARCH?: boolean } })
        .RUNTIME_CONFIG?.FLUID_SEARCH !== false
    );
  }, []);

  const closeEventSource = useCallback(() => {
    if (eventSourceRef.current) {
      try {
        eventSourceRef.current.close();
      } catch {
        // ignore close failures
      }
      eventSourceRef.current = null;
    }
  }, []);

  const clearPendingResults = useCallback(() => {
    pendingResultsRef.current = [];
    if (flushTimerRef.current) {
      window.clearTimeout(flushTimerRef.current);
      flushTimerRef.current = null;
    }
  }, []);

  const appendBufferedResults = useCallback(
    (nextResults: MangaSearchItem[]) => {
      if (nextResults.length === 0) return;
      pendingResultsRef.current.push(...nextResults);
      if (!flushTimerRef.current) {
        flushTimerRef.current = window.setTimeout(() => {
          const toAppend = pendingResultsRef.current;
          pendingResultsRef.current = [];
          startTransition(() => {
            setResults((prev) => prev.concat(toAppend));
          });
          flushTimerRef.current = null;
        }, 80);
      }
    },
    []
  );

  useEffect(() => {
    setUseFluidSearch(readFluidSearchSetting());

    requestJson<{ sources: MangaSource[] }>('/api/manga/sources', undefined, '加载漫画源')
      .then((data) => setSources(data.sources || []))
      .catch((err) => { reportAppError(err, '加载漫画源'); setError(formatAppError(err, '加载漫画源')); });

    getAllMangaShelf()
      .then(setShelf)
      .catch(() => undefined);

    return () => {
      closeEventSource();
      clearPendingResults();
    };
  }, [clearPendingResults, closeEventSource, readFluidSearchSetting]);

  const performSearch = useCallback(
    async (
      keyword: string,
      selectedSourceId: string,
      options?: { forceRefresh?: boolean }
    ) => {
      const trimmedQuery = keyword.trim();
      if (!trimmedQuery) return;
      const normalizedSourceId = selectedSourceId || '';
      const searchKey = `${normalizedSourceId}::${trimmedQuery}`;
      const forceRefresh = options?.forceRefresh === true;

      closeEventSource();
      clearPendingResults();
      currentSearchKeyRef.current = searchKey;

      setLoading(true);
      setError('');
      setHasSearched(true);
      setLastSearchedQuery(trimmedQuery);
      setLastSearchedSourceId(normalizedSourceId);
      setTotalSources(0);
      setCompletedSources(0);

      const cached = forceRefresh
        ? null
        : getCachedResults(trimmedQuery, normalizedSourceId);
      if (cached) {
        setResults(cached);
        setSelectedSourceKey({});
        setLoading(false);
        setTotalSources(1);
        setCompletedSources(1);
        return;
      }

      setResults([]);
      setSelectedSourceKey({});

      const currentFluidSearch = readFluidSearchSetting();
      setUseFluidSearch((prev) =>
        prev === currentFluidSearch ? prev : currentFluidSearch
      );

      const params = new URLSearchParams({ q: trimmedQuery });
      if (normalizedSourceId) params.set('sourceId', normalizedSourceId);

      if (currentFluidSearch) {
        const es = new EventSource(`/api/manga/search/ws?${params.toString()}`);
        eventSourceRef.current = es;

        es.onmessage = (event) => {
          if (!event.data || currentSearchKeyRef.current !== searchKey) return;
          try {
            const payload = JSON.parse(event.data);
            switch (payload.type) {
              case 'start':
                setTotalSources(payload.totalSources || 0);
                setCompletedSources(0);
                break;
              case 'source_result':
                setCompletedSources((prev) =>
                  Math.max(prev + 1, payload.completedSources || 0)
                );
                if (
                  Array.isArray(payload.results) &&
                  payload.results.length > 0
                ) {
                  appendBufferedResults(payload.results as MangaSearchItem[]);
                }
                break;
              case 'source_error':
                setError(payload.error || '部分漫画源搜索失败，请稍后重试。');
                setCompletedSources((prev) =>
                  Math.max(prev + 1, payload.completedSources || 0)
                );
                break;
              case 'error':
                setError(payload.error || '搜索失败');
                setLoading(false);
                closeEventSource();
                break;
              case 'complete': {
                setCompletedSources(
                  payload.completedSources || payload.totalSources || 0
                );
                if (pendingResultsRef.current.length > 0) {
                  const toAppend = pendingResultsRef.current;
                  pendingResultsRef.current = [];
                  if (flushTimerRef.current) {
                    window.clearTimeout(flushTimerRef.current);
                    flushTimerRef.current = null;
                  }
                  startTransition(() => {
                    setResults((prev) => {
                      const nextResults = prev.concat(toAppend);
                      setCachedResults(
                        trimmedQuery,
                        normalizedSourceId,
                        nextResults
                      );
                      return nextResults;
                    });
                  });
                } else {
                  setResults((prev) => {
                    setCachedResults(trimmedQuery, normalizedSourceId, prev);
                    return prev;
                  });
                }
                setLoading(false);
                closeEventSource();
                break;
              }
            }
          } catch {
            // ignore malformed SSE payloads
          }
        };

        es.onerror = () => {
          if (currentSearchKeyRef.current !== searchKey) return;
          const error = new Error('NetworkError');
          reportAppError(error, '漫画流式搜索');
          setError(formatAppError(error, '漫画流式搜索'));
          if (pendingResultsRef.current.length > 0) {
            const toAppend = pendingResultsRef.current;
            pendingResultsRef.current = [];
            if (flushTimerRef.current) {
              window.clearTimeout(flushTimerRef.current);
              flushTimerRef.current = null;
            }
            startTransition(() => {
              setResults((prev) => prev.concat(toAppend));
            });
          }
          setLoading(false);
          closeEventSource();
        };
        return;
      }

      try {
        const data = await requestJson<{ results: MangaSearchItem[] }>(`/api/manga/search?${params.toString()}`, undefined, '搜索漫画');
        if (currentSearchKeyRef.current !== searchKey) return;
        const nextResults = data.results || [];
        setResults(nextResults);
        setTotalSources(1);
        setCompletedSources(1);
        setCachedResults(trimmedQuery, normalizedSourceId, nextResults);
      } catch (err) {
        if (currentSearchKeyRef.current !== searchKey) return;
        reportAppError(err, '搜索漫画'); setError(formatAppError(err, '搜索漫画'));
        setResults([]);
        setSelectedSourceKey({});
      } finally {
        if (currentSearchKeyRef.current === searchKey) {
          setLoading(false);
        }
      }
    },
    [
      appendBufferedResults,
      clearPendingResults,
      closeEventSource,
      getCachedResults,
      readFluidSearchSetting,
      setCachedResults,
    ]
  );

  useEffect(() => {
    setQuery(urlQuery);
    setSourceId(urlSourceId);

    if (!urlQuery) {
      currentSearchKeyRef.current = '';
      closeEventSource();
      clearPendingResults();
      setResults([]);
      setSelectedSourceKey({});
      setLoading(false);
      setHasSearched(false);
      setLastSearchedQuery('');
      setLastSearchedSourceId('');
      setTotalSources(0);
      setCompletedSources(0);
      setError('');
      return;
    }

    const forceRefresh = forceNextUrlSearchRef.current;
    forceNextUrlSearchRef.current = false;
    void performSearch(urlQuery, urlSourceId, { forceRefresh });
  }, [
    clearPendingResults,
    closeEventSource,
    performSearch,
    urlQuery,
    urlSourceId,
  ]);

  const searchGroups = useMemo(() => groupMangaSearchResults(results), [results]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedQuery = query.trim();
    if (!trimmedQuery) return;

    const params = new URLSearchParams({ q: trimmedQuery });
    if (sourceId) params.set('sourceId', sourceId);
    const nextUrl = `/manga/search?${params.toString()}`;
    if (urlQuery === trimmedQuery && urlSourceId === sourceId) {
      await performSearch(trimmedQuery, sourceId, { forceRefresh: true });
    } else {
      forceNextUrlSearchRef.current = true;
      router.replace(nextUrl);
    }
  };

  const returnTo = useMemo(() => {
    const params = new URLSearchParams();
    if (lastSearchedQuery) params.set('q', lastSearchedQuery);
    if (lastSearchedSourceId) params.set('sourceId', lastSearchedSourceId);
    const queryString = params.toString();
    return queryString ? `/manga/search?${queryString}` : '/manga/search';
  }, [lastSearchedQuery, lastSearchedSourceId]);

  const toggleShelf = async (item: MangaSearchItem) => {
    const key = `${item.sourceId}+${item.id}`;
    if (shelf[key]) {
      await deleteMangaShelf(item.sourceId, item.id);
      setShelf((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
      return;
    }

    const shelfItem: MangaShelfItem = {
      title: item.title,
      cover: item.cover,
      sourceId: item.sourceId,
      sourceName: item.sourceName,
      mangaId: item.id,
      saveTime: Date.now(),
      description: item.description,
      author: item.author,
      status: item.status,
    };
    await saveMangaShelf(item.sourceId, item.id, shelfItem);
    setShelf((prev) => ({ ...prev, [key]: shelfItem }));
  };

  return (
    <div className='f1-reading-search f1-comic-search space-y-6'>
      <form
        className={cn(LIBRARY_PANEL, 'f1-reading-search-panel p-4 sm:p-6')}
        onSubmit={handleSearch}
      >
        <div className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 sm:gap-3 lg:grid-cols-[minmax(0,1fr)_14rem_auto]'>
          <div className='col-span-2 min-w-0 lg:col-span-1'>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='搜索漫画标题'
              aria-label='搜索漫画标题'
              className={cn(LIBRARY_FIELD, 'min-h-11 text-base')}
            />
          </div>
          <select
            value={sourceId}
            onChange={(e) => setSourceId(e.target.value)}
            aria-label='选择漫画来源'
            className={cn(
              LIBRARY_FIELD,
              'min-h-11 min-w-0 cursor-pointer truncate text-base'
            )}
          >
            <option value=''>全部来源</option>
            {sources.map((source) => (
              <option key={source.id} value={source.id}>
                {source.displayName || source.name}
              </option>
            ))}
          </select>
          <ApexButton
            type='submit'
            tone='primary'
            size='md'
            touchExpand
            icon={<Search aria-hidden='true' />}
            iconPosition='start'
            className='min-w-[5.25rem] sm:min-w-[6.5rem]'
          >
            搜索
          </ApexButton>
        </div>
      </form>

      <section className='space-y-4'>
        <MediaSectionHeader
          title={`搜索结果${searchGroups.length > 0 ? `（${searchGroups.length}）` : ''}`}
          action={
            loading && useFluidSearch && totalSources > 0 ? (
              <span className={cn('shrink-0 text-xs', LIBRARY_MUTED)}>
                搜索中 {completedSources}/{totalSources}
              </span>
            ) : undefined
          }
        />
        {error && (
          <EmptyState
            tone='error'
            description={error}
            action={
              lastSearchedQuery ? (
                <ApexButton
                  tone='surface'
                  size='sm'
                  pull={false}
                  touchExpand
                  onClick={() =>
                    void performSearch(lastSearchedQuery, lastSearchedSourceId, {
                      forceRefresh: true,
                    })
                  }
                >
                  重试
                </ApexButton>
              ) : undefined
            }
          />
        )}
        {loading && results.length === 0 ? (
          <MediaGridSkeleton count={12} />
        ) : results.length === 0 ? (
          <EmptyState
            icon={<Search className='h-7 w-7' />}
            title={hasSearched ? '没有找到相关漫画' : '还没有开始搜索'}
            description={
              hasSearched
                ? '试试更短的关键词，或把来源切到「全部来源」。'
                : '在上面的输入框里输入标题，或直接回车搜索全部漫画源。'
            }
          />
        ) : (
          <MediaGrid>
            {searchGroups.map((group) => {
              const selected =
                group.items.find(
                  (item) => mangaSearchItemKey(item) === selectedSourceKey[group.key]
                ) || group.items[0];
              const key = mangaSearchItemKey(selected);
              return (
                <div key={group.key} className='min-w-0'>
                  <MediaCard
                    item={{
                      ...mangaCardItem(selected),
                      badge: group.sourceCount > 1 ? `${group.sourceCount} 个源` : undefined,
                      subtitle: selected.author || selected.status || selected.description,
                    }}
                    href={mangaItemDetailHref(selected, returnTo)}
                    overlayAction={
                      <ShelfChipButton
                        active={Boolean(shelf[key])}
                        onClick={() => toggleShelf(selected)}
                      />
                    }
                  />
                  {group.items.length > 1 && (
                    <div className='scrollbar-hide mt-1.5 flex flex-nowrap gap-1 overflow-x-auto sm:flex-wrap sm:overflow-visible' role='group' aria-label={`${selected.title} 的来源`}>
                      {group.items.map((option) => {
                        const optionKey = mangaSearchItemKey(option);
                        const active = optionKey === key;
                        return (
                          <button
                            key={optionKey}
                            type='button'
                            aria-pressed={active}
                            className={cn(
                              'min-h-8 shrink-0 max-w-full truncate rounded px-2 py-1 text-[11px]',
                              LIBRARY_FOCUS,
                              active
                                ? 'bg-library-action text-library-action-ink'
                                : LIBRARY_MUTED
                            )}
                            onClick={(event) => {
                              event.stopPropagation();
                              setSelectedSourceKey((prev) => ({
                                ...prev,
                                [group.key]: optionKey,
                              }));
                            }}
                          >
                            {option.sourceName}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </MediaGrid>
        )}
      </section>
    </div>
  );
}
