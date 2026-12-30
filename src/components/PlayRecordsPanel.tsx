'use client';

import { AlertTriangle, Check, History, Trash2, X } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import type { PlayRecord } from '@/lib/db.client';
import {
  clearAllPlayRecords,
  deletePlayRecords,
  getAllPlayRecords,
  subscribeToDataUpdates,
} from '@/lib/db.client';
import { F1_TRANSITIONS } from '@/lib/motion';

import { AnimatedNumber } from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';
import VideoCard from '@/components/VideoCard';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

type PlayRecordItem = PlayRecord & {
  key: string;
};

interface PlayRecordsPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

const parseKey = (key: string) => {
  const [source, id] = key.split('+');
  return { source, id };
};

const getProgress = (record: PlayRecord) => {
  if (record.total_time === 0) return 0;
  return (record.play_time / record.total_time) * 100;
};

export default function PlayRecordsPanel({
  isOpen,
  onClose,
}: PlayRecordsPanelProps) {
  const [playRecords, setPlayRecords] = useState<PlayRecordItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [showDeleteSelectedDialog, setShowDeleteSelectedDialog] =
    useState(false);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const isClient = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  const loadPlayRecords = async () => {
    setLoading(true);
    try {
      const allRecords = await getAllPlayRecords();
      const sorted = Object.entries(allRecords)
        .map(([key, record]) => ({
          ...record,
          key,
        }))
        .sort((a, b) => b.save_time - a.save_time);
      setPlayRecords(sorted);
      setSelectedKeys((prev) => {
        if (prev.size === 0) return prev;
        const availableKeys = new Set(sorted.map((record) => record.key));
        return new Set(
          Array.from(prev).filter((key) => availableKeys.has(key))
        );
      });
    } catch (error) {
      console.error('加载播放记录失败:', error);
      setPlayRecords([]);
    } finally {
      setLoading(false);
    }
  };

  const handleClearAll = async () => {
    try {
      await clearAllPlayRecords();
      setPlayRecords([]);
      setSelectedKeys(new Set());
      setEditMode(false);
      setShowConfirmDialog(false);
    } catch (error) {
      console.error('清空播放记录失败:', error);
    }
  };

  const toggleEditMode = () => {
    setEditMode((prev) => {
      if (prev) {
        setSelectedKeys(new Set());
      }
      return !prev;
    });
  };

  const toggleSelected = (key: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const selectAll = () => {
    setSelectedKeys(new Set(playRecords.map((record) => record.key)));
  };

  const handleDeleteSelected = async () => {
    if (selectedKeys.size === 0) return;

    setDeletingSelected(true);
    try {
      const keysToDelete = Array.from(selectedKeys);
      await deletePlayRecords(keysToDelete);
      setPlayRecords((prev) =>
        prev.filter((record) => !selectedKeys.has(record.key))
      );
      setSelectedKeys(new Set());
      setEditMode(false);
      setShowDeleteSelectedDialog(false);
    } catch (error) {
      console.error('删除选中播放记录失败:', error);
    } finally {
      setDeletingSelected(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    loadPlayRecords();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (showDeleteSelectedDialog) {
          if (!deletingSelected) {
            setShowDeleteSelectedDialog(false);
          }
        } else if (showConfirmDialog) {
          setShowConfirmDialog(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showConfirmDialog, showDeleteSelectedDialog, deletingSelected, onClose]);

  useEffect(() => {
    const unsubscribe = subscribeToDataUpdates(
      'playRecordsUpdated',
      (newRecords: Record<string, PlayRecord>) => {
        if (!isOpen) return;
        const sorted = Object.entries(newRecords)
          .map(([key, record]) => ({
            ...record,
            key,
          }))
          .sort((a, b) => b.save_time - a.save_time);
        setPlayRecords(sorted);
        setSelectedKeys((prev) => {
          if (prev.size === 0) return prev;
          const availableKeys = new Set(sorted.map((record) => record.key));
          return new Set(
            Array.from(prev).filter((key) => availableKeys.has(key))
          );
        });
      }
    );

    return () => {
      unsubscribe();
    };
  }, [isOpen]);

  const selectedCount = selectedKeys.size;
  const allSelected =
    playRecords.length > 0 && selectedCount === playRecords.length;

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div
            key='play-records-panel-overlay'
            className='fixed inset-0 z-[1000] flex items-center justify-center p-4'
          >
            <m.div
              key='play-records-panel-scrim'
              className='absolute inset-0 ptv-modal-scrim'
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
              exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
              onClick={onClose}
              aria-hidden='true'
            />

            <m.div
              key='play-records-panel-dialog'
              role='dialog'
              aria-modal='true'
              aria-label='播放记录'
              className='ptv-modal-surface relative z-10 w-full max-w-4xl max-h-[calc(100dvh-2rem)] rounded-xl border flex flex-col overflow-hidden'
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
              exit={{ opacity: 0, y: 8, transition: F1_TRANSITIONS.modalExit }}
            >
        <div className='flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6 sm:py-4 border-b border-gray-200 dark:border-gray-700'>
          <div className='flex items-center gap-2'>
            <History className='w-5 h-5 text-sky-500' />
            <h3 className='text-lg font-bold text-gray-800 dark:text-gray-200'>
              播放记录
            </h3>
            {playRecords.length > 0 && (
              <span className='px-2 py-0.5 text-xs font-medium bg-sky-100 text-sky-800 dark:bg-sky-900/30 dark:text-sky-300 rounded-full'>
                <AnimatedNumber value={playRecords.length} /> 项
              </span>
            )}
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            {playRecords.length > 0 &&
              (editMode ? (
                <>
                  <ApexButton
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={
                      allSelected ? () => setSelectedKeys(new Set()) : selectAll
                    }
                  >
                    {allSelected ? '取消全选' : '全选'}
                  </ApexButton>
                  <ApexButton
                    tone='primary'
                    size='sm'
                    pull={false}
                    icon={<Trash2 className='w-3.5 h-3.5' aria-hidden='true' />}
                    iconPosition='start'
                    onClick={() => setShowDeleteSelectedDialog(true)}
                    disabled={selectedCount === 0 || deletingSelected}
                    className='!bg-red-600 !text-white !border-red-600/30'
                  >
                    删除{selectedCount > 0 ? `(${selectedCount})` : ''}
                  </ApexButton>
                  <ApexButton
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={toggleEditMode}
                  >
                    取消
                  </ApexButton>
                </>
              ) : (
                <>
                  <ApexButton
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={toggleEditMode}
                  >
                    编辑
                  </ApexButton>
                  <ApexButton
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => setShowConfirmDialog(true)}
                    className='!text-red-600 dark:!text-red-400'
                  >
                    清空全部
                  </ApexButton>
                </>
              ))}
            <button
              type='button'
              onClick={onClose}
              className='flex min-h-11 min-w-11 h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors'
              aria-label='关闭'
            >
              <X className='w-5 h-5' aria-hidden='true' />
            </button>
          </div>
        </div>

        <div className='min-h-0 flex-1 overflow-y-auto p-6'>
          {loading ? (
            <div className='flex items-center justify-center py-12'>
              <div className='w-8 h-8 border-4 border-sky-500 border-t-transparent rounded-full animate-spin'></div>
            </div>
          ) : playRecords.length === 0 ? (
            <div className='flex flex-col items-center justify-center py-12 text-gray-500 dark:text-gray-400'>
              <History className='w-12 h-12 mb-3 opacity-30' />
              <p className='text-sm font-medium text-gray-700 dark:text-gray-300'>暂无播放记录</p>
              <p className='mt-1.5 max-w-xs text-center text-xs text-gray-500 dark:text-gray-400'>
                开始观看任意影片或剧集后，进度会自动保存在这里。
              </p>
            </div>
          ) : (
            <div className='grid grid-cols-3 gap-x-2 gap-y-14 sm:gap-y-20 px-0 sm:px-2 sm:grid-cols-[repeat(auto-fill,_minmax(11rem,_1fr))] sm:gap-x-8'>
              {playRecords.map((record) => {
                const { source, id } = parseKey(record.key);
                const checked = selectedKeys.has(record.key);

                return (
                  <div key={record.key} className='relative w-full'>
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
                      onDelete={() =>
                        setPlayRecords((prev) =>
                          prev.filter((item) => item.key !== record.key)
                        )
                      }
                      type={record.total_episodes > 1 ? 'tv' : ''}
                      origin={record.origin}
                      playTime={record.play_time}
                      totalTime={record.total_time}
                      isDuanju={Boolean(record.is_duanju)}
                    />
                    {editMode && (
                      <button
                        type='button'
                        aria-label={
                          checked ? '取消选择播放记录' : '选择播放记录'
                        }
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          toggleSelected(record.key);
                        }}
                        className={`ptv-fade-in absolute inset-0 z-20 rounded-lg transition-colors ${
                          checked
                            ? 'bg-sky-500/15 ring-2 ring-sky-500'
                            : 'bg-black/5 hover:bg-sky-500/10 dark:bg-black/20'
                        }`}
                      >
                        <span
                          className={`absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 shadow-md transition-colors ${
                            checked
                              ? 'border-sky-500 bg-sky-500 text-white'
                              : 'border-white bg-black/40 text-transparent'
                          }`}
                        >
                          <Check className='h-4 w-4' />
                        </span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
            </m.div>
          </div>
        )}
      </AnimatePresence>

      {isClient &&
        createPortal(
          <AnimatePresence>
            {showConfirmDialog && (
              <div
                key='play-records-clear-overlay'
                className='fixed inset-0 z-[9999] flex items-center justify-center p-4'
              >
                <m.div
                  key='play-records-clear-scrim'
                  className='absolute inset-0 ptv-modal-scrim'
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                  exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                  onClick={() => setShowConfirmDialog(false)}
                  aria-hidden='true'
                />
                <m.div
                  key='play-records-clear-dialog'
                  role='alertdialog'
                  aria-modal='true'
                  aria-label='清空播放记录'
                  className='ptv-modal-surface relative z-10 rounded-lg max-w-md w-full border'
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
                  exit={{ opacity: 0, y: 8, transition: F1_TRANSITIONS.modalExit }}
                >
                  <div className='p-6'>
                    <div className='flex items-start gap-4 mb-4'>
                      <div className='flex-shrink-0'>
                        <AlertTriangle className='w-8 h-8 text-red-500' />
                      </div>
                      <div className='flex-1'>
                        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2'>
                          清空播放记录
                        </h3>
                        <p className='text-sm text-gray-600 dark:text-gray-400'>
                          确定要清空所有播放记录吗？此操作不可恢复。
                        </p>
                      </div>
                    </div>

                    <div className='flex gap-3 mt-6'>
                      <ApexButton
                        tone='surface'
                        size='md'
                        pull={false}
                        onClick={() => setShowConfirmDialog(false)}
                        className='flex-1'
                      >
                        取消
                      </ApexButton>
                      <ApexButton
                        tone='primary'
                        size='md'
                        pull={false}
                        onClick={handleClearAll}
                        className='flex-1 !bg-red-600 !text-white !border-red-600/30'
                      >
                        确定清空
                      </ApexButton>
                    </div>
                  </div>
                </m.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}

      {isClient &&
        createPortal(
          <AnimatePresence>
            {showDeleteSelectedDialog && (
              <div
                key='play-records-delete-overlay'
                className='fixed inset-0 z-[9999] flex items-center justify-center p-4'
              >
                <m.div
                  key='play-records-delete-scrim'
                  className='absolute inset-0 ptv-modal-scrim'
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                  exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                  onClick={() =>
                    !deletingSelected && setShowDeleteSelectedDialog(false)
                  }
                  aria-hidden='true'
                />
                <m.div
                  key='play-records-delete-dialog'
                  role='alertdialog'
                  aria-modal='true'
                  aria-label='删除播放记录'
                  className='ptv-modal-surface relative z-10 rounded-lg max-w-md w-full border'
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
                  exit={{ opacity: 0, y: 8, transition: F1_TRANSITIONS.modalExit }}
                >
                  <div className='p-6'>
                    <div className='flex items-start gap-4 mb-4'>
                      <div className='flex-shrink-0'>
                        <AlertTriangle className='w-8 h-8 text-red-500' />
                      </div>
                      <div className='flex-1'>
                        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2'>
                          删除播放记录
                        </h3>
                        <p className='text-sm text-gray-600 dark:text-gray-400'>
                          确定要删除选中的 <AnimatedNumber value={selectedCount} />{' '}
                          条播放记录吗？此操作不可恢复。
                        </p>
                      </div>
                    </div>

                    <div className='flex gap-3 mt-6'>
                      <ApexButton
                        tone='surface'
                        size='md'
                        pull={false}
                        onClick={() => setShowDeleteSelectedDialog(false)}
                        disabled={deletingSelected}
                        className='flex-1'
                      >
                        取消
                      </ApexButton>
                      <ApexButton
                        tone='primary'
                        size='md'
                        pull={false}
                        onClick={handleDeleteSelected}
                        disabled={deletingSelected}
                        className='flex-1 !bg-red-600 !text-white !border-red-600/30'
                      >
                        {deletingSelected ? '删除中...' : '确定删除'}
                      </ApexButton>
                    </div>
                  </div>
                </m.div>
              </div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}
