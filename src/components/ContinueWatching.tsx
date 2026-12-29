/* eslint-disable no-console */
'use client';

import { AlertTriangle, ChevronRight, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { HomeSectionHeader } from '@/components/HomeSectionHeader';
import { GlassSlideToConfirm } from '@/components/liquid-glass';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogIcon,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { toast } from '@/components/liquid-glass/glass-toast';
import { ApexButton } from '@/components/ui/ApexButton';
import type { PlayRecord } from '@/lib/db.client';
import {
  clearAllPlayRecords,
  getAllPlayRecords,
  getCachedPlayRecordsSnapshot,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { motionDuration } from '@/lib/motion';

import PlayRecordsPanel from '@/components/PlayRecordsPanel';
import VideoCard from '@/components/VideoCard';
import VirtualScrollableRow from '@/components/VirtualScrollableRow';

interface ContinueWatchingProps {
  className?: string;
}

type PlayRecordItem = PlayRecord & { key: string };

export default function ContinueWatching({ className }: ContinueWatchingProps) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  const cachedDisplayLimit = storageType !== 'localstorage' ? 10 : undefined;
  const [playRecords, setPlayRecords] = useState<PlayRecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [confirmDialogMounted, setConfirmDialogMounted] = useState(false);
  const [showPlayRecordsPanel, setShowPlayRecordsPanel] = useState(false);
  const [playRecordsLoaded, setPlayRecordsLoaded] = useState(false);
  const [removingKeys, setRemovingKeys] = useState<Record<string, boolean>>({});
  const removeTimersRef = useRef<Map<string, number>>(new Map());
  const closeDialogTimerRef = useRef<number | null>(null);
  const playRecordsRef = useRef<PlayRecordItem[]>([]);
  playRecordsRef.current = playRecords;

  const clearRemoveTimers = () => {
    removeTimersRef.current.forEach((timerId) => window.clearTimeout(timerId));
    removeTimersRef.current.clear();
  };

  const scheduleCardRemoval = (recordKey: string) => {
    const delay = motionDuration(150);
    if (delay <= 0) {
      setPlayRecords((prev) => prev.filter((item) => item.key !== recordKey));
      return;
    }
    if (removeTimersRef.current.has(recordKey)) return;

    setRemovingKeys((prev) => ({ ...prev, [recordKey]: true }));
    const timerId = window.setTimeout(() => {
      removeTimersRef.current.delete(recordKey);
      setRemovingKeys((prev) => {
        if (!prev[recordKey]) return prev;
        const next = { ...prev };
        delete next[recordKey];
        return next;
      });
      setPlayRecords((prev) => prev.filter((item) => item.key !== recordKey));
    }, delay);
    removeTimersRef.current.set(recordKey, timerId);
  };

  useEffect(() => {
    return () => {
      clearRemoveTimers();
      if (closeDialogTimerRef.current !== null) {
        window.clearTimeout(closeDialogTimerRef.current);
      }
    };
  }, []);

  const updatePlayRecords = (
    allRecords: Record<string, PlayRecord>,
    limit?: number
  ) => {
    const recordsArray = Object.entries(allRecords).map(([key, record]) => ({
      ...record,
      key,
    }));

    const sortedRecords = recordsArray.sort((a, b) => b.save_time - a.save_time);
    setPlayRecords(limit ? sortedRecords.slice(0, limit) : sortedRecords);
  };

  const applyCachedSnapshot = () => {
    const cachedRecords = getCachedPlayRecordsSnapshot();
    if (Object.keys(cachedRecords).length === 0) {
      return false;
    }

    updatePlayRecords(cachedRecords, cachedDisplayLimit);
    setLoading(false);
    return true;
  };

  useEffect(() => {
    const unsubscribe = subscribeToDataUpdates(
      'playRecordsUpdated',
      (newRecords: Record<string, PlayRecord>) => {
        const nextKeys = new Set(Object.keys(newRecords));
        const currentList = playRecordsRef.current;

        if (nextKeys.size === 0 || motionDuration(150) <= 0) {
          clearRemoveTimers();
          setRemovingKeys({});
          updatePlayRecords(newRecords);
          setLoading(false);
          return;
        }

        const removedItems = currentList.filter(
          (item) => !nextKeys.has(item.key)
        );
        if (removedItems.length > 0 && removedItems.length < currentList.length) {
          const nextEntries = Object.entries(newRecords).map(([key, record]) => ({
            ...record,
            key,
          }));
          const nextMap = new Map(nextEntries.map((item) => [item.key, item]));
          const mergedList = currentList
            .map((item) => nextMap.get(item.key) ?? item)
            .concat(
              nextEntries.filter(
                (item) => !currentList.some((existing) => existing.key === item.key)
              )
            )
            .sort((a, b) => b.save_time - a.save_time);

          setPlayRecords(mergedList);
          setLoading(false);
          removedItems.forEach((item) => scheduleCardRemoval(item.key));
          return;
        }

        updatePlayRecords(newRecords);
        setLoading(false);
      }
    );

    const fetchPlayRecords = async () => {
      try {
        const hasCachedSnapshot = applyCachedSnapshot();
        if (!hasCachedSnapshot) {
          setLoading(true);
        }

        const allRecords = await getAllPlayRecords();
        updatePlayRecords(allRecords);
      } catch (error) {
        console.error('获取播放记录失败:', error);
        setPlayRecords([]);
      } finally {
        setLoading(false);
      }
    };

    fetchPlayRecords();
    return unsubscribe;
  }, [cachedDisplayLimit]);

  if (
    !loading &&
    playRecords.length === 0 &&
    !showConfirmDialog &&
    !confirmDialogMounted &&
    !showPlayRecordsPanel &&
    !playRecordsLoaded
  ) {
    return null;
  }

  const getProgress = (record: PlayRecord) => {
    if (record.total_time === 0) return 0;
    return (record.play_time / record.total_time) * 100;
  };

  const parseKey = (key: string) => {
    const [source, id] = key.split('+');
    return { source, id };
  };

  const handleConfirmClear = async () => {
    await clearAllPlayRecords();
    setPlayRecords([]);
    toast.success('已清空全部播放记录');
    if (closeDialogTimerRef.current !== null) {
      window.clearTimeout(closeDialogTimerRef.current);
    }
    closeDialogTimerRef.current = window.setTimeout(() => {
      closeDialogTimerRef.current = null;
      setShowConfirmDialog(false);
    }, 480);
  };

  return (
    <>
      {(loading || playRecords.length > 0) && (
      <section className={`ptv-continue f1-continue f1-home-section ${className || ''}`}>
        <HomeSectionHeader
          kicker='CONTINUE WATCHING'
          title='继续观看'
          actions={
            !loading && playRecords.length > 0 ? (
              <div className='f1-continue-actions'>
                <ApexButton
                  tone='surface'
                  size='md'
                  aria-label='清空全部播放记录'
                  title='清空播放记录'
                  icon={<Trash2 aria-hidden='true' />}
                  iconPosition='start'
                  className='f1-continue-clear-btn text-apex-muted'
                  onClick={() => {
                    setConfirmDialogMounted(true);
                    setShowConfirmDialog(true);
                  }}
                >
                  <span className='f1-clear-label'>清空</span>
                </ApexButton>
                <ApexButton
                  tone='surface'
                  size='md'
                  aria-label='查看全部播放记录'
                  icon={<ChevronRight aria-hidden='true' />}
                  iconPosition='end'
                  onClick={() => {
                    setPlayRecordsLoaded(true);
                    setShowPlayRecordsPanel(true);
                  }}
                >
                  查看全部
                </ApexButton>
              </div>
            ) : undefined
          }
        />
        {loading ? (
          <div className='flex gap-3 sm:gap-4 overflow-x-auto scrollbar-hide pb-2 pt-2'>
            {Array.from({ length: 8 }).map((_, index) => (
              <div
                key={index}
                className='f1-continue-item min-w-[200px] w-52'
              >
                <div className='relative aspect-video w-full overflow-hidden rounded-xl bg-apex-soft animate-pulse'>
                  <div className='absolute inset-0 bg-apex-panel/60' />
                </div>
                <div className='mt-2 h-1 rounded-full bg-apex-soft animate-pulse' />
                <div className='mt-2 h-3.5 w-3/4 rounded bg-apex-soft animate-pulse' />
              </div>
            ))}
          </div>
        ) : (
          <div className='ptv-fade-in' style={{ animationFillMode: 'backwards' }}>
            <VirtualScrollableRow>
              {playRecords.map((record) => {
                const { source, id } = parseKey(record.key);
                return (
                  <div
                    key={record.key}
                    className={`f1-continue-item min-w-[180px] w-48 sm:min-w-[200px] sm:w-52 transition-[opacity,transform] duration-150 ease-[var(--f1-ease-exit)] ${
                      removingKeys[record.key]
                        ? 'opacity-0 scale-95 pointer-events-none'
                        : 'opacity-100 scale-100'
                    }`}
                    style={{ position: 'relative' }}
                  >
                    <VideoCard
                      id={id}
                      title={record.title}
                      poster={record.cover}
                      year={record.year}
                      source={source}
                      source_name={record.source_name}
                      progress={getProgress(record)}
                      episodes={record.total_episodes}
                      currentEpisode={record.index}
                      query={record.search_title}
                      from='playrecord'
                      onDelete={() => scheduleCardRemoval(record.key)}
                      type={record.total_episodes > 1 ? 'tv' : ''}
                      origin={record.origin}
                      orientation='horizontal'
                      playTime={record.play_time}
                      totalTime={record.total_time}
                      isAnime={Boolean(record.is_anime)}
                      isDuanju={Boolean(record.is_duanju)}
                    />
                    {record.new_episodes && record.new_episodes > 0 && (
                      <div
                        className='f1-continue-new-badge'
                        style={{
                          position: 'absolute',
                          top: '-6px',
                          right: '-6px',
                          zIndex: 10,
                          pointerEvents: 'none',
                          width: '28px',
                          height: '28px',
                        }}
                      >
                        <div
                          className='motion-safe:animate-[ping-scale_1.5s_cubic-bezier(0,0,0.2,1)_3]'
                          style={{
                            position: 'absolute',
                            inset: '0',
                            borderRadius: '9999px',
                            backgroundColor: 'var(--ptv-action)',
                          }}
                        />
                        <div
                          style={{
                            position: 'absolute',
                            inset: '0',
                            borderRadius: '9999px',
                            background: 'var(--ptv-action)',
                            color: 'var(--ptv-action-ink)',
                            fontSize: '11px',
                            fontWeight: 700,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            boxShadow: 'var(--f1-shadow-accent)',
                          }}
                        >
                          +{record.new_episodes}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </VirtualScrollableRow>
          </div>
        )}
      </section>
      )}

      <GlassDialog
        alert
        open={showConfirmDialog}
        onOpenChange={(open) => {
          setShowConfirmDialog(open);
        }}
        onOpenChangeComplete={(open) => {
          if (!open) setConfirmDialogMounted(false);
        }}
      >
        <GlassDialogContent>
          <GlassDialogIcon>
            <AlertTriangle className='text-apex-error' aria-hidden='true' />
          </GlassDialogIcon>
          <GlassDialogTitle>清空播放记录？</GlassDialogTitle>
          <GlassDialogDescription>
            所有继续观看的进度将被永久清除，此操作不可恢复。
          </GlassDialogDescription>
          <GlassSlideToConfirm
            pendingLabel='清空中…'
            successLabel='已清空'
            errorLabel='清空失败，请重试'
            onConfirm={handleConfirmClear}
            fillClassName='bg-apex-danger-fill text-white'
          >
            滑动以清空全部播放记录
          </GlassSlideToConfirm>
          <GlassDialogFooter>
            <GlassDialogClose>取消</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {playRecordsLoaded && (
        <PlayRecordsPanel
          isOpen={showPlayRecordsPanel}
          onClose={() => setShowPlayRecordsPanel(false)}
        />
      )}
    </>
  );
}
