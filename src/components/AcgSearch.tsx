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
import { createPortal } from 'react-dom';

import CapsuleSwitch from '@/components/CapsuleSwitch';
import OpenListSourceSelect from '@/components/OpenListSourceSelect';
import Toast, { ToastProps } from '@/components/Toast';
import { ApexButton } from '@/components/ui/ApexButton';

interface AcgSearchItem {
  title: string;
  link: string;
  guid: string;
  pubDate: string;
  torrentUrl: string;
  description: string;
  images: string[];
}

type MagnetHealthLevel = 'good' | 'ok' | 'risk' | 'unknown';

interface MagnetHealthView {
  health: MagnetHealthLevel;
  seeders: number;
  leechers: number;
  peers: number;
  message: string;
  infoHash?: string;
  source?: 'scrape' | 'cache';
  durationMs?: number;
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
type DownloadTool = 'aria2' | 'Transmission' | 'qBittorrent';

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

const downloadToolOptions: Array<{ value: DownloadTool; label: string }> = [
  { value: 'aria2', label: 'aria2' },
  { value: 'qBittorrent', label: 'qBittorrent' },
  { value: 'Transmission', label: 'Transmission' },
];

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
  const [customName, setCustomName] = useState('');
  const [downloadTool, setDownloadTool] = useState<DownloadTool>('aria2');
  const [downloadSource, setDownloadSource] = useState('');
  const [downloadPath, setDownloadPath] = useState('');
  const [toast, setToast] = useState<ToastProps | null>(null);
  const [healthMap, setHealthMap] = useState<Record<string, MagnetHealthView>>(
    {}
  );
  const [healthCheckingIds, setHealthCheckingIds] = useState<
    Record<string, true>
  >({});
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
        setHealthMap({});
        setHealthCheckingIds({});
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

  const healthBadgeClass = (level: MagnetHealthLevel) => {
    switch (level) {
      case 'good':
        return "bg-apex-selected text-apex-accent-on-soft dark:bg-apex-selected/40 dark:text-apex-accent-on-soft";
      case 'ok':
        return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200';
      case 'risk':
        return 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300';
      default:
        return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300';
    }
  };

  const healthLabel = (level: MagnetHealthLevel) => {
    switch (level) {
      case 'good':
        return '健康';
      case 'ok':
        return '一般';
      case 'risk':
        return '风险';
      default:
        return '未知';
    }
  };

  // 单条测活（全站并发由服务端限制；前端可同时点多条）
  const handleCheckHealth = async (item: AcgSearchItem, index: number) => {
    const itemId = getAcgItemId(item, index);
    if (!item.torrentUrl || healthCheckingIds[itemId]) return;

    setHealthCheckingIds((prev) => ({ ...prev, [itemId]: true }));
    try {
      const response = await fetch('/api/acg/health', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: item.torrentUrl,
          // 已有结果时点「重新测活」跳过缓存
          skipCache: Boolean(healthMap[itemId]),
        }),
      });
      const data = await readJsonResponse<any>(response, '测活');

      setHealthMap((prev) => ({
        ...prev,
        [itemId]: {
          health: data.health as MagnetHealthLevel,
          seeders: data.seeders ?? 0,
          leechers: data.leechers ?? 0,
          peers: data.peers ?? 0,
          message: data.message || '',
          infoHash: data.infoHash,
          source: data.source,
          durationMs: data.durationMs,
        },
      }));
    } catch (err: any) {
      reportAppError(err, '测活');
      setToast({
        message: formatAppError(err, '测活'),
        type: 'error',
        onClose: () => setToast(null),
      });
    } finally {
      setHealthCheckingIds((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
    }
  };

  // 打开命名弹窗
  const handleOpenDownloadDialog = (item: AcgSearchItem, index: number) => {
    setSelectedItem({ ...item, guid: getAcgItemId(item, index) });
    setCustomName(keyword.trim());
    setShowNameDialog(true);
  };

  useEffect(() => {
    if (!showNameDialog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setShowNameDialog(false);
        setSelectedItem(null);
        setCustomName('');
        setDownloadTool('aria2');
        setDownloadSource('');
        setDownloadPath('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showNameDialog]);

  // 确认下载
  const handleConfirmDownload = async () => {
    if (!selectedItem || !customName.trim()) {
      return;
    }

    setDownloadingId(selectedItem.guid);
    setShowNameDialog(false);

    try {
      const response = await fetch('/api/acg/download', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: selectedItem.torrentUrl,
          name: customName.trim(),
          tool: downloadTool,
          source: downloadSource || undefined,
          path: downloadPath.trim() || undefined,
        }),
      });

      const data = await readJsonResponse<any>(response, '添加下载任务');

      setToast({
        message: data.path
          ? `${data.message || '已添加到离线下载队列'}：${data.path}`
          : data.message || '已添加到离线下载队列',
        type: 'success',
        onClose: () => setToast(null),
      });
    } catch (err: any) {
      reportAppError(err, '添加下载任务');
      setToast({
        message: formatAppError(err, '添加下载任务'),
        type: 'error',
        onClose: () => setToast(null),
      });
    } finally {
      setDownloadingId(null);
      setSelectedItem(null);
      setCustomName('');
      setDownloadTool('aria2');
      setDownloadSource('');
      setDownloadPath('');
    }
  };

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
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 font-medium ${healthBadgeClass(
                      health.health
                    )}`}
                  >
                    {healthLabel(health.health)}
                  </span>
                  <span className='text-gray-600 dark:text-gray-300'>
                    Seeder {health.seeders}
                    {' · '}
                    Leecher {health.leechers}
                    {' · '}
                    Peer {health.peers}
                  </span>
                  {typeof health.durationMs === 'number' && (
                    <span className='text-gray-400 dark:text-gray-500'>
                      {health.source === 'cache'
                        ? '缓存'
                        : `${health.durationMs}ms`}
                    </span>
                  )}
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

        {/* 命名弹窗 */}
        {showNameDialog && typeof document !== 'undefined' && createPortal(
          <div className='ptv-scrim-in fixed inset-0 z-[1000] flex items-center justify-center p-4 ptv-modal-scrim'>
            <div role='dialog' aria-modal='true' aria-label='磁链资源操作' className='ptv-dialog f1-task-dialog ptv-modal-in rounded-lg p-6 max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto'>
              <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4'>
                设置资源名称
              </h3>
              <input
                type='text'
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder='请输入资源名称'
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
                autoFocus
              />
              <label className='mt-4 block text-sm font-medium text-gray-700 dark:text-gray-300'>
                下载方式
              </label>
              <select
                value={downloadTool}
                onChange={(e) => setDownloadTool(e.target.value as DownloadTool)}
                className="mt-1 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
              >
                {downloadToolOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <OpenListSourceSelect
                value={downloadSource}
                onChange={setDownloadSource}
              />
              <label htmlFor='acg-download-path' className='mt-4 block text-sm font-medium text-gray-700 dark:text-gray-300'>
                覆盖路径
              </label>
              <input
                id='acg-download-path'
                type='text'
                value={downloadPath}
                onChange={(e) => setDownloadPath(e.target.value)}
                placeholder='留空使用离线下载目录'
                className="mt-1 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                可选；最终保存到「该目录/资源名称」
              </p>
              <div className='mt-4 flex gap-2 justify-end'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => {
                    setShowNameDialog(false);
                    setSelectedItem(null);
                    setCustomName('');
                    setDownloadTool('aria2');
                    setDownloadSource('');
                    setDownloadPath('');
                  }}
                >
                  取消
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  onClick={handleConfirmDownload}
                  disabled={!customName.trim()}
                >
                  开始下载
                </ApexButton>
              </div>
            </div>
          </div>,
          document.body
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

      {/* Toast 提示 */}
      {toast && <Toast {...toast} />}
    </div>
  );
}
