'use client';

import {
  Check,
  Clock,
  FolderOpen,
  Globe,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Subtitles,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type {
  OnlineSubtitleCandidate,
  OnlineSubtitleProvider,
} from '@/lib/online-subtitles';

import { AnimatedNumber } from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';

export interface SubtitlePanelSourceItem {
  label: string;
  url: string;
  fallbackUrl?: string;
  fallbackFormat?: string;
  format?: string;
  sourceFormat?: string;
  codec?: string;
  renderMode?: 'native' | 'jassub' | 'bitsub';
}

interface SubtitlePanelProps {
  videoTitle: string;
  videoYear?: string;
  episodeFileName?: string;
  mediaType?: 'movie' | 'tv';
  seasonNumber?: number;
  episodeNumber?: number;
  tmdbId?: number;
  /** 当前集数自带的外挂/源字幕（如 OpenList 同目录或 Emby 字幕） */
  sourceSubtitles: SubtitlePanelSourceItem[];
  /** 当前正在展示的字幕标签（"关闭" 表示已关闭） */
  activeSubtitleLabel: string;
  /** 当前字幕时间轴偏移（秒） */
  subtitleOffset: number;
  /** 当前是否支持时间轴偏移（文本/ASS 支持，位图 PGS 不支持） */
  canAdjustOffset: boolean;
  onSelectSourceSubtitle: (subtitle: SubtitlePanelSourceItem) => Promise<void> | void;
  onSelectOnlineSubtitle: (subtitle: OnlineSubtitleCandidate) => Promise<void> | void;
  onCloseSubtitle: () => void;
  onUploadLocalSubtitle: () => void;
  onAdjustSubtitleOffset: (nextOffset: number) => void;
}

type ProviderFilter = 'all' | OnlineSubtitleProvider;

function getLanguageBadgeTone(language: string, label: string): string {
  if (label.includes('双语')) {
    return 'bg-apex-action/14 text-apex-accent border-apex-accent/25';
  }
  if (language.startsWith('zh')) {
    return 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25';
  }
  if (language === 'en') {
    return 'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25';
  }
  return 'bg-black/5 dark:bg-white/10 text-apex-muted border-transparent';
}

export default function SubtitlePanel({
  videoTitle,
  videoYear,
  episodeFileName,
  mediaType,
  seasonNumber,
  episodeNumber,
  tmdbId,
  sourceSubtitles,
  activeSubtitleLabel,
  subtitleOffset,
  canAdjustOffset,
  onSelectSourceSubtitle,
  onSelectOnlineSubtitle,
  onCloseSubtitle,
  onUploadLocalSubtitle,
  onAdjustSubtitleOffset,
}: SubtitlePanelProps) {
  const defaultQuery = useMemo(() => {
    const cleanTitle = (videoTitle || '').trim();
    const cleanYear = (videoYear || '').trim();
    if (!cleanTitle) return (episodeFileName || '').trim();
    return cleanYear && !cleanTitle.includes(cleanYear)
      ? `${cleanTitle} ${cleanYear}`
      : cleanTitle;
  }, [videoTitle, videoYear, episodeFileName]);

  const [query, setQuery] = useState(defaultQuery);
  const [results, setResults] = useState<OnlineSubtitleCandidate[]>([]);
  const [providerCounts, setProviderCounts] = useState({
    xunlei: 0,
    opensubtitles: 0,
  });
  const [providerFilter, setProviderFilter] = useState<ProviderFilter>('all');
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const lastAutoSearchKeyRef = useRef('');
  const searchSeqRef = useRef(0);

  const hasDistinctFileName = useMemo(() => {
    const file = (episodeFileName || '').trim();
    if (!file || file.length < 4) return false;
    if (/^第\s*\d+\s*[集话期]?$/i.test(file)) return false;
    return file.toLowerCase() !== (videoTitle || '').trim().toLowerCase();
  }, [episodeFileName, videoTitle]);

  const executeSearch = useCallback(
    async (keyword: string, explicitFileName?: string) => {
      const trimmed = keyword.trim();
      if (!trimmed) {
        setSearchError('请输入片名或原盘文件名后再搜索');
        return;
      }

      const seq = ++searchSeqRef.current;
      setIsSearching(true);
      setSearchError(null);

      try {
        const params = new URLSearchParams({ q: trimmed });
        if (explicitFileName) {
          params.set('fileName', explicitFileName);
        }
        if (videoYear && /^\d{4}$/.test(videoYear.trim())) {
          params.set('year', videoYear.trim());
        }
        if (mediaType) {
          params.set('mediaType', mediaType);
        }
        if (seasonNumber && seasonNumber > 0) {
          params.set('season', String(seasonNumber));
        }
        if (episodeNumber && episodeNumber > 0) {
          params.set('episode', String(episodeNumber));
        }
        if (tmdbId && tmdbId > 0) {
          params.set('tmdbId', String(tmdbId));
        }

        const response = await fetch(`/api/subtitle/search?${params.toString()}`, {
          credentials: 'include',
          cache: 'no-store',
        });

        const data = await response.json().catch(() => ({}));
        if (seq !== searchSeqRef.current) return;

        if (!response.ok || !data?.success) {
          throw new Error(data?.error || `搜索失败 (${response.status})`);
        }

        const list = Array.isArray(data.items)
          ? (data.items as OnlineSubtitleCandidate[])
          : [];
        setResults(list);
        setProviderCounts({
          xunlei: Number(data.providers?.xunlei || 0),
          opensubtitles: Number(data.providers?.opensubtitles || 0),
        });
        setHasSearched(true);
        setProviderFilter('all');
      } catch (err) {
        if (seq !== searchSeqRef.current) return;
        setSearchError(
          err instanceof Error ? err.message : '在线字幕搜索失败，请稍后重试'
        );
        setResults([]);
        setHasSearched(true);
      } finally {
        if (seq === searchSeqRef.current) {
          setIsSearching(false);
        }
      }
    },
    [videoYear, mediaType, seasonNumber, episodeNumber, tmdbId]
  );

  // 首次打开字幕面板或切换影片/集数时自动执行一次检索
  useEffect(() => {
    const autoKey = `${defaultQuery}|${episodeFileName || ''}|${seasonNumber || ''}|${episodeNumber || ''}`;
    if (!defaultQuery || lastAutoSearchKeyRef.current === autoKey) return;
    lastAutoSearchKeyRef.current = autoKey;
    setQuery(defaultQuery);
    void executeSearch(
      defaultQuery,
      hasDistinctFileName ? episodeFileName : undefined
    );
  }, [
    defaultQuery,
    episodeFileName,
    hasDistinctFileName,
    seasonNumber,
    episodeNumber,
    executeSearch,
  ]);

  const filteredResults = useMemo(() => {
    if (providerFilter === 'all') return results;
    return results.filter((item) => item.provider === providerFilter);
  }, [results, providerFilter]);

  const isSubtitleActive =
    Boolean(activeSubtitleLabel) && activeSubtitleLabel !== '关闭';

  const handlePickOnline = async (item: OnlineSubtitleCandidate) => {
    if (loadingId) return;
    setLoadingId(item.id);
    try {
      await onSelectOnlineSubtitle(item);
    } finally {
      setLoadingId(null);
    }
  };

  const handlePickSource = async (item: SubtitlePanelSourceItem, idx: number) => {
    const key = `src_${idx}`;
    if (loadingId) return;
    setLoadingId(key);
    try {
      await onSelectSourceSubtitle(item);
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className='flex h-full min-h-0 flex-col gap-2.5 overflow-hidden pt-2'>
      {/* 顶部搜索框与快捷操作 */}
      <div className='flex-shrink-0 space-y-2'>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeSearch(query);
          }}
          className='flex items-center gap-2'
        >
          <div className='relative min-w-0 flex-1'>
            <input
              type='text'
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='输入片名或原盘文件名搜字幕...'
              aria-label='搜索在线字幕'
              autoComplete='off'
              spellCheck={false}
              disabled={isSearching}
              className='w-full min-h-[38px] rounded-xl border border-apex-field-line bg-apex-panel pl-3 pr-8 py-1.5 text-base sm:text-sm text-apex-text placeholder:text-apex-muted transition-colors focus:border-apex-accent focus:outline-none focus:ring-2 focus:ring-apex-accent/20'
            />
            {query && (
              <button
                type='button'
                onClick={() => setQuery('')}
                aria-label='清空关键词'
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-full text-apex-muted hover:bg-black/5 dark:hover:bg-white/10 hover:text-apex-text transition-colors after:content-[''] after:absolute after:-inset-2"
              >
                <X className='h-3.5 w-3.5' aria-hidden='true' />
              </button>
            )}
          </div>
          <ApexButton
            type='submit'
            tone='primary'
            size='sm'
            pull={false}
            disabled={isSearching}
            aria-label={isSearching ? '正在搜索字幕' : '搜索字幕'}
            icon={
              isSearching ? (
                <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
              ) : (
                <Search className='h-3.5 w-3.5' aria-hidden='true' />
              )
            }
            iconPosition='start'
            className='shrink-0'
          >
            {isSearching ? '搜索中' : '搜索'}
          </ApexButton>
        </form>

        {/* 来源过滤 + 一键搜文件名 + 上传本地字幕 */}
        <div className='flex flex-wrap items-center justify-between gap-1.5'>
          <div className='flex flex-wrap items-center gap-1'>
            {(
              [
                { key: 'all', label: '全部', count: results.length },
                { key: 'xunlei', label: '迅雷', count: providerCounts.xunlei },
                {
                  key: 'opensubtitles',
                  label: 'OS',
                  count: providerCounts.opensubtitles,
                },
              ] as Array<{ key: ProviderFilter; label: string; count: number }>
            ).map((tab) => {
              const active = providerFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type='button'
                  aria-pressed={active}
                  onClick={() => setProviderFilter(tab.key)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                    active
                      ? 'bg-[var(--ptv-action)] text-[color:var(--ptv-action-ink)]'
                      : 'bg-black/5 dark:bg-white/8 text-apex-muted hover:text-apex-text'
                  }`}
                >
                  {tab.label}{' '}
                  <AnimatedNumber value={Number.isFinite(tab.count) ? tab.count : 0} />
                </button>
              );
            })}
          </div>

          <div className='flex items-center gap-1.5'>
            {hasDistinctFileName && (
              <button
                type='button'
                onClick={() => {
                  const fileQuery = (episodeFileName || '').trim();
                  setQuery(fileQuery);
                  void executeSearch(fileQuery, fileQuery);
                }}
                disabled={isSearching}
                title={`按原盘文件名搜索：${episodeFileName}`}
                className='inline-flex items-center gap-1 rounded-full border border-apex-line px-2 py-1 text-[11px] font-medium text-apex-muted hover:text-apex-text hover:border-apex-accent/40 transition-colors'
              >
                <FolderOpen className='h-3 w-3' aria-hidden='true' />
                <span>搜文件名</span>
              </button>
            )}
            <button
              type='button'
              onClick={onUploadLocalSubtitle}
              title='上传本地字幕文件（SRT / ASS / VTT / SUP）'
              className='inline-flex items-center gap-1 rounded-full border border-apex-line px-2 py-1 text-[11px] font-medium text-apex-muted hover:text-apex-text hover:border-apex-accent/40 transition-colors'
            >
              <Upload className='h-3 w-3' aria-hidden='true' />
              <span>本地</span>
            </button>
          </div>
        </div>

        {/* 当前激活字幕与时间轴偏移微调条 */}
        {isSubtitleActive && (
          <div className='rounded-xl border border-apex-accent/25 bg-apex-selected/70 px-3 py-2 space-y-1.5'>
            <div className='flex items-center justify-between gap-2'>
              <div className='flex min-w-0 items-center gap-1.5'>
                <Subtitles
                  className='h-3.5 w-3.5 shrink-0 text-apex-accent'
                  aria-hidden='true'
                />
                <span
                  className='truncate text-xs font-medium text-apex-text'
                  title={activeSubtitleLabel}
                >
                  {activeSubtitleLabel}
                </span>
              </div>
              <button
                type='button'
                onClick={onCloseSubtitle}
                className='shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-apex-muted hover:bg-black/5 dark:hover:bg-white/10 hover:text-apex-text transition-colors'
              >
                关闭
              </button>
            </div>

            {canAdjustOffset && (
              <div className='flex items-center justify-between gap-2 pt-0.5'>
                <span className='inline-flex items-center gap-1 text-[11px] text-apex-muted'>
                  <Clock className='h-3 w-3' aria-hidden='true' />
                  <span>时间偏移</span>
                </span>
                <div className='flex items-center gap-1'>
                  <button
                    type='button'
                    onClick={() =>
                      onAdjustSubtitleOffset(
                        Math.round((subtitleOffset - 0.5) * 10) / 10
                      )
                    }
                    aria-label='字幕提前 0.5 秒'
                    title='提前 0.5 秒'
                    className='inline-flex h-7 sm:h-6 items-center gap-0.5 rounded-md border border-apex-line bg-apex-panel px-2 sm:px-1.5 text-[11px] font-medium text-apex-text hover:border-apex-accent/50 transition-colors'
                  >
                    <Minus className='h-3 w-3' aria-hidden='true' />
                    <span>0.5s</span>
                  </button>
                  <span className='min-w-[3.2rem] text-center font-mono text-[11px] font-semibold tabular-nums text-apex-text'>
                    <AnimatedNumber
                      value={Number.isFinite(subtitleOffset) ? subtitleOffset : 0}
                      format={{
                        signDisplay: 'exceptZero',
                        minimumFractionDigits: 1,
                        maximumFractionDigits: 1,
                      }}
                      suffix='s'
                    />
                  </span>
                  <button
                    type='button'
                    onClick={() =>
                      onAdjustSubtitleOffset(
                        Math.round((subtitleOffset + 0.5) * 10) / 10
                      )
                    }
                    aria-label='字幕延后 0.5 秒'
                    title='延后 0.5 秒'
                    className='inline-flex h-7 sm:h-6 items-center gap-0.5 rounded-md border border-apex-line bg-apex-panel px-2 sm:px-1.5 text-[11px] font-medium text-apex-text hover:border-apex-accent/50 transition-colors'
                  >
                    <Plus className='h-3 w-3' aria-hidden='true' />
                    <span>0.5s</span>
                  </button>
                  {Math.abs(subtitleOffset) >= 0.05 && (
                    <button
                      type='button'
                      onClick={() => onAdjustSubtitleOffset(0)}
                      aria-label='重置字幕时间偏移'
                      title='重置偏移'
                      className='inline-flex h-7 w-7 sm:h-6 sm:w-6 items-center justify-center rounded-md text-apex-muted hover:bg-black/5 dark:hover:bg-white/10 hover:text-apex-text transition-colors'
                    >
                      <RotateCcw className='h-3 w-3' aria-hidden='true' />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {searchError && (
          <div
            role='alert'
            className='flex items-center justify-between gap-2 rounded-xl border border-apex-error/30 bg-apex-error/10 px-3 py-2 text-xs text-apex-error'
          >
            <span className='min-w-0 flex-1'>{searchError}</span>
            <button
              type='button'
              onClick={() => void executeSearch(query)}
              className='shrink-0 font-semibold underline underline-offset-2'
            >
              重试
            </button>
          </div>
        )}
      </div>

      {/* 可滚动字幕列表 */}
      <div className='min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-0.5 pb-[max(1rem,env(safe-area-inset-bottom))]'>
        {/* 1. 当前片源/网盘目录自带字幕 */}
        {sourceSubtitles.length > 0 && (
          <div className='space-y-1.5'>
            <div className='flex items-center justify-between px-0.5'>
              <span className='text-[11px] font-semibold text-apex-muted'>
                片源自带 (<AnimatedNumber value={sourceSubtitles.length} />)
              </span>
            </div>
            <div className='space-y-1.5'>
              {sourceSubtitles.map((sub, idx) => {
                const isActive = activeSubtitleLabel === sub.label;
                const isLoading = loadingId === `src_${idx}`;
                return (
                  <button
                    key={`${sub.url}-${idx}`}
                    type='button'
                    disabled={Boolean(loadingId)}
                    onClick={() => void handlePickSource(sub, idx)}
                    title={sub.label}
                    className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                      isActive
                        ? 'border-transparent bg-[var(--ptv-action)] text-[color:var(--ptv-action-ink)]'
                        : 'border-apex-line bg-apex-panel/75 text-apex-text hover:border-apex-accent/40 hover:bg-apex-soft/60'
                    }`}
                  >
                    <span className='min-w-0 flex-1 truncate text-xs font-medium'>
                      {sub.label}
                    </span>
                    <span className='shrink-0'>
                      {isLoading ? (
                        <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                      ) : isActive ? (
                        <Check className='h-3.5 w-3.5' aria-hidden='true' />
                      ) : (
                        <span className='rounded bg-black/6 dark:bg-white/10 px-1.5 py-0.5 text-[11px] font-medium uppercase'>
                          {sub.sourceFormat || sub.format || 'SUB'}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. 在线聚合字幕搜索结果 */}
        <div className='space-y-1.5'>
          <div className='flex items-center justify-between px-0.5'>
            <span className='inline-flex items-center gap-1 text-[11px] font-semibold text-apex-muted'>
              <Globe className='h-3 w-3' aria-hidden='true' />
              <span>
                在线字幕 (<AnimatedNumber value={filteredResults.length} />)
              </span>
            </span>
            <span className='text-[11px] text-apex-muted'>免 Key 免费源</span>
          </div>

          {isSearching ? (
            <div className='flex flex-col items-center justify-center gap-2 py-8 text-xs text-apex-muted'>
              <Loader2 className='h-5 w-5 animate-spin text-apex-accent' aria-hidden='true' />
              <span>正在从迅雷与 OpenSubtitles 检索字幕…</span>
            </div>
          ) : filteredResults.length > 0 ? (
            <div className='space-y-1.5'>
              {filteredResults.map((item) => {
                const displayLabel = `${item.languageLabel} · ${item.title}`;
                const isActive = activeSubtitleLabel === displayLabel;
                const isLoading = loadingId === item.id;

                return (
                  <button
                    key={item.id}
                    type='button'
                    disabled={Boolean(loadingId)}
                    onClick={() => void handlePickOnline(item)}
                    title={item.title}
                    className={`w-full min-w-0 rounded-xl border px-3 py-2 text-left transition-colors ${
                      isActive
                        ? 'border-transparent bg-[var(--ptv-action)] text-[color:var(--ptv-action-ink)] shadow-sm'
                        : 'border-apex-line bg-apex-panel/75 text-apex-text hover:border-apex-accent/40 hover:bg-apex-soft/60'
                    }`}
                  >
                    <div className='flex items-start justify-between gap-2'>
                      <span className='min-w-0 flex-1 line-clamp-2 break-all text-[12.5px] font-medium leading-snug'>
                        {item.title}
                      </span>
                      <span className='mt-0.5 shrink-0'>
                        {isLoading ? (
                          <Loader2 className='h-3.5 w-3.5 animate-spin' aria-hidden='true' />
                        ) : isActive ? (
                          <Check className='h-3.5 w-3.5' aria-hidden='true' />
                        ) : null}
                      </span>
                    </div>
                    <div className='mt-1.5 flex flex-wrap items-center gap-1.5'>
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none ${
                          isActive
                            ? 'border-black/15 bg-black/15 dark:border-black/20 dark:bg-black/15 text-inherit'
                            : getLanguageBadgeTone(item.language, item.languageLabel)
                        }`}
                      >
                        {item.languageLabel}
                      </span>
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium uppercase leading-none ${
                          isActive
                            ? 'bg-black/15 text-inherit'
                            : 'bg-black/5 dark:bg-white/10 text-apex-muted'
                        }`}
                      >
                        {item.format}
                      </span>
                      <span
                        className={`ml-auto text-[11px] ${
                          isActive ? 'text-inherit opacity-85' : 'text-apex-muted'
                        }`}
                      >
                        {item.providerLabel}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : hasSearched && !searchError ? (
            <div className='rounded-xl border border-dashed border-apex-line px-4 py-7 text-center'>
              <Subtitles
                className='mx-auto h-6 w-6 text-apex-muted/70'
                aria-hidden='true'
              />
              <p className='mt-2 text-xs font-medium text-apex-text'>
                暂未找到匹配的在线字幕
              </p>
              <p className='mt-1 text-[11px] text-apex-muted'>
                可尝试精简片名、改用英文片名搜索，或点右上角「本地」上传字幕
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
