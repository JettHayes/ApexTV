'use client';

import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';
import { F1_TRANSITIONS } from '@/lib/motion';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AnimatedNumber, NumberFlowGroup } from '@/components/motion';
import { ApexButton } from '@/components/ui/ApexButton';

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

interface OfflineDownloadTask {
  id: string;
  source: string;
  videoId: string;
  episodeIndex: number;
  title: string;
  m3u8Url: string;
  status: 'pending' | 'downloading' | 'completed' | 'error' | 'paused';
  progress: number;
  totalSegments: number;
  downloadedSegments: number;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  downloadDir: string;
  metadata?: {
    videoTitle?: string;
    cover?: string;
    description?: string;
    year?: string;
    rating?: number;
    totalEpisodes?: number;
  };
}

interface OfflineDownloadPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export function OfflineDownloadPanel({ isOpen, onClose }: OfflineDownloadPanelProps) {
  const [tasks, setTasks] = useState<OfflineDownloadTask[]>([]);
  const [loading] = useState(false);
  const [error, setError] = useState('');
  const mounted = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );
  const [viewMode, setViewMode] = useState<'tasks' | 'library'>('tasks'); // 视图模式：任务列表或视频库
  const [pendingDelete, setPendingDelete] = useState<{
    title: string;
    message: string;
    confirmText: string;
    taskIds: string[];
  } | null>(null);

  // Escape 关闭
  useEffect(() => {
    if (!isOpen || !mounted) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (pendingDelete) {
          setPendingDelete(null);
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, mounted, onClose, pendingDelete]);

  // 获取任务列表
  const fetchTasks = async () => {
    try {
      const response = await fetch('/api/offline-download');
      const data = await readJsonResponse<{ tasks: OfflineDownloadTask[] }>(response, '获取离线下载任务');
      setTasks(data.tasks || []);
      setError('');
    } catch (error) {
      reportAppError(error, '获取离线下载任务');
      setError(formatAppError(error, '获取离线下载任务'));
    }
  };

  // 删除任务
  const handleDeleteTask = async (taskId: string) => {
    try {
      const response = await fetch(`/api/offline-download?taskId=${taskId}`, {
        method: 'DELETE',
      });

      await readJsonResponse(response, '删除离线下载任务');
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
    } catch (error) {
      reportAppError(error, "删除任务失败");
      setError(formatAppError(error, '删除离线下载任务'));
    }
  };

  // 重试任务
  const handleRetryTask = async (taskId: string) => {
    try {
      const response = await fetch(`/api/offline-download?taskId=${taskId}&action=retry`, {
        method: 'PUT',
      });

      await readJsonResponse(response, '重试离线下载任务');
      {
        // 更新任务状态（保留进度，只重试失败的片段）
        setTasks((prev) =>
          prev.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: 'pending',
                  errorMessage: undefined,
                  updatedAt: new Date().toISOString(),
                }
              : t
          )
        );
        // 立即刷新以获取最新状态
        fetchTasks();
      }
    } catch (error) {
      reportAppError(error, "重试任务失败");
      setError(formatAppError(error, '重试离线下载任务'));
    }
  };

  // 定期刷新任务列表
  useEffect(() => {
    if (isOpen) {
      fetchTasks();
      const interval = setInterval(fetchTasks, 3000); // 每3秒刷新一次
      return () => clearInterval(interval);
    }
  }, [isOpen]);

  if (!mounted) {
    return null;
  }

  const getStatusText = (status: OfflineDownloadTask['status']) => {
    switch (status) {
      case 'pending':
        return '等待中';
      case 'downloading':
        return '下载中';
      case 'paused':
        return '已暂停';
      case 'completed':
        return '已完成';
      case 'error':
        return '错误';
      default:
        return '未知';
    }
  };

  const getStatusColor = (status: OfflineDownloadTask['status']) => {
    switch (status) {
      case 'pending':
        return 'text-gray-500 dark:text-gray-400';
      case 'downloading':
        return 'text-blue-500 dark:text-blue-400';
      case 'paused':
        return 'text-yellow-500 dark:text-yellow-400';
      case 'completed':
        return 'text-green-500 dark:text-green-400';
      case 'error':
        return 'text-red-500 dark:text-red-400';
      default:
        return 'text-gray-500 dark:text-gray-400';
    }
  };

  // 获取视频库中的视频（按videoId分组，包含已完成和有进度的任务）
  const getLibraryVideos = () => {
    // 筛选已完成或有下载进度的任务
    const libraryTasks = tasks.filter((t) => t.status === 'completed' || t.progress > 0);
    const videoMap = new Map<string, { video: OfflineDownloadTask; episodes: OfflineDownloadTask[] }>();

    libraryTasks.forEach((task) => {
      const key = `${task.source}_${task.videoId}`;
      if (!videoMap.has(key)) {
        videoMap.set(key, { video: task, episodes: [] });
      }
      videoMap.get(key)!.episodes.push(task);
    });

    // 按集数排序
    videoMap.forEach((value) => {
      value.episodes.sort((a, b) => a.episodeIndex - b.episodeIndex);
    });

    return Array.from(videoMap.values());
  };

  const libraryVideos = getLibraryVideos();

  const panelContent = (
    <AnimatePresence>
      {isOpen && (
        <div
          key='offline-download-overlay'
          className='fixed inset-0 z-[9999] flex items-center justify-center p-4'
        >
          <m.div
            key='offline-download-scrim'
            className='absolute inset-0 ptv-modal-scrim'
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
            exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
            onClick={onClose}
            aria-hidden='true'
          />
          <m.div
            key='offline-download-dialog'
            role='dialog'
            aria-modal='true'
            aria-label='离线文件管理'
            className='ptv-dialog f1-task-dialog ptv-offline-panel relative z-10 rounded-lg w-full max-w-4xl max-h-[80vh] flex flex-col'
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
            exit={{ opacity: 0, y: 8, transition: F1_TRANSITIONS.modalExit }}
          >
        {/* 标题栏 */}
        <div className='ptv-offline-header flex flex-wrap items-center justify-between gap-3 p-4 border-b border-gray-200 dark:border-gray-700'>
          <h2 className='text-xl font-bold text-gray-900 dark:text-white'>
            {viewMode === 'tasks' ? '离线下载任务列表' : '视频库'}
          </h2>
          <div className='flex items-center gap-3'>
            {/* 视图切换按钮 */}
            <div className='ptv-offline-tabs flex gap-2'>
              <ApexButton
                tone={viewMode === 'tasks' ? 'primary' : 'surface'}
                size='sm'
                pull={false}
                onClick={() => setViewMode('tasks')}
              >
                任务列表
              </ApexButton>
              <ApexButton
                tone={viewMode === 'library' ? 'primary' : 'surface'}
                size='sm'
                pull={false}
                onClick={() => setViewMode('library')}
              >
                视频库 ({libraryVideos.length})
              </ApexButton>
            </div>
            {/* 关闭按钮 */}
            <button
              type='button'
              onClick={onClose}
              aria-label='关闭离线下载'
              className='flex h-10 w-10 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200 transition-colors'
            >
              <svg className='w-5 h-5' fill='none' stroke='currentColor' viewBox='0 0 24 24' aria-hidden='true'>
                <path strokeLinecap='round' strokeLinejoin='round' strokeWidth='2' d='M6 18L18 6M6 6l12 12' />
              </svg>
            </button>
          </div>
        </div>

        {/* 内容区域 */}
        <div className='ptv-offline-list flex-1 overflow-y-auto p-4 space-y-3'>
          {error && <p role='alert' className='text-sm text-red-600'>{error}</p>}
          {loading ? (
            <div className='flex items-center justify-center h-full'>
              <div className='animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500'></div>
            </div>
          ) : viewMode === 'library' ? (
            // 视频库视图
            libraryVideos.length === 0 ? (
              <div className='flex flex-col items-center justify-center h-full text-gray-500 dark:text-gray-400'>
                <svg className='w-16 h-16 mb-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                  <path
                    strokeLinecap='round'
                    strokeLinejoin='round'
                    strokeWidth='2'
                    d='M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z'
                  />
                </svg>
                <p className='text-lg'>暂无已完成的视频</p>
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {libraryVideos.map(({ video, episodes }) => (
                  <m.div
                    key={`${video.source}_${video.videoId}`}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{
                      opacity: 1,
                      y: 0,
                      transition: F1_TRANSITIONS.base,
                    }}
                    exit={{
                      opacity: 0,
                      height: 0,
                      marginTop: 0,
                      paddingTop: 0,
                      paddingBottom: 0,
                      borderTopWidth: 0,
                      borderBottomWidth: 0,
                      overflow: 'hidden',
                      transition: F1_TRANSITIONS.modalExit,
                    }}
                    className='bg-gray-50 dark:bg-gray-700/50 rounded-lg p-4 border border-gray-200 dark:border-gray-600'
                  >
                  <div className='flex gap-4'>
                    {/* 封面图 */}
                    {video.metadata?.cover && (
                      <div className='flex-shrink-0'>
                        <img
                          src={video.metadata.cover}
                          alt={video.metadata.videoTitle || video.title}
                          className='w-32 h-48 object-cover rounded'
                        />
                      </div>
                    )}
                    {/* 视频信息 */}
                    <div className='flex-1 min-w-0'>
                      <h3 className='text-lg font-bold text-gray-900 dark:text-white mb-2'>
                        {video.metadata?.videoTitle || video.title}
                      </h3>
                      {video.metadata?.year && (
                        <p className='text-sm text-gray-600 dark:text-gray-400 mb-1'>年份: {video.metadata.year}</p>
                      )}
                      {video.metadata?.rating !== undefined &&
                        Number.isFinite(Number(video.metadata.rating)) &&
                        Number(video.metadata.rating) > 0 && (
                          <p className='text-sm text-gray-600 dark:text-gray-400 mb-1'>
                            评分:{' '}
                            <AnimatedNumber
                              value={Number(video.metadata.rating)}
                              format={{
                                minimumFractionDigits: 1,
                                maximumFractionDigits: 1,
                              }}
                            />
                          </p>
                        )}
                      {video.metadata?.description && (
                        <p className='text-sm text-gray-600 dark:text-gray-400 mb-3 line-clamp-2'>
                          {video.metadata.description}
                        </p>
                      )}
                      <NumberFlowGroup>
                        <div className='flex items-center gap-2 mb-3'>
                          <span className='text-sm text-gray-600 dark:text-gray-400'>
                            已下载 <AnimatedNumber value={episodes.length} /> 集
                          </span>
                          {video.metadata?.totalEpisodes && (
                            <span className='text-sm text-gray-600 dark:text-gray-400'>
                              / 共{' '}
                              <AnimatedNumber
                                value={video.metadata.totalEpisodes}
                              />{' '}
                              集
                            </span>
                          )}
                        </div>
                      </NumberFlowGroup>
                      {/* 集数列表 */}
                      <div className='flex flex-wrap gap-2 mb-3'>
                        {episodes.map((ep) => (
                          <div
                            key={ep.id}
                            className='flex items-center gap-1 px-2 py-1 bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400 text-xs rounded group'
                          >
                            <span>第{ep.episodeIndex + 1}集</span>
                            <button
                              type='button'
                              data-inline-icon=''
                              aria-label={`删除第${ep.episodeIndex + 1}集`}
                              onClick={() => {
                                setPendingDelete({
                                  title: '删除已下载剧集',
                                  message: `确定要删除第${ep.episodeIndex + 1}集吗？删除后将无法离线观看。`,
                                  confirmText: '删除剧集',
                                  taskIds: [ep.id],
                                });
                              }}
                              className="relative ml-1 inline-flex h-4 w-4 items-center justify-center rounded opacity-0 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 after:content-[''] after:absolute after:-inset-2.5"
                              title='删除此集'
                            >
                              <svg className='w-3 h-3' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                                <path
                                  strokeLinecap='round'
                                  strokeLinejoin='round'
                                  strokeWidth='2'
                                  d='M6 18L18 6M6 6l12 12'
                                />
                              </svg>
                            </button>
                          </div>
                        ))}
                      </div>
                      {/* 删除全部按钮 */}
                      <ApexButton
                        tone='primary'
                        size='sm'
                        pull={false}
                        icon={
                          <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24' aria-hidden='true'>
                            <path
                              strokeLinecap='round'
                              strokeLinejoin='round'
                              strokeWidth='2'
                              d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16'
                            />
                          </svg>
                        }
                        iconPosition='start'
                        onClick={() => {
                          setPendingDelete({
                            title: '清空已下载剧集',
                            message: `确定要删除《${video.metadata?.videoTitle || video.title}》的所有已下载集数吗？此操作不可恢复。`,
                            confirmText: '清空全部下载',
                            taskIds: episodes.map((ep) => ep.id),
                          });
                        }}
                        className='!bg-red-600 !text-white !border-red-600/30'
                      >
                        删除全部集数
                      </ApexButton>
                    </div>
                  </div>
                </m.div>
                ))}
              </AnimatePresence>
            )
          ) : tasks.length === 0 && error ? null : tasks.length === 0 ? (
            // 任务列表为空
            <div className='flex flex-col items-center justify-center h-full text-gray-500 dark:text-gray-400'>
              <svg className='w-16 h-16 mb-4' fill='none' stroke='currentColor' viewBox='0 0 24 24'>
                <path
                  strokeLinecap='round'
                  strokeLinejoin='round'
                  strokeWidth='2'
                  d='M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4'
                />
              </svg>
              <p className='text-lg'>暂无离线下载任务</p>
              <p className='mt-2 max-w-sm text-center text-sm text-gray-500/80 dark:text-gray-400/80'>
                在视频播放页或搜索结果中发起离线下载后，会显示在这里。
              </p>
            </div>
          ) : (
            // 任务列表视图
            <AnimatePresence initial={false}>
              {tasks.map((task) => (
                <m.div
                  key={task.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: F1_TRANSITIONS.base,
                  }}
                  exit={{
                    opacity: 0,
                    height: 0,
                    marginTop: 0,
                    paddingTop: 0,
                    paddingBottom: 0,
                    borderTopWidth: 0,
                    borderBottomWidth: 0,
                    overflow: 'hidden',
                    transition: F1_TRANSITIONS.modalExit,
                  }}
                  className='ptv-offline-task bg-gray-50 dark:bg-gray-700/50 rounded-lg p-4 border border-gray-200 dark:border-gray-600'
                >
                {/* 任务信息 */}
                <div className='flex items-start justify-between mb-3'>
                  <div className='flex-1 min-w-0'>
                    <h3 className='text-sm font-medium text-gray-900 dark:text-white truncate mb-1'>
                      {task.title}
                    </h3>
                    <p className='text-xs text-gray-500 dark:text-gray-400'>
                      来源: {task.source} | 视频ID: {task.videoId} | 第{task.episodeIndex + 1}集
                    </p>
                  </div>
                  <div className='flex items-center gap-2 ml-4'>
                    <span className={`text-xs font-medium ${getStatusColor(task.status)}`}>
                      {getStatusText(task.status)}
                    </span>
                  </div>
                </div>

                {/* 进度条 */}
                {task.totalSegments > 0 && (
                  <div className='mb-3'>
                    <NumberFlowGroup>
                      <div className='flex items-center justify-between text-xs text-gray-600 dark:text-gray-300 mb-1'>
                        <span>
                          <AnimatedNumber value={task.downloadedSegments} /> /{' '}
                          <AnimatedNumber value={task.totalSegments} /> 片段
                        </span>
                        <span>
                          <AnimatedNumber
                            value={task.progress}
                            format={{
                              minimumFractionDigits: 1,
                              maximumFractionDigits: 1,
                            }}
                            suffix='%'
                          />
                        </span>
                      </div>
                    </NumberFlowGroup>
                    <div className='w-full bg-gray-200 dark:bg-gray-600 rounded-full h-2 overflow-hidden'>
                      <div
                        className={`h-full rounded-full transition-[width] duration-300 ${
                          task.status === 'downloading'
                            ? "bg-gradient-to-r from-apex-media-panel to-apex-media-high"
                            : task.status === 'completed'
                            ? 'bg-green-500'
                            : task.status === 'error'
                            ? 'bg-red-500'
                            : 'bg-gray-400'
                        }`}
                        style={{ width: `${task.progress}%` }}
                      ></div>
                    </div>
                  </div>
                )}

                {/* 错误信息 */}
                {task.errorMessage && (
                  <div className='mb-3'>
                    <div className='text-xs text-red-500 dark:text-red-400'>{formatAppError(task.errorMessage, '离线下载')}</div>
                  </div>
                )}

                {/* 时间信息 */}
                <div className='ptv-offline-times flex flex-wrap items-center justify-between gap-1 text-xs text-gray-500 dark:text-gray-400 mb-3'>
                  <span>创建: {new Date(task.createdAt).toLocaleString('zh-CN')}</span>
                  <span>更新: {new Date(task.updatedAt).toLocaleString('zh-CN')}</span>
                </div>

                {/* 操作按钮 */}
                <div className='ptv-offline-actions flex flex-wrap items-center gap-2'>
                  {/* 重试按钮 - 只在错误或暂停状态显示 */}
                  {(task.status === 'error' || task.status === 'paused') && (
                    <ApexButton
                      tone='primary'
                      size='sm'
                      pull={false}
                      icon={
                        <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24' aria-hidden='true'>
                          <path
                            strokeLinecap='round'
                            strokeLinejoin='round'
                            strokeWidth='2'
                            d='M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15'
                          />
                        </svg>
                      }
                      iconPosition='start'
                      onClick={() => handleRetryTask(task.id)}
                    >
                      重试
                    </ApexButton>
                  )}
                  <ApexButton
                    tone='primary'
                    size='sm'
                    pull={false}
                    icon={
                      <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24' aria-hidden='true'>
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth='2'
                          d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16'
                        />
                      </svg>
                    }
                    iconPosition='start'
                    onClick={() => handleDeleteTask(task.id)}
                    className='!bg-red-600 !text-white !border-red-600/30'
                  >
                    删除
                  </ApexButton>
                </div>
              </m.div>
              ))}
            </AnimatePresence>
          )}
        </div>
          </m.div>
        </div>
      )}
    </AnimatePresence>
  );

  return (
    <>
      {createPortal(panelContent, document.body)}
      <ConfirmDialog
        isOpen={Boolean(pendingDelete)}
        title={pendingDelete?.title ?? ''}
        message={pendingDelete?.message ?? ''}
        confirmText={pendingDelete?.confirmText ?? '删除'}
        cancelText='取消'
        variant='danger'
        onConfirm={() => {
          const ids = pendingDelete?.taskIds ?? [];
          setPendingDelete(null);
          ids.forEach((id) => {
            void handleDeleteTask(id);
          });
        }}
        onCancel={() => setPendingDelete(null)}
      />
    </>
  );
}
