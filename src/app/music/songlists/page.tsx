'use client';

import { ChevronDown, ChevronLeft, ChevronRight, Disc3, X } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { reportAppError,requestJson } from '@/lib/app-error';
import { cn } from '@/lib/cn';
import { musicSources, normalizeSource } from '@/lib/music/shared';

import ErrorNotice from '@/components/ErrorNotice';
import CoverCard from '@/components/music/CoverCard';
import MusicEmpty, { MusicCardGridSkeleton } from '@/components/music/MusicEmpty';
import MusicPage from '@/components/music/MusicPage';
import MusicSwitch from '@/components/music/MusicSwitch';
import {
  MUSIC_COVER_GRID,
  MUSIC_ICON_BUTTON,
  MUSIC_LABEL,
  MUSIC_MUTED,
  MUSIC_PAGER,
  MUSIC_PAGER_TEXT,
  MUSIC_SWITCH_CARET,
  MUSIC_SWITCH_KEY,
  MUSIC_SWITCH_VALUE,
  MUSIC_TAG,
  MUSIC_TAG_ACTIVE,
  MUSIC_TAG_GROUP,
  MUSIC_TAG_GROUP_LABEL,
  MUSIC_TAG_IDLE,
  MUSIC_TAG_WRAP,
} from '@/components/music/tokens';
import { ApexButton } from '@/components/ui/ApexButton';

interface SongListItem {
  id: string;
  name: string;
  pic?: string;
  source: string;
  author?: string;
  desc?: string;
  play_count?: string | number;
  total?: number;
  updateFrequency?: string;
}

interface SongListTag {
  id: string;
  name: string;
}

interface SongListGroup {
  name: string;
  list: SongListTag[];
}

const sortOptions = [
  { id: 'hot', label: '最热' },
  { id: 'new', label: '最新' },
];

const sourceOptions = musicSources.map((item) => ({
  key: item.key,
  label: item.label,
  monogram: item.monogram,
}));

const SONGLIST_CACHE_TTL = 60 * 60 * 1000;

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const cached = JSON.parse(raw);
    if (Date.now() - Number(cached.timestamp || 0) > SONGLIST_CACHE_TTL) return null;
    return cached.data as T;
  } catch {
    return null;
  }
}

function writeCache(key: string, data: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify({ data, timestamp: Date.now() }));
  } catch {
    // ignore cache write failure
  }
}

export default function MusicSongListsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const source = normalizeSource(searchParams.get('source'));
  const tagId = searchParams.get('tagId') || '';
  const sortId = searchParams.get('sortId') || 'hot';
  const page = Number(searchParams.get('page') || '1');

  const [showTagMenu, setShowTagMenu] = useState(false);
  const tagTriggerRef = useRef<HTMLButtonElement>(null);
  const [groups, setGroups] = useState<SongListGroup[]>([]);
  const [hotTags, setHotTags] = useState<SongListTag[]>([]);
  const [songLists, setSongLists] = useState<SongListItem[]>([]);
  // 两个初值都给 true，理由同 rankings 页：挂载即发请求，false 会先闪一帧空态。
  const [loadingTags, setLoadingTags] = useState(true);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState<unknown>(null);
  const [tagError, setTagError] = useState<unknown>(null);
  const [retryList, setRetryList] = useState(0);
  const [retryTags, setRetryTags] = useState(0);
  const [total, setTotal] = useState(0);
  const [activeTagLabel, setActiveTagLabel] = useState(tagId);
  const [activeSource, setActiveSource] = useState(source);
  const [activeSortId, setActiveSortId] = useState(sortId);

  const currentSourceLabel = musicSources.find((item) => item.key === activeSource)?.label || '音源';

  const updateQuery = (next: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams(searchParams.toString());
    Object.entries(next).forEach(([key, value]) => {
      if (value === undefined || value === '') params.delete(key);
      else params.set(key, String(value));
    });
    if ('source' in next) {
      setGroups([]);
      setHotTags([]);
      setSongLists([]);
      setLoadingTags(true);
      setLoadingList(true);
    } else if ('tagId' in next || 'sortId' in next || 'page' in next) {
      setSongLists([]);
      setLoadingList(true);
    }
    router.push(`/music/songlists?${params.toString()}`);
  };

  useEffect(() => {
    setActiveTagLabel(tagId);
  }, [tagId]);

  useEffect(() => {
    setActiveSource(source);
  }, [source]);

  useEffect(() => {
    setActiveSortId(sortId);
  }, [sortId]);

  // 分类面板是点击开合的（原来是 hover 开）。hover 在触屏上等于没有，
  // 而且鼠标从触发器挪到面板的路上会闪一下关掉。
  useEffect(() => {
    if (!showTagMenu) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowTagMenu(false);
        tagTriggerRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showTagMenu]);

  useEffect(() => {
    const cacheKey = `music_songlist_tags_${source}`;
    const cached = readCache<{ groups: SongListGroup[]; hotTags: SongListTag[] }>(cacheKey);
    setLoadingTags(true);
    setTagError(null);
    if (cached) {
      setGroups(cached.groups || []);
      setHotTags(cached.hotTags || []);
    }

    requestJson<any>(`/api/music/v2/discovery/songlist-tags?source=${source}`, undefined, '获取歌单分类')
      .then((data) => {
        if (data.success) {
          const next = {
            groups: data.data?.groups || [],
            hotTags: data.data?.hotTags || [],
          };
          setGroups(next.groups);
          setHotTags(next.hotTags);
          writeCache(cacheKey, next);
        } else if (!cached) {
          setGroups([]);
          setHotTags([]);
        }
      })
      .catch((error) => {
        reportAppError(error, '获取歌单分类');
        if (!cached) {
          setTagError(error);
          setGroups([]);
          setHotTags([]);
        }
      })
      .finally(() => setLoadingTags(false));
  }, [source, retryTags]);

  useEffect(() => {
    const cacheKey = `music_songlists_${source}_${tagId}_${sortId}_${page}`;
    const cached = readCache<{ list: SongListItem[]; total: number }>(cacheKey);
    setLoadingList(true);
    setListError(null);
    if (cached) {
      setSongLists(cached.list || []);
      setTotal(cached.total || 0);
    }

    requestJson<any>(`/api/music/v2/discovery/songlists?source=${source}&tagId=${encodeURIComponent(tagId)}&sortId=${encodeURIComponent(sortId)}&page=${page}`, undefined, '获取歌单')
      .then((data) => {
        if (data.success) {
          const next = {
            list: data.data?.list || [],
            total: data.data?.total || 0,
          };
          setSongLists(next.list);
          setTotal(next.total);
          writeCache(cacheKey, next);
        } else if (!cached) {
          setSongLists([]);
          setTotal(0);
        }
      })
      .catch((error) => {
        reportAppError(error, '获取歌单');
        if (!cached) {
          setListError(error);
          setSongLists([]);
          setTotal(0);
        }
      })
      .finally(() => setLoadingList(false));
  }, [source, tagId, sortId, page, retryList]);

  const openDetail = (item: SongListItem) => {
    router.push(`/music/songlists/${item.source}/${encodeURIComponent(item.id)}?name=${encodeURIComponent(item.name)}`);
  };

  const selectTag = (name: string, restoreFocus = false) => {
    setActiveTagLabel(name);
    setShowTagMenu(false);
    updateQuery({ tagId: name, page: 1 });
    if (restoreFocus) {
      requestAnimationFrame(() => {
        tagTriggerRef.current?.focus();
      });
    }
  };

  const flatTags = hotTags.length > 0 ? hotTags : groups.flatMap((group) => group.list || []);
  const selectedTagLabel = activeTagLabel || '全部分类';

  return (
    <MusicPage
      title='推荐歌单'
      subtitle={`歌单 · ${currentSourceLabel}`}
      actions={
        <MusicSwitch
          field='音源'
          value={activeSource}
          options={sourceOptions}
          onChange={(next) => {
            setActiveSource(next);
            updateQuery({ source: next, tagId: '', page: 1 });
          }}
        />
      }
    >
      <div className='f1-music-filterbar mb-5 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3'>
        <div className='flex w-full min-w-0 max-w-full flex-nowrap items-center gap-2 sm:w-auto sm:flex-wrap sm:gap-2.5'>
          {/* 两个选项：摊开比收进下拉少一次点击，也不用记"现在选的是哪个"。 */}
          <div className='inline-flex shrink-0 items-center gap-1.5' role='group' aria-label='排序'>
            {sortOptions.map((item) => {
              const active = activeSortId === item.id;
              return (
                <ApexButton
                  key={item.id}
                  tone={active ? 'primary' : 'surface'}
                  size='md'
                  pull={false}
                  touchExpand
                  aria-pressed={active}
                  onClick={() => {
                    setActiveSortId(item.id);
                    updateQuery({ sortId: item.id, page: 1 });
                  }}
                >
                  {item.label}
                </ApexButton>
              );
            })}
          </div>

          <div className='relative min-w-0 max-w-full flex-1 sm:flex-none'>
            <ApexButton
              asChild
              tone='surface'
              size='md'
              pull={false}
              touchExpand
              className='max-w-full min-w-0 gap-0! rounded-[10px] px-0! text-[13px]! font-normal'
            >
              <button
                ref={tagTriggerRef}
                type='button'
                onClick={() => setShowTagMenu((open) => !open)}
                title={`分类：${selectedTagLabel}`}
                aria-label={`分类：${selectedTagLabel}`}
                aria-haspopup='dialog'
                aria-expanded={showTagMenu}
              >
                <span className={cn(MUSIC_SWITCH_KEY, 'inline-flex h-full shrink-0 items-center')}>
                  分类
                </span>
                <span className={cn(MUSIC_SWITCH_VALUE, 'min-w-0 flex-1 overflow-hidden')}>
                  <span className='min-w-0 truncate'>{selectedTagLabel}</span>
                  <ChevronDown
                    className={cn(
                      MUSIC_SWITCH_CARET,
                      'size-3! transition-transform duration-200',
                      showTagMenu && 'rotate-180'
                    )}
                    strokeWidth={2.5}
                  />
                </span>
              </button>
            </ApexButton>

            {showTagMenu ? (
              <>
                <button
                  type='button'
                  tabIndex={-1}
                  aria-label='关闭分类'
                  className='fixed inset-0 z-[190] cursor-default'
                  onClick={() => {
                    setShowTagMenu(false);
                    tagTriggerRef.current?.focus();
                  }}
                />
                {/* 窄屏固定居中并限高内滚，桌面贴齐触发器向右/左自然展开。 */}
                <div
                  role='dialog'
                  aria-modal='true'
                  aria-label='选择歌单分类'
                  className='ptv-pop-in fixed inset-x-4 top-[calc(56px+var(--safe-top,0px)+16px)] z-[200] flex max-h-[min(65dvh,460px)] flex-col overflow-hidden rounded-[10px] border border-music-edge bg-music-paper shadow-[0_18px_40px_-18px_var(--ptv-media-bg-alpha-55)] sm:absolute sm:inset-x-auto sm:left-0 sm:top-[calc(100%+6px)] sm:w-[min(720px,calc(100vw-3rem))] sm:max-h-[min(65vh,480px)] dark:border-music-night-edge dark:bg-music-night-card'
                >
                  <div className='flex shrink-0 items-center justify-between gap-2 border-b border-music-edge px-4 py-2.5 dark:border-music-night-edge'>
                    <span className={MUSIC_LABEL}>歌单分类</span>
                    <div className='flex items-center gap-2'>
                      {tagId ? (
                        <ApexButton
                          tone='surface'
                          size='sm'
                          pull={false}
                          onClick={() => selectTag('', true)}
                        >
                          清除分类
                        </ApexButton>
                      ) : null}
                      <button
                        type='button'
                        aria-label='关闭分类'
                        title='关闭分类'
                        onClick={() => {
                          setShowTagMenu(false);
                          tagTriggerRef.current?.focus();
                        }}
                        className={MUSIC_ICON_BUTTON}
                      >
                        <X className='h-4 w-4' strokeWidth={2} />
                      </button>
                    </div>
                  </div>

                  <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4'>
                    {loadingTags ? (
                      <p className={cn(MUSIC_LABEL, 'py-6 text-center')}>正在取分类…</p>
                    ) : tagError ? (
                      <ErrorNotice error={tagError} context='获取歌单分类' onRetry={() => setRetryTags((value) => value + 1)} />
                    ) : flatTags.length === 0 ? (
                      <p className={cn(MUSIC_MUTED, 'py-6 text-center font-music-body text-[calc(12*var(--music-px))]')}>
                        当前音源无法获取此分类
                      </p>
                    ) : (
                      <>
                        {hotTags.length > 0 ? (
                          <div className={MUSIC_TAG_GROUP}>
                            <span className={MUSIC_TAG_GROUP_LABEL}>热门分类</span>
                            <div className={MUSIC_TAG_WRAP}>
                              {hotTags.map((tag) => (
                                <button
                                  key={tag.id}
                                  type='button'
                                  onClick={() => selectTag(tag.name, true)}
                                  className={cn(
                                    MUSIC_TAG,
                                    tagId === tag.name ? MUSIC_TAG_ACTIVE : MUSIC_TAG_IDLE
                                  )}
                                >
                                  {tag.name}
                                </button>
                              ))}
                            </div>
                          </div>
                        ) : null}

                        {groups.map((group) => (
                          <div key={group.name} className={MUSIC_TAG_GROUP}>
                            <span className={MUSIC_TAG_GROUP_LABEL}>{group.name}</span>
                            <div className={MUSIC_TAG_WRAP}>
                              {group.list.map((tag) => (
                                <button
                                  key={tag.id}
                                  type='button'
                                  onClick={() => selectTag(tag.name, true)}
                                  className={cn(
                                    MUSIC_TAG,
                                    tagId === tag.name ? MUSIC_TAG_ACTIVE : MUSIC_TAG_IDLE
                                  )}
                                >
                                  {tag.name}
                                </button>
                              ))}
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      </div>

      {loadingList ? (
        <MusicCardGridSkeleton count={10} />
      ) : listError ? (
        <ErrorNotice error={listError} context='获取歌单' onRetry={() => setRetryList((value) => value + 1)} />
      ) : songLists.length > 0 ? (
        <div className={`${MUSIC_COVER_GRID} f1-album-grid`}>
          {songLists.map((item) => (
            <CoverCard
              key={item.id}
              name={item.name}
              cover={item.pic}
              sub={item.author || '未知作者'}
              meta={item.total ? `${item.total} 首` : ''}
              onOpen={() => openDetail(item)}
            />
          ))}
        </div>
      ) : (
        <MusicEmpty
          icon={Disc3}
          title={tagId ? '这个分类下没有歌单' : '当前音源无法获取此歌单'}
          hint={tagId ? '换个分类，或点上面的分类再选一次。' : '换一个音源试试。'}
          action={
            tagId ? (
              <ApexButton
                tone='primary'
                size='md'
                pull={false}
                onClick={() => selectTag('')}
              >
                清除分类
              </ApexButton>
            ) : null
          }
        />
      )}

      {total > 0 ? (
        <nav aria-label='歌单分页' className={MUSIC_PAGER}>
          <ApexButton
            tone='surface'
            size='md'
            pull={false}
            touchExpand
            disabled={page <= 1}
            icon={<ChevronLeft aria-hidden='true' />}
            iconPosition='start'
            onClick={() => updateQuery({ page: page - 1 })}
          >
            上一页
          </ApexButton>
          <span className={MUSIC_PAGER_TEXT}>第 {page} 页</span>
          <ApexButton
            tone='surface'
            size='md'
            pull={false}
            touchExpand
            disabled={songLists.length === 0}
            icon={<ChevronRight aria-hidden='true' />}
            iconPosition='end'
            onClick={() => updateQuery({ page: page + 1 })}
          >
            下一页
          </ApexButton>
        </nav>
      ) : null}
    </MusicPage>
  );
}
