/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';

import {
  Activity,
  AlertCircle,
  Copy,
  Download,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import CapsuleSwitch from '@/components/CapsuleSwitch';
import { MagnetHealthBadge } from '@/components/MagnetHealthBadge';
import { OfflineDownloadDialog } from '@/components/OfflineDownloadDialog';
import Toast, { ToastProps } from '@/components/Toast';
import { ApexButton } from '@/components/ui/ApexButton';
import { useMagnetHealth } from '@/hooks/useMagnetHealth';

interface AcgSearchItem {
  title: string;
  link: string;
  guid: string;
  pubDate: string;
  torrentUrl: string;
  description: string;
  images: string[];
}

interface AcgSearchResult {
  keyword: string;
  page: number;
  total: number;
  items: AcgSearchItem[];
}

interface AcgSearchProps {
  keyword: string;
  triggerSearch?: boolean;
  onError?: (error: string) => void;
  controlsOnly?: boolean;
  showSourceSwitch?: boolean;
}

type AcgSearchSource = 'acgrip' | 'mikan' | 'dmhy' | 'nyaa';

/** 把可能的 xml 对象/空值收成稳定字符串，避免 key 变成 [object Object] */
function asItemText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if (typeof obj._ === 'string') return obj._.trim();
    if (typeof obj.url === 'string') return obj.url.trim();
    if (typeof (obj as any).$?.url === 'string') return String((obj as any).$.url).trim();
  }
  return '';
}

/** 单条列表行身份：业务字段 + index，避免 guid 冲突导致整表联动 */
function getAcgItemId(item: AcgSearchItem, index?: number): string {
  const torrentUrl = asItemText(item.torrentUrl);
  const link = asItemText(item.link);
  const guid = asItemText(item.guid);
  const title = asItemText(item.title);
  const pubDate = asItemText(item.pubDate);
  const base =
    torrentUrl ||
    link ||
    guid ||
    (title || pubDate ? `${title}|${pubDate}` : 'acg-item');
  if (typeof index === 'number') return `${base}#${index}`;
  return base;
}

const ACG_SOURCE_STORAGE_KEY = 'acgSearchSource';
const acgSourceOptions: Array<{ label: string; value: AcgSearchSource }> = [
  { label: 'ACG.RIP', value: 'acgrip' },
  { label: '蜜柑', value: 'mikan' },
  { label: '动漫花园', value: 'dmhy' },
  { label: 'Nyaa', value: 'nyaa' },
];

function getStoredAcgSource(): AcgSearchSource {
  if (typeof window === 'undefined') return 'acgrip';
  const saved = window.localStorage.getItem(ACG_SOURCE_STORAGE_KEY);
  return acgSourceOptions.some((option) => option.value === saved)
    ? saved as AcgSearchSource
    : 'acgrip';
}

export default function AcgSearch({
  keyword,
  triggerSearch,
  onError,
  controlsOnly = false,
  showSourceSwitch = true,
}: AcgSearchProps) {
  const [source, setSource] = useState<AcgSearchSource>(() =>
    getStoredAcgSource()
  );
  const [loading, setLoading] = useState(false);
  const [allItems, setAllItems] = useState<AcgSearchItem[]>([]); // 所有加载的项目
  const [error, setError] = useState<string | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [copyingId, setCopyingId] = useState<string | null>(null);
  const [showNameDialog, setShowNameDialog] = useState(false);
  const [selectedItem, setSelectedItem] = useState<AcgSearchItem | null>(null);
  const [toast, setToast] = useState<ToastProps | null>(null);
  const {
    healthMap,
    checkingIds: healthCheckingIds,
    checkHealth,
    resetHealth,
  } = useMagnetHealth((message) =>
    setToast({
      message,
      type: 'error',
      onClose: () => setToast(null),
    })
  );
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const isLoadingMoreRef = useRef(false);
  const didInitSourceRef = useRef(false);

  useEffect(() => {
    const handleSourceChange = (event: Event) => {
      const nextSource = (event as CustomEvent<AcgSearchSource>).detail;
      if (acgSourceOptions.some((option) => option.value === nextSource)) {
        setSource(nextSource);
      }
    };

    window.addEventListener('acg-search-source-change', handleSourceChange);
    return () => {
      window.removeEventListener('acg-search-source-change', handleSourceChange);
    };
  }, []);

  const handleSourceChange = (value: AcgSearchSource) => {
    setSource(value);
    window.localStorage.setItem(ACG_SOURCE_STORAGE_KEY, value);
    window.dispatchEvent(
      new CustomEvent('acg-search-source-change', { detail: value })
    );
  };

  // 执行搜索
  const performSearch = async (page: number, isLoadMore = false) => {
    if (isLoadingMoreRef.current) return;
    if (source === 'mikan' && page > 1) return;
    if (source === 'dmhy' && page > 1) return;
    if (source === 'nyaa' && page > 1) return;

    isLoadingMoreRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const apiUrl =
        source === 'mikan'
          ? '/api/acg/mikan'
          : source === 'dmhy'
            ? '/api/acg/dmhy'
            : source === 'nyaa'
              ? '/api/acg/nyaa'
              : '/api/acg/acgrip';
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          keyword: keyword.trim(),
          page,
        }),
      });

      const data = await readJsonResponse<AcgSearchResult>(response, '搜索资源');
      // 规范化字段，避免 guid 为对象时整表共用同一个 key
      const normalizedItems: AcgSearchItem[] = (data.items || []).map(
        (item, index) => {
          const title = asItemText(item.title);
          const link = asItemText(item.link);
          const torrentUrl = asItemText(item.torrentUrl);
          const pubDate = asItemText(item.pubDate);
          const description = asItemText(item.description);
          const guid = getAcgItemId(
            {
              ...item,
              title,
              link,
              torrentUrl,
              pubDate,
              guid: asItemText(item.guid),
              description,
              images: Array.isArray(item.images) ? item.images : [],
            },
            index
          );
          return {
            title,
            link,
            guid,
            pubDate,
            torrentUrl,
            description,
            images: Array.isArray(item.images) ? item.images : [],
          };
        }
      );

      if (isLoadMore) {
        // 追加新数据（续页 index 用当前长度偏移，保证 key 不撞）
        setAllItems((prev) => {
          const offset = prev.length;
          const appended = (data.items || []).map((item, index) => {
            const title = asItemText(item.title);
            const link = asItemText(item.link);
            const torrentUrl = asItemText(item.torrentUrl);
            const pubDate = asItemText(item.pubDate);
            const description = asItemText(item.description);
            const baseItem: AcgSearchItem = {
              title,
              link,
              torrentUrl,
              pubDate,
              description,
              guid: asItemText(item.guid),
              images: Array.isArray(item.images) ? item.images : [],
            };
            return {
              ...baseItem,
              guid: getAcgItemId(baseItem, offset + index),
            };
          });
          return [...prev, ...appended];
        });
        // 如果当前页没有结果，说明没有更多了
        setHasMore(
          source !== 'mikan' &&
            source !== 'dmhy' &&
            source !== 'nyaa' &&
            normalizedItems.length > 0
        );
      } else {
        // 新搜索，重置数据
        setAllItems(normalizedItems);
        resetHealth();
        // 如果第一页有结果，假设可能还有更多
        setHasMore(
          source !== 'mikan' &&
            source !== 'dmhy' &&
            source !== 'nyaa' &&
            normalizedItems.length > 0
        );
      }

      setCurrentPage(page);
    } catch (err: any) {
      reportAppError(err, '搜索资源');
      const errorMsg = formatAppError(err, '搜索资源');
      setError(errorMsg);
      onError?.(errorMsg);
    } finally {
      setLoading(false);
      isLoadingMoreRef.current = false;
    }
  };

  useEffect(() => {
    // triggerSearch 变化时触发搜索（无论是 true 还是 false）
    if (controlsOnly || triggerSearch === undefined) {
      return;
    }

    const currentKeyword = keyword.trim();
    if (!currentKeyword) {
      return;
    }

    // 重置状态并开始新搜索
    setAllItems([]);
    setCurrentPage(1);
    setHasMore(true);
    performSearch(1, false);
  }, [triggerSearch, controlsOnly]);

  // 切换搜索源时，自动重新搜索（避免组件初次挂载时重复触发）
  useEffect(() => {
    if (controlsOnly) return;

    if (!didInitSourceRef.current) {
      didInitSourceRef.current = true;
      return;
    }

    const currentKeyword = keyword.trim();
    if (!currentKeyword) return;

    setAllItems([]);
    setCurrentPage(1);
    setHasMore(true);
    performSearch(1, false);
  }, [source, controlsOnly]);

  // 加载更多数据
  const loadMore = useCallback(() => {
    if (source === 'mikan') return;
    if (source === 'dmhy') return;
    if (source === 'nyaa') return;
    if (!loading && hasMore && !isLoadingMoreRef.current) {
      performSearch(currentPage + 1, true);
    }
  }, [loading, hasMore, currentPage, source]);

  // 使用 Intersection Observer 监听滚动到底部
  useEffect(() => {
    const element = loadMoreRef.current;
    if (!element) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const target = entries[0];
        if (target.isIntersecting) {
          loadMore();
        }
      },
      {
        root: null,
        rootMargin: '100px',
        threshold: 0.1,
      }
    );

    observer.observe(element);

    return () => {
      observer.unobserve(element);
    };
  }, [loadMore]);

  // 单条测活（全站并发由服务端限制；前端可同时点多条）
  const handleCheckHealth = (item: AcgSearchItem, index: number) => {
    const itemId = getAcgItemId(item, index);
    if (!item.torrentUrl) return;
    void checkHealth(itemId, item.torrentUrl);
  };

  // 打开命名弹窗
  const handleOpenDownloadDialog = (item: AcgSearchItem, index: number) => {
    setSelectedItem({ ...item, guid: getAcgItemId(item, index) });
    setShowNameDialog(true);
  };

  const handleCloseDownloadDialog = useCallback(() => {
    setShowNameDialog(false);
    setSelectedItem(null);
  }, []);

  // 复制磁链：原样复制 RSS 里的链接（磁链复制磁链，.torrent 复制 .torrent），纯前端不走服务器
  const handleCopyMagnet = async (item: AcgSearchItem, index: number) => {
    const itemId = getAcgItemId(item, index);
    const link = item.torrentUrl || item.link;
    if (!link || copyingId === itemId) return;

    setCopyingId(itemId);
    try {
      await navigator.clipboard.writeText(link);
      setToast({
        message: '链接已复制',
        type: 'success',
        onClose: () => setToast(null),
      });
    } catch (err: any) {
      reportAppError(err, '复制');
      setToast({
        message: formatAppError(err, '复制'),
        type: 'error',
        onClose: () => setToast(null),
      });
    } finally {
      setCopyingId(null);
    }
  };

  const renderBody = () => {
    if (loading && allItems.length === 0) {
      return (
        <div className='flex items-center justify-center py-12'>
          <div className='text-center'>
            <Loader2 className='mx-auto h-8 w-8 animate-spin text-green-600 dark:text-green-400' />
            <p className='mt-4 text-sm text-gray-600 dark:text-gray-400'>
              正在搜索动漫资源...
            </p>
          </div>
        </div>
      );
    }

    if (error) {
      return (
        <div className='flex items-center justify-center py-12'>
          <div className='text-center'>
            <AlertCircle className='mx-auto h-12 w-12 text-red-500 dark:text-red-400' />
            <p className='mt-4 text-sm text-red-600 dark:text-red-400'>
              {error}
            </p>
          </div>
        </div>
      );
    }

    if (allItems.length === 0) {
      return (
        <div className='flex items-center justify-center py-12'>
          <div className='text-center'>
            <AlertCircle className='mx-auto h-12 w-12 text-gray-400 dark:text-gray-600' />
            <p className='mt-4 text-sm text-gray-600 dark:text-gray-400'>
              未找到相关资源
            </p>
          </div>
        </div>
      );
    }

    return (
      <>
        {/* 结果列表 */}
        <div className='space-y-3'>
          {allItems.map((item, index) => {
            const itemId = getAcgItemId(item, index);
            const health = healthMap[itemId];
            const isHealthChecking = Boolean(healthCheckingIds[itemId]);
            return (
            <div
              key={itemId}
              className='p-4 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 hover:border-green-400 dark:hover:border-green-600 transition-colors'
            >
              {/* 标题 */}
              <div className='mb-2 font-medium text-gray-900 dark:text-gray-100'>
                {item.title}
              </div>

              {/* 发布时间 */}
              <div className='mb-2 text-xs text-gray-500 dark:text-gray-400'>
                {item.pubDate
                  ? new Date(item.pubDate).toLocaleString('zh-CN')
                  : ''}
              </div>

              {/* 图片预览 */}
              {item.images && item.images.length > 0 && (
                <div className='mb-3 flex gap-2 overflow-x-auto'>
                  {item.images.slice(0, 3).map((img, imgIndex) => (
                    <img
                      key={imgIndex}
                      src={img}
                      alt=''
                      className='h-20 w-auto rounded object-cover'
                      loading='lazy'
                    />
                  ))}
                </div>
              )}

              {/* 测活结果 */}
              {health && (
                <div className='mb-3 flex flex-wrap items-center gap-2 text-xs'>
                  <MagnetHealthBadge health={health} />
                </div>
              )}

              {/* 操作按钮 */}
              <div className='flex flex-wrap items-center gap-2'>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='sm'
                  pull={false}
                  onClick={() => handleOpenDownloadDialog(item, index)}
                  disabled={downloadingId === itemId}
                  title='存到私人影库'
                  icon={
                    downloadingId === itemId ? (
                      <Loader2 aria-hidden='true' className='animate-spin' />
                    ) : (
                      <Download aria-hidden='true' />
                    )
                  }
                  iconPosition='start'
                >
                  {downloadingId === itemId ? '下载中...' : '存到私人影库'}
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={() => handleCheckHealth(item, index)}
                  disabled={!item.torrentUrl || isHealthChecking}
                  title='Tracker 测活（全站并发上限可由 MAGNET_HEALTH_MAX_CONCURRENT 配置）'
                  icon={
                    isHealthChecking ? (
                      <Loader2 aria-hidden='true' className='animate-spin' />
                    ) : (
                      <Activity aria-hidden='true' />
                    )
                  }
                  iconPosition='start'
                >
                  {isHealthChecking ? '测活中...' : health ? '重新测活' : '测活'}
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={() => handleCopyMagnet(item, index)}
                  disabled={(!item.torrentUrl && !item.link) || copyingId === itemId}
                  title='复制磁链'
                  icon={
                    copyingId === itemId ? (
                      <Loader2 aria-hidden='true' className='animate-spin' />
                    ) : (
                      <Copy aria-hidden='true' />
                    )
                  }
                  iconPosition='start'
                >
                  复制磁链
                </ApexButton>
                <ApexButton
                  asChild
                  tone='surface'
                  size='sm'
                  pull={false}
                  icon={<ExternalLink aria-hidden='true' />}
                  iconPosition='start'
                >
                  <a
                    href={item.link || item.torrentUrl || '#'}
                    target='_blank'
                    rel='noopener noreferrer'
                    title='查看详情'
                  >
                    详情
                  </a>
                </ApexButton>
              </div>
            </div>
            );
          })}
        </div>

        {/* 加载更多指示器 */}
        {source !== 'mikan' &&
          source !== 'dmhy' &&
          source !== 'nyaa' &&
          hasMore && (
          <div ref={loadMoreRef} className='flex items-center justify-center py-8'>
            <div className='text-center'>
              <Loader2 className='mx-auto h-6 w-6 animate-spin text-green-600 dark:text-green-400' />
              <p className='mt-2 text-sm text-gray-600 dark:text-gray-400'>
                加载更多...
              </p>
            </div>
          </div>
        )}
      </>
    );
  };

  const sourceSwitch = (
    <div className='flex justify-center'>
      <CapsuleSwitch
        options={acgSourceOptions}
        active={source}
        onChange={(value) => handleSourceChange(value as AcgSearchSource)}
      />
    </div>
  );

  if (controlsOnly) {
    return sourceSwitch;
  }

  return (
    <div className='space-y-6'>
      {/* 搜索源切换 */}
      {showSourceSwitch && sourceSwitch}
      <div
        key={
          loading && allItems.length === 0
            ? 'loading'
            : error
            ? 'error'
            : allItems.length === 0
            ? 'empty'
            : 'result'
        }
        className='ptv-fade-in space-y-6'
      >
        {renderBody()}
      </div>

      {/* 命名弹窗 */}
      <OfflineDownloadDialog
        isOpen={showNameDialog}
        url={selectedItem?.torrentUrl || ''}
        initialName={keyword.trim()}
        inputId='acg-download-path'
        ariaLabel='磁链资源操作'
        onClose={handleCloseDownloadDialog}
        onStart={() => {
          if (selectedItem) {
            setDownloadingId(selectedItem.guid);
          }
        }}
        onFinish={() => setDownloadingId(null)}
        onResult={({ message, type }) =>
          setToast({
            message,
            type,
            onClose: () => setToast(null),
          })
        }
      />

      {/* Toast 提示 */}
      {toast && <Toast {...toast} />}
    </div>
  );
}
