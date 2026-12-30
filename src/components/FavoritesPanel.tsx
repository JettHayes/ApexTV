/* eslint-disable @typescript-eslint/no-explicit-any */

'use client';

import { AlertTriangle, Star, X } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';

import {
  clearAllFavorites,
  getAllFavorites,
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

interface FavoriteItem {
  id: string;
  source: string;
  title: string;
  year: string;
  poster: string;
  episodes?: number;
  source_name?: string;
  currentEpisode?: number;
  search_title?: string;
  origin?: 'vod' | 'live';
  is_invalid?: boolean;
}

interface FavoritesPanelProps {
  isOpen: boolean;
  onClose: () => void;
}

export const FavoritesPanel: React.FC<FavoritesPanelProps> = ({
  isOpen,
  onClose,
}) => {
  const [favoriteItems, setFavoriteItems] = useState<FavoriteItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [showConfirmDialog, setShowConfirmDialog] = useState(false);
  const isClient = useSyncExternalStore(
    emptySubscribe,
    getClientSnapshot,
    getServerSnapshot
  );

  // 加载收藏数据
  const loadFavorites = async () => {
    setLoading(true);
    try {
      const allFavorites = await getAllFavorites();
      const allPlayRecords = await getAllPlayRecords();

      // 根据保存时间排序（从近到远）
      const sorted = Object.entries(allFavorites)
        .sort(([, a], [, b]) => b.save_time - a.save_time)
        .map(([key, fav]) => {
          const plusIndex = key.indexOf('+');
          const source = key.slice(0, plusIndex);
          const id = key.slice(plusIndex + 1);

          // 查找对应的播放记录，获取当前集数
          const playRecord = allPlayRecords[key];
          const currentEpisode = playRecord?.index;

          return {
            id,
            source,
            title: fav.title,
            year: fav.year,
            poster: fav.cover,
            episodes: fav.total_episodes,
            source_name: fav.source_name,
            currentEpisode,
            search_title: fav?.search_title,
            origin: fav?.origin,
            is_invalid: fav?.is_invalid,
          } as FavoriteItem;
        });
      setFavoriteItems(sorted);
    } catch (error) {
      console.error('加载收藏失败:', error);
    } finally {
      setLoading(false);
    }
  };

  // 清空所有收藏
  const handleClearAll = async () => {
    try {
      await clearAllFavorites();
      setFavoriteItems([]);
      setShowConfirmDialog(false);
    } catch (error) {
      console.error('清空收藏失败:', error);
    }
  };

  // 打开面板时加载收藏
  useEffect(() => {
    if (isOpen) {
      loadFavorites();
    }
  }, [isOpen]);

  // Escape 关闭确认弹窗或收藏面板
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (showConfirmDialog) {
          setShowConfirmDialog(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, showConfirmDialog, onClose]);

  // 监听收藏变化,实时移除已取消收藏的项目
  useEffect(() => {
    const unsubscribe = subscribeToDataUpdates('favoritesUpdated', async (newFavorites: Record<string, any>) => {
      if (isOpen) {
        // 获取最新的收藏列表的键
        const currentKeys = Object.keys(newFavorites);

        // 过滤掉已经不在收藏中的项目
        setFavoriteItems((prevItems) =>
          prevItems.filter((item) => {
            const key = `${item.source}+${item.id}`;
            return currentKeys.includes(key);
          })
        );
      }
    });

    return () => {
      unsubscribe();
    };
  }, [isOpen]);

  return (
    <>
      <AnimatePresence>
        {isOpen && (
          <div
            key='favorites-panel-overlay'
            className='fixed inset-0 z-[1000] flex items-center justify-center p-4'
          >
            {/* 背景遮罩 */}
            <m.div
              key='favorites-panel-scrim'
              className='absolute inset-0 ptv-modal-scrim'
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
              exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
              onClick={onClose}
              aria-hidden='true'
            />

            {/* 收藏面板 */}
            <m.div
              key='favorites-panel-dialog'
              role='dialog'
              aria-modal='true'
              aria-label='我的收藏'
              className='ptv-dialog relative z-10 w-full max-w-4xl max-h-[calc(100dvh-2rem)] rounded-xl flex flex-col overflow-hidden'
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
              exit={{ opacity: 0, y: 8, transition: F1_TRANSITIONS.modalExit }}
            >
        {/* 标题栏 */}
        <div className='flex items-center justify-between px-6 py-4 border-b border-gray-200 dark:border-gray-700'>
          <div className='flex items-center gap-2'>
            <Star className='w-5 h-5 text-yellow-500' />
            <h3 className='text-lg font-bold text-gray-800 dark:text-gray-200'>
              我的收藏
            </h3>
            {favoriteItems.length > 0 && (
              <span className='px-2 py-0.5 text-xs font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300 rounded-full'>
                <AnimatedNumber value={favoriteItems.length} /> 项
              </span>
            )}
          </div>
          <div className='flex items-center gap-2'>
            {favoriteItems.length > 0 && (
              <ApexButton
                tone='surface'
                size='sm'
                pull={false}
                onClick={() => setShowConfirmDialog(true)}
                className='!text-red-600 dark:!text-red-400'
              >
                清空全部
              </ApexButton>
            )}
            <button
              type='button'
              onClick={onClose}
              className='flex h-11 w-11 min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors'
              aria-label='关闭'
            >
              <X className='w-5 h-5' aria-hidden='true' />
            </button>
          </div>
        </div>

        {/* 收藏列表 */}
        <div className='min-h-0 flex-1 overflow-y-auto p-6'>
          {loading ? (
            <div className='flex items-center justify-center py-12'>
              <div className='w-8 h-8 border-4 border-yellow-500 border-t-transparent rounded-full animate-spin'></div>
            </div>
          ) : favoriteItems.length === 0 ? (
            <div className='flex flex-col items-center justify-center py-12 text-gray-500 dark:text-gray-400'>
              <Star className='w-12 h-12 mb-3 opacity-30' />
              <p className='text-sm font-medium text-gray-700 dark:text-gray-300'>暂无收藏内容</p>
              <p className='mt-1.5 max-w-xs text-center text-xs text-gray-500 dark:text-gray-400'>
                浏览影视详情或点击海报收藏后，这里会自动同步。
              </p>
            </div>
          ) : (
            <div className='grid grid-cols-3 gap-x-2 gap-y-14 sm:gap-y-20 px-0 sm:px-2 sm:grid-cols-[repeat(auto-fill,_minmax(11rem,_1fr))] sm:gap-x-8'>
              {favoriteItems.map((item) => (
                <div key={item.id + item.source} className='w-full'>
                  <VideoCard
                    query={item.search_title}
                    {...item}
                    from='favorite'
                    type={item.episodes && item.episodes > 1 ? 'tv' : ''}
                  />
                  {item.is_invalid && (
                    <p className='mt-1 text-center text-[11px] text-red-500'>源站标题已变更</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
            </m.div>
          </div>
        )}
      </AnimatePresence>

      {/* 确认对话框 */}
      {isClient &&
        createPortal(
          <AnimatePresence>
            {showConfirmDialog && (
              <div
                key='favorites-confirm-overlay'
                className='fixed inset-0 z-[9999] flex items-center justify-center p-4'
              >
                <m.div
                  key='favorites-confirm-scrim'
                  className='absolute inset-0 ptv-modal-scrim'
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: F1_TRANSITIONS.scrimEnter }}
                  exit={{ opacity: 0, transition: F1_TRANSITIONS.scrimExit }}
                  onClick={() => setShowConfirmDialog(false)}
                  aria-hidden='true'
                />
                <m.div
                  key='favorites-confirm-dialog'
                  role='alertdialog'
                  aria-modal='true'
                  aria-label='清空收藏'
                  className='ptv-modal-surface relative z-10 rounded-lg max-w-md w-full border'
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0, transition: F1_TRANSITIONS.modalEnter }}
                  exit={{ opacity: 0, y: 8, transition: F1_TRANSITIONS.modalExit }}
                >
                  <div className='p-6'>
                    {/* 图标和标题 */}
                    <div className='flex items-start gap-4 mb-4'>
                      <div className='flex-shrink-0'>
                        <AlertTriangle className='w-8 h-8 text-red-500' />
                      </div>
                      <div className='flex-1'>
                        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2'>
                          清空收藏
                        </h3>
                        <p className='text-sm text-gray-600 dark:text-gray-400'>
                          确定要清空所有收藏吗？此操作不可恢复。
                        </p>
                      </div>
                    </div>

                    {/* 按钮组 */}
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
    </>
  );
};
