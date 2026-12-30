'use client';

import { readJsonResponse, reportAppError } from '@/lib/app-error';


import { AlertCircle, CheckCircle, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { getTMDBImageUrl } from '@/lib/tmdb.client';
import { processImageUrl } from '@/lib/utils';

import PageLayout from '@/components/PageLayout';
import { ApexButton } from '@/components/ui/ApexButton';

interface TMDBResult {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string;
  overview?: string;
  media_type: 'movie' | 'tv';
}

interface MovieRequest {
  id: string;
  title: string;
  year?: string;
  mediaType: 'movie' | 'tv';
  season?: number;
  poster?: string;
  requestCount: number;
  status: 'pending' | 'fulfilled';
  createdAt: number;
}

export default function MovieRequestPage() {
  const [searchKeyword, setSearchKeyword] = useState('');
  const [searchResults, setSearchResults] = useState<TMDBResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSeasonDialog, setShowSeasonDialog] = useState(false);
  const [selectedItem, setSelectedItem] = useState<TMDBResult | null>(null);
  const [seasons, setSeasons] = useState<Array<{ season_number: number; name: string; poster_path?: string | null }>>([]);
  const [loadingSeasons, setLoadingSeasons] = useState(false);
  const [selectedSeason, setSelectedSeason] = useState<number>(1);
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    type: 'success' | 'error';
    title: string;
    message: string;
  }>({ isOpen: false, type: 'success', title: '', message: '' });
  const [myRequests, setMyRequests] = useState<MovieRequest[]>([]);
  const [loadingMyRequests, setLoadingMyRequests] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [isFeatureEnabled, setIsFeatureEnabled] = useState(true);
  const [hasSearched, setHasSearched] = useState(false);
  const [requestFilter, setRequestFilter] = useState<'all' | 'pending' | 'fulfilled'>('all');

  // 检查求片功能是否启用
  useEffect(() => {
    const runtimeConfig = (window as any).RUNTIME_CONFIG;
    if (runtimeConfig && runtimeConfig.ENABLE_MOVIE_REQUEST === false) {
      setIsFeatureEnabled(false);
    }
  }, []);

  // TMDB搜索
  const handleSearch = async () => {
    if (!searchKeyword.trim()) return;

    setIsSearching(true);
    setHasSearched(false);
    try {
      const response = await fetch(`/api/tmdb/search?query=${encodeURIComponent(searchKeyword)}`);
      const data = await readJsonResponse<any>(response, "内容操作");

      if (data.results) {
        setSearchResults(data.results.slice(0, 20));
      } else {
        setSearchResults([]);
      }
      setHasSearched(true);
    } catch (err) {
      reportAppError(err, "搜索失败");
      setAlertModal({
        isOpen: true,
        type: 'error',
        title: '搜索失败',
        message: '影片搜索请求失败，请检查网络连接后重试',
      });
    } finally {
      setIsSearching(false);
    }
  };

  // 提交求片
  const handleRequest = async (item: TMDBResult) => {
    if (item.media_type === 'tv') {
      setSelectedItem(item);
      setLoadingSeasons(true);
      setShowSeasonDialog(true);

      try {
        const response = await fetch(`/api/tmdb/seasons?tvId=${item.id}`);
        const data = await readJsonResponse<any>(response, "内容操作");
        if (data.seasons) {
          const validSeasons = data.seasons.filter((s: any) => s.season_number > 0);
          setSeasons(validSeasons);

          if (validSeasons.length === 1) {
            // 只有一季，自动提交
            setShowSeasonDialog(false);
            submitRequest(item, validSeasons[0].season_number);
          } else {
            setSelectedSeason(1);
          }
        }
      } catch (err) {
        reportAppError(err, "加载季度失败");
      } finally {
        setLoadingSeasons(false);
      }
    } else {
      submitRequest(item);
    }
  };

  const submitRequest = async (item: TMDBResult, season?: number) => {
    setSubmitting(true);
    try {
      let poster = item.poster_path ? processImageUrl(getTMDBImageUrl(item.poster_path, 'w500')) : undefined;
      let title = item.title || item.name || '';

      if (season && seasons.length > 0) {
        const seasonData = seasons.find(s => s.season_number === season);
        if (seasonData) {
          title = `${title} ${seasonData.name}`;
          if (seasonData.poster_path) {
            poster = processImageUrl(getTMDBImageUrl(seasonData.poster_path, 'w500'));
          }
        }
      }

      const response = await fetch('/api/movie-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tmdbId: item.id,
          title,
          year: (item.release_date || item.first_air_date)?.split('-')[0],
          mediaType: item.media_type,
          season,
          poster,
          overview: item.overview,
        }),
      });

      const data = await readJsonResponse<any>(response, "内容操作");

      if (response.ok) {
        setShowSeasonDialog(false);
        setAlertModal({ isOpen: true, type: 'success', title: '求片成功', message: data.message });
        refreshMyRequests();
      } else {
        setAlertModal({
          isOpen: true,
          type: 'error',
          title: '求片失败',
          message: data.error || '提交求片请求失败，请检查网络后重试',
        });
      }
    } catch (err) {
      reportAppError(err, "求片失败");
      setAlertModal({
        isOpen: true,
        type: 'error',
        title: '求片失败',
        message: '提交求片请求失败，请检查网络后重试',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSeasonConfirm = () => {
    if (selectedItem) {
      submitRequest(selectedItem, selectedSeason);
    }
    setShowSeasonDialog(false);
    setSelectedItem(null);
  };

  // 加载我的求片列表
  useEffect(() => {
    const fetchMyRequests = async () => {
      try {
        const response = await fetch('/api/movie-requests?my=true');
        const data = await readJsonResponse<any>(response, "内容操作");
        if (data.requests) {
          setMyRequests(data.requests);
        }
      } catch (err) {
        reportAppError(err, "加载求片列表失败");
      } finally {
        setLoadingMyRequests(false);
      }
    };

    fetchMyRequests();
  }, []);

  // 刷新我的求片列表
  const refreshMyRequests = async () => {
    try {
      const response = await fetch('/api/movie-requests?my=true');
      const data = await readJsonResponse<any>(response, "内容操作");
      if (data.requests) {
        setMyRequests(data.requests);
      }
    } catch (err) {
      reportAppError(err, "刷新求片列表失败");
    }
  };

  // 按 Escape 关闭弹窗
  useEffect(() => {
    if (!showSeasonDialog && !alertModal.isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (alertModal.isOpen) {
        setAlertModal((prev) => ({ ...prev, isOpen: false }));
      } else if (showSeasonDialog && !submitting) {
        setShowSeasonDialog(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [showSeasonDialog, alertModal.isOpen, submitting]);

  const filteredMyRequests =
    requestFilter === 'all'
      ? myRequests
      : myRequests.filter((item) => item.status === requestFilter);
  const pendingCount = myRequests.filter((item) => item.status === 'pending').length;
  const fulfilledCount = myRequests.length - pendingCount;

  return (
    <PageLayout activePath='/movie-request'>
      <div className='apex-page apex-request-page f1-request-page pl-[max(var(--ptv-gutter),env(safe-area-inset-left))] pr-[max(var(--ptv-gutter),env(safe-area-inset-right))]'>
        <div className='apex-page-heading f1-media-heading'>
          <h1 className='text-2xl font-bold text-gray-900 dark:text-gray-100'>
            求片
          </h1>
          <p className='text-sm text-gray-500 dark:text-gray-400 mt-1'>
            {isFeatureEnabled ? '搜索并提交您想看的影片' : '求片功能已关闭，仅可查看已求片列表'}
          </p>
        </div>

        {/* 功能关闭提示 */}
        {!isFeatureEnabled && (
          <div className='mb-6 p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-lg'>
            <p className='text-sm text-yellow-800 dark:text-yellow-200'>
              求片功能已被管理员关闭，您可以查看已提交的求片记录
            </p>
          </div>
        )}

        {/* 搜索框 - 仅在功能启用时显示（移动端输入与按钮保持单行紧凑排布） */}
        {isFeatureEnabled && (
          <form
            role='search'
            aria-label='搜索求片影片'
            onSubmit={(event) => {
              event.preventDefault();
              handleSearch();
            }}
            className='f1-request-search mb-6'
          >
            <div className='flex flex-row items-center gap-2 sm:gap-3'>
              <div className='relative w-full min-w-0 flex-1'>
                <input
                  type='search'
                  enterKeyHint='search'
                  aria-label='搜索影片名称'
                  placeholder='搜索影片名称...'
                  value={searchKeyword}
                  onChange={(e) => {
                    const next = e.target.value;
                    setSearchKeyword(next);
                    if (!next.trim()) {
                      setSearchResults([]);
                      setHasSearched(false);
                    }
                  }}
                  className='w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3.5 sm:px-4 py-2.5 pr-11 text-gray-900 focus:outline-none focus:ring-2 focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                />
                {searchKeyword && (
                  <button
                    type='button'
                    aria-label='清空搜索关键词'
                    onClick={() => {
                      setSearchKeyword('');
                      setSearchResults([]);
                      setHasSearched(false);
                    }}
                    className='absolute right-0.5 top-1/2 flex h-10 w-10 max-md:h-11 max-md:w-11 -translate-y-1/2 items-center justify-center rounded-md text-apex-muted transition-colors hover:text-apex-text'
                  >
                    <X className='h-4 w-4' aria-hidden='true' />
                  </button>
                )}
              </div>
              <ApexButton
                type='submit'
                tone='primary'
                size='md'
                icon={<Search aria-hidden='true' />}
                iconPosition='start'
                disabled={!searchKeyword.trim() || isSearching}
                className='shrink-0'
              >
                {isSearching ? '搜索中...' : '搜索'}
              </ApexButton>
            </div>
          </form>
        )}

        {/* 我的求片列表 */}
        {searchResults.length === 0 && !hasSearched && (
          <div className='mb-8'>
            <div className='mb-4 flex flex-wrap items-center justify-between gap-2.5'>
              <h2 className='text-lg font-semibold text-gray-900 dark:text-gray-100'>
                我的求片
                {myRequests.length > 0 && (
                  <span className='ml-2 text-xs font-normal text-apex-muted tabular-nums'>
                    {myRequests.length}
                  </span>
                )}
              </h2>
              {myRequests.length > 0 && (
                <div
                  role='group'
                  aria-label='筛选求片状态'
                  className='inline-flex items-center gap-1.5 overflow-x-auto scrollbar-hide max-w-full'
                >
                  {(
                    [
                      { key: 'all', label: `全部 ${myRequests.length}` },
                      { key: 'pending', label: `待处理 ${pendingCount}` },
                      { key: 'fulfilled', label: `已上架 ${fulfilledCount}` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type='button'
                      aria-pressed={requestFilter === tab.key}
                      onClick={() => setRequestFilter(tab.key)}
                      className={`shrink-0 min-h-[36px] max-md:min-h-[40px] rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                        requestFilter === tab.key
                          ? 'border-apex-accent/50 bg-apex-selected text-apex-accent'
                          : 'border-apex-line bg-apex-panel/70 text-apex-muted hover:text-apex-text'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {loadingMyRequests ? (
              <div className='flex justify-center py-8'>
                <div className='w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin' />
              </div>
            ) : myRequests.length === 0 ? (
              <div className='text-center py-8 text-gray-500 dark:text-gray-400'>
                暂无求片记录
              </div>
            ) : filteredMyRequests.length === 0 ? (
              <div className='text-center py-8 text-sm text-gray-500 dark:text-gray-400'>
                当前状态下暂无求片记录
              </div>
            ) : (
              <div className='grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4'>
                {filteredMyRequests.map((request) => (
                  <div
                    key={request.id}
                    className='flex min-w-0 flex-col rounded-xl border border-apex-line/80 bg-apex-surface overflow-hidden shadow-sm transition-shadow hover:shadow-md'
                  >
                    {request.poster ? (
                      <img
                        src={request.poster}
                        alt={request.title}
                        className='w-full aspect-[2/3] object-cover'
                      />
                    ) : (
                      <div className='w-full aspect-[2/3] bg-gray-200 dark:bg-gray-700 flex items-center justify-center'>
                        <span className='text-xs text-gray-400'>无海报</span>
                      </div>
                    )}
                    <div className='flex min-w-0 flex-1 flex-col p-2.5 sm:p-3'>
                      <h3 className='text-sm font-semibold text-gray-900 dark:text-gray-100 line-clamp-2 break-words mb-1'>
                        {request.title}
                      </h3>
                      <p className='text-xs text-gray-500 dark:text-gray-400 truncate mb-2'>
                        {request.year || '未知'} · {request.requestCount}人求片
                      </p>
                      <div className={`mt-auto text-xs font-medium px-2 py-1 rounded-md text-center ${
                        request.status === 'fulfilled'
                          ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300'
                          : 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-300'
                      }`}>
                        {request.status === 'fulfilled' ? '已上架' : '待处理'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 搜索结果 */}
        {searchResults.length > 0 ? (
          <div className='mb-8'>
            <div className='mb-4 flex flex-wrap items-center justify-between gap-2'>
              <h2 className='text-lg font-semibold text-gray-900 dark:text-gray-100'>
                搜索结果
                <span className='ml-2 text-xs font-normal text-apex-muted tabular-nums'>
                  {searchResults.length}
                </span>
              </h2>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                onClick={() => {
                  setSearchKeyword('');
                  setSearchResults([]);
                  setHasSearched(false);
                }}
              >
                返回我的求片
              </ApexButton>
            </div>
            <div className='grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 sm:gap-4'>
              {searchResults.map((item) => (
                <div
                  key={item.id}
                  className='flex min-w-0 flex-col overflow-hidden rounded-xl border border-apex-line/80 bg-apex-surface shadow-sm transition-shadow hover:shadow-md'
                >
                  {item.poster_path ? (
                    <img
                      src={processImageUrl(getTMDBImageUrl(item.poster_path, 'w500'))}
                      alt={item.title || item.name}
                      className='w-full aspect-[2/3] object-cover'
                    />
                  ) : (
                    <div className='w-full aspect-[2/3] bg-gray-200 dark:bg-gray-700 flex items-center justify-center'>
                      <span className='text-xs text-gray-400'>无海报</span>
                    </div>
                  )}
                  <div className='flex min-w-0 flex-1 flex-col p-2.5 sm:p-3'>
                    <h3 className='text-sm font-semibold text-gray-900 dark:text-gray-100 line-clamp-2 break-words mb-1'>
                      {item.title || item.name}
                    </h3>
                    <p className='text-xs text-gray-500 dark:text-gray-400 truncate mb-2.5'>
                      {(item.release_date || item.first_air_date)?.split('-')[0] || '未知'}
                      {item.media_type === 'tv' ? ' · 剧集' : ' · 电影'}
                    </p>
                    <ApexButton
                      type='button'
                      tone='primary'
                      size='sm'
                      pull={false}
                      touchExpand
                      onClick={() => handleRequest(item)}
                      disabled={submitting || !isFeatureEnabled}
                      className='mt-auto w-full max-lg:min-h-[44px]'
                    >
                      {submitting ? '处理中...' : !isFeatureEnabled ? '功能已关闭' : '求片'}
                    </ApexButton>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : hasSearched && !isSearching ? (
          <div className='text-center py-12 space-y-3 text-gray-500 dark:text-gray-400'>
            <p>未找到相关影片</p>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() => {
                setSearchKeyword('');
                setSearchResults([]);
                setHasSearched(false);
              }}
            >
              返回我的求片
            </ApexButton>
          </div>
        ) : null}
      </div>

      {/* 提示弹窗 */}
      {alertModal.isOpen && typeof window !== 'undefined' && createPortal(
        <div
          className='ptv-scrim-in fixed inset-0 ptv-modal-scrim z-[1002] flex items-center justify-center'
          style={{
            padding:
              'max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))',
          }}
          onClick={() => setAlertModal({ ...alertModal, isOpen: false })}
        >
          <div
            role='alertdialog'
            aria-modal='true'
            aria-labelledby='request-alert-title'
            onClick={(event) => event.stopPropagation()}
            className='ptv-dialog ptv-modal-in max-h-[calc(100dvh-32px)] max-w-sm w-full overflow-y-auto p-6'
          >
            <div className='flex justify-center mb-4'>
              {alertModal.type === 'success' ? (
                <CheckCircle className='w-12 h-12 text-green-500' aria-hidden='true' />
              ) : (
                <AlertCircle className='w-12 h-12 text-red-500' aria-hidden='true' />
              )}
            </div>
            <h3
              id='request-alert-title'
              className='text-lg font-semibold text-gray-900 dark:text-gray-100 text-center mb-2'
            >
              {alertModal.title}
            </h3>
            <p className='text-sm text-gray-600 dark:text-gray-400 text-center mb-5'>
              {alertModal.message}
            </p>
            <ApexButton
              type='button'
              tone='primary'
              size='md'
              onClick={() => setAlertModal({ ...alertModal, isOpen: false })}
              className='w-full'
            >
              知道了
            </ApexButton>
          </div>
        </div>,
        document.body
      )}

      {/* 季度选择弹窗（头部信息 / 季度列表区 / 提交操作区分区排布） */}
      {showSeasonDialog && typeof window !== 'undefined' && createPortal(
        <div
          className='ptv-scrim-in fixed inset-0 ptv-modal-scrim z-[1001] flex items-center justify-center'
          style={{
            padding:
              'max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))',
          }}
          onClick={() => {
            if (!submitting) setShowSeasonDialog(false);
          }}
        >
          <div
            role='dialog'
            aria-modal='true'
            aria-labelledby='season-dialog-title'
            onClick={(event) => event.stopPropagation()}
            className='ptv-dialog ptv-modal-in flex max-h-[min(84dvh,540px)] w-full max-w-md flex-col overflow-hidden'
          >
            <header className='flex items-start justify-between gap-3 border-b border-apex-line px-5 py-4 mobile-landscape:py-2.5'>
              <div className='min-w-0'>
                <h3
                  id='season-dialog-title'
                  className='text-lg font-bold text-apex-text'
                >
                  选择季度
                </h3>
                <p className='mt-1 text-sm text-apex-muted truncate'>
                  {selectedItem?.title || selectedItem?.name}
                </p>
              </div>
              <button
                type='button'
                aria-label='关闭季度选择'
                disabled={submitting}
                onClick={() => setShowSeasonDialog(false)}
                className='flex h-11 w-11 lg:h-9 lg:w-9 shrink-0 items-center justify-center rounded-lg text-apex-muted transition-colors hover:bg-apex-soft hover:text-apex-text'
              >
                <X className='h-5 w-5' aria-hidden='true' />
              </button>
            </header>

            <div className='min-h-0 flex-1 overflow-y-auto px-5 py-4 mobile-landscape:py-3'>
              {loadingSeasons ? (
                <div className='flex flex-col items-center justify-center gap-2 py-8 text-sm text-apex-muted'>
                  <div className='w-6 h-6 border-2 border-apex-accent border-t-transparent rounded-full animate-spin' />
                  <span>正在加载季度信息...</span>
                </div>
              ) : seasons.length === 0 ? (
                <div className='py-8 text-center text-sm text-apex-muted'>
                  暂未获取到可选季度，请关闭后重试
                </div>
              ) : (
                <div
                  role='group'
                  aria-label='可选剧集季度'
                  className='space-y-2'
                >
                  {seasons.map((season) => {
                    const active = selectedSeason === season.season_number;
                    return (
                      <button
                        type='button'
                        key={season.season_number}
                        aria-pressed={active}
                        onClick={() => setSelectedSeason(season.season_number)}
                        className={`flex w-full min-h-[44px] items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-colors ${
                          active
                            ? 'border-apex-accent/45 bg-apex-selected text-apex-accent font-semibold'
                            : 'border-apex-line bg-apex-soft/60 text-apex-text hover:border-apex-accent/25 hover:bg-apex-soft'
                        }`}
                      >
                        <span className='min-w-0 truncate'>{season.name}</span>
                        {active && (
                          <CheckCircle className='h-4 w-4 shrink-0' aria-hidden='true' />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <footer className='flex items-center gap-3 border-t border-apex-line px-5 py-4 mobile-landscape:py-2.5'>
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                disabled={submitting}
                onClick={() => setShowSeasonDialog(false)}
                className='flex-1'
              >
                取消
              </ApexButton>
              <ApexButton
                type='button'
                tone='primary'
                size='md'
                disabled={loadingSeasons || submitting || seasons.length === 0}
                onClick={handleSeasonConfirm}
                className='flex-1'
              >
                {submitting ? '提交中...' : '确认提交'}
              </ApexButton>
            </footer>
          </div>
        </div>,
        document.body
      )}
    </PageLayout>
  );
}
