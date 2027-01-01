'use client';

/* eslint-disable @typescript-eslint/no-explicit-any, no-console, @typescript-eslint/no-non-null-assertion,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  restrictToParentElement,
  restrictToVerticalAxis,
} from '@dnd-kit/modifiers';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  ChevronDown,
  GripVertical,
  Loader2,
} from 'lucide-react';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  adminConfigSaveError,
  getAdminConfigVersion,
  mergePendingOrder,
} from '@/lib/admin-config-client';
import { AdminConfig } from '@/lib/admin.types';

import {
  formatAppError,
  readJsonResponse,
  reportAppError,
} from '@/lib/app-error';

import {
  isWebLivePlatformEnabled,
  normalizeWebLiveRoomId,
  WEB_LIVE_PLATFORMS,
  webLivePlatformName,
} from '@/lib/web-live';

import { OrderToolbar } from './OrderToolbar';
import { ApexButton } from '@/components/ui/ApexButton';

import { AdminSwitch } from './AdminControls';
import {
  adminBtnTone,
  AlertModal,
  useAlertModal,
  showError,
  showSuccess,
  confirmAdminDelete,
  useLoadingState,
  LiveDataSource,
} from './AdminShared';

// 可拖拽行封装 (dnd-kit)：必须定义在 LiveSourceConfig 外部，否则每次父组件渲染都会重挂载整行，
// 丢失 dnd-kit 落位动画和焦点
const LiveSourceDraggableRow = ({
  sorting,
  liveSource,
  isLoading,
  onSetProxyMode,
  onToggleEnable,
  onEdit,
  onDelete,
}: {
  sorting: boolean;
  liveSource: LiveDataSource;
  isLoading: (key: string) => boolean;
  onSetProxyMode: (key: string, mode: 'full' | 'm3u8-only' | 'direct') => void;
  onToggleEnable: (key: string) => void;
  onEdit: (liveSource: LiveDataSource) => void;
  onDelete: (key: string) => void;
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: liveSource.key, disabled: !sorting });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  } as React.CSSProperties;

  return (
    <tr
      ref={setNodeRef}
      style={style}
      className={`hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors select-none ${
        isDragging ? 'relative z-10 shadow-lg opacity-90' : ''
      }`}
    >
      <td className='px-2 py-2 text-apex-muted'>
        {sorting && (
          <button
            type='button'
            className='apex-live-drag-handle touch-none rounded p-2'
            {...attributes}
            {...listeners}
            aria-label={'调整顺序 ' + liveSource.name}
          >
            <GripVertical size={16} aria-hidden='true' />
          </button>
        )}
      </td>
      <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100'>
        {liveSource.name}
        <small className='block text-apex-muted'>
          {liveSource.from === 'config' ? '订阅管理' : '手动维护'}
        </small>
      </td>
      <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100'>
        {liveSource.key}
      </td>
      <td className='px-6 py-4 text-sm text-gray-900 dark:text-gray-100'>
        <div className='apex-admin-url-cell' title={liveSource.url}>
          {liveSource.url}
        </div>
      </td>
      <td className='px-6 py-4 text-sm text-gray-900 dark:text-gray-100'>
        <div className='apex-admin-url-cell' title={liveSource.epg || '-'}>
          {liveSource.epg || '-'}
        </div>
      </td>
      <td className='px-6 py-4 text-sm text-gray-900 dark:text-gray-100'>
        <div className='apex-admin-url-cell' title={liveSource.ua || '-'}>
          {liveSource.ua || '-'}
        </div>
      </td>
      <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100 text-center'>
        {liveSource.channelNumber && liveSource.channelNumber > 0
          ? liveSource.channelNumber
          : '-'}
      </td>
      <td className='px-6 py-4 whitespace-nowrap'>
        <span
          className={`px-2 py-1 text-xs rounded-full ${
            !liveSource.disabled
              ? 'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300'
              : 'bg-red-100 dark:bg-red-900/20 text-red-800 dark:text-red-300'
          }`}
        >
          {!liveSource.disabled ? '启用中' : '已禁用'}
        </span>
      </td>
      <td className='px-6 py-4 whitespace-nowrap'>
        <span className='apex-admin-proxy-select'>
          <select
            aria-label={`${liveSource.name}的代理模式`}
            value={liveSource.proxyMode || 'full'}
            onChange={(e) => {
              onSetProxyMode(
                liveSource.key,
                e.target.value as 'full' | 'm3u8-only' | 'direct'
              );
            }}
            disabled={isLoading(`setLiveProxyMode_${liveSource.key}`)}
          >
            <option value='full'>全量代理</option>
            <option value='m3u8-only'>仅代理m3u8</option>
            <option value='direct'>直连</option>
          </select>
          <ChevronDown aria-hidden='true' />
        </span>
      </td>
      <td className='px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2'>
        <ApexButton
          type='button'
          tone='surface'
          size='sm'
          pull={false}
          onClick={() => onToggleEnable(liveSource.key)}
          disabled={isLoading(`toggleLiveSource_${liveSource.key}`)}
          className={`${adminBtnTone.compact} ${
            !liveSource.disabled ? adminBtnTone.warning : adminBtnTone.success
          }`}
        >
          {!liveSource.disabled ? '禁用' : '启用'}
        </ApexButton>
        {liveSource.from !== 'config' && (
          <>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() => onEdit(liveSource)}
              disabled={isLoading(`editLiveSource_${liveSource.key}`)}
              className={adminBtnTone.compact}
            >
              编辑
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() => onDelete(liveSource.key)}
              disabled={isLoading(`deleteLiveSource_${liveSource.key}`)}
              className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
            >
              删除
            </ApexButton>
          </>
        )}
      </td>
    </tr>
  );
};

// 直播源配置组件
export const LiveSourceConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [liveSources, setLiveSources] = useState<LiveDataSource[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingLiveSource, setEditingLiveSource] =
    useState<LiveDataSource | null>(null);
  const [orderChanged, setOrderChanged] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshIntervalHours, setRefreshIntervalHours] = useState(12);
  const [newLiveSource, setNewLiveSource] = useState<LiveDataSource>({
    name: '',
    key: '',
    url: '',
    ua: '',
    epg: '',
    disabled: false,
    from: 'custom',
  });

  // dnd-kit 传感器
  const sensors = useSensors(
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5, // 轻微位移即可触发
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 150, // 长按 150ms 后触发，避免与滚动冲突
        tolerance: 5,
      },
    })
  );

  // 初始化
  useEffect(() => {
    if (config?.LiveConfig) {
      const latest = config.LiveConfig;
      setLiveSources((previous) =>
        orderChanged
          ? mergePendingOrder(previous, latest, (item) => item.key)
          : latest
      );
    }
  }, [config]);

  useEffect(() => {
    setRefreshIntervalHours(config?.LiveRefreshIntervalHours || 12);
  }, [config?.LiveRefreshIntervalHours]);

  // 通用 API 请求
  const callLiveSourceApi = async (body: Record<string, any>) => {
    try {
      const resp = await fetch('/api/admin/live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body }),
      });

      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || `操作失败: ${resp.status}`);
      }

      // 成功后刷新配置
      await refreshConfig();
    } catch (err) {
      showError(err instanceof Error ? err.message : '操作失败', showAlert);
      throw err; // 向上抛出方便调用处判断
    }
  };

  const handleToggleEnable = (key: string) => {
    const target = liveSources.find((s) => s.key === key);
    if (!target) return;
    const action = target.disabled ? 'enable' : 'disable';
    withLoading(`toggleLiveSource_${key}`, () =>
      callLiveSourceApi({ action, key })
    ).catch(() => {
      reportAppError(key, '操作失败');
    });
  };

  const handleSetProxyMode = (
    key: string,
    mode: 'full' | 'm3u8-only' | 'direct'
  ) => {
    withLoading(`setLiveProxyMode_${key}`, async () => {
      // 保存旧值用于回滚
      const oldMode = liveSources.find((s) => s.key === key)?.proxyMode;

      // 乐观更新本地状态
      setLiveSources((prev) =>
        prev.map((s) => (s.key === key ? { ...s, proxyMode: mode } : s))
      );

      try {
        const response = await fetch('/api/admin/live', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'set_proxy_mode',
            key,
            proxyMode: mode,
          }),
        });

        if (!response.ok) {
          throw new Error('设置代理模式失败');
        }

        // 成功后刷新配置
        await refreshConfig();
      } catch (error) {
        // 失败时回滚本地状态
        setLiveSources((prev) =>
          prev.map((s) => (s.key === key ? { ...s, proxyMode: oldMode } : s))
        );
        showError(
          error instanceof Error ? error.message : '设置代理模式失败',
          showAlert
        );
        throw error;
      }
    }).catch(() => {
      reportAppError(key, '操作失败');
    });
  };

  const handleDelete = (key: string) => {
    confirmAdminDelete(showAlert, hideAlert, {
      target:
        liveSources.find((source) => source.key === key)?.name || '电视直播源',
      onConfirm: () =>
        withLoading(`deleteLiveSource_${key}`, () =>
          callLiveSourceApi({ action: 'delete', key })
        ),
    });
  };

  // 刷新直播源
  const handleSaveRefreshInterval = () => {
    withLoading('saveLiveRefreshInterval', async () => {
      if (!config) return;

      const response = await fetch('/api/admin/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'If-Match': getAdminConfigVersion(config),
        },
        body: JSON.stringify({
          ...config,
          LiveRefreshIntervalHours: Math.max(1, refreshIntervalHours || 12),
        }),
      });

      if (!response.ok) {
        const data = await readJsonResponse<any>(response, '管理设置');
        throw adminConfigSaveError(
          response.status,
          data.error || `保存失败: ${response.status}`
        );
      }

      await refreshConfig();
      showAlert({
        type: 'success',
        title: '保存成功',
        message: '电视直播刷新间隔已保存',
        timer: 2000,
      });
    }).catch((err) => {
      showError(err instanceof Error ? err.message : '保存失败', showAlert);
    });
  };

  const handleRefreshLiveSources = async () => {
    if (isRefreshing) return;

    await withLoading('refreshLiveSources', async () => {
      setIsRefreshing(true);
      try {
        const response = await fetch('/api/admin/live/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        });

        if (!response.ok) {
          const data = await readJsonResponse<any>(response, '管理设置');
          throw new Error(data.error || `刷新失败: ${response.status}`);
        }

        await refreshConfig();
        showAlert({
          type: 'success',
          title: '刷新成功',
          message: '直播源已刷新',
          timer: 2000,
        });
      } catch (err) {
        showError(err instanceof Error ? err.message : '刷新失败', showAlert);
        throw err;
      } finally {
        setIsRefreshing(false);
      }
    });
  };

  const handleAddLiveSource = () => {
    if (!newLiveSource.name || !newLiveSource.key || !newLiveSource.url) return;
    withLoading('addLiveSource', async () => {
      await callLiveSourceApi({
        action: 'add',
        key: newLiveSource.key,
        name: newLiveSource.name,
        url: newLiveSource.url,
        ua: newLiveSource.ua,
        epg: newLiveSource.epg,
      });
      setNewLiveSource({
        name: '',
        key: '',
        url: '',
        epg: '',
        ua: '',
        disabled: false,
        from: 'custom',
      });
      setShowAddForm(false);
    }).catch(() => {
      reportAppError(newLiveSource, '操作失败');
    });
  };

  const handleEditLiveSource = () => {
    if (!editingLiveSource || !editingLiveSource.name || !editingLiveSource.url)
      return;
    withLoading('editLiveSource', async () => {
      await callLiveSourceApi({
        action: 'edit',
        key: editingLiveSource.key,
        name: editingLiveSource.name,
        url: editingLiveSource.url,
        ua: editingLiveSource.ua,
        epg: editingLiveSource.epg,
      });
      setEditingLiveSource(null);
    }).catch(() => {
      reportAppError(editingLiveSource, '操作失败');
    });
  };

  const handleCancelEdit = () => {
    setEditingLiveSource(null);
  };

  const handleDragEnd = (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    if (!sorting || isLoading('saveLiveSourceOrder')) return;
    const oldIndex = liveSources.findIndex((s) => s.key === active.id);
    const newIndex = liveSources.findIndex((s) => s.key === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    setLiveSources((prev) => arrayMove(prev, oldIndex, newIndex));
    setOrderChanged(true);
  };

  const handleSaveOrder = () => {
    const order = liveSources.map((s) => s.key);
    withLoading('saveLiveSourceOrder', () =>
      callLiveSourceApi({ action: 'sort', order })
    )
      .then(() => {
        setOrderChanged(false);
        setSorting(false);
        showSuccess('排序已保存', showAlert);
      })
      .catch(() => {
        reportAppError(order, '操作失败');
      });
  };

  if (!config) {
    return (
      <div className='text-center text-gray-500 dark:text-gray-400'>
        加载中...
      </div>
    );
  }

  return (
    <div className='apex-admin-fields space-y-6'>
      {/* 添加直播源表单 */}
      <div className='space-y-4'>
        <div className='flex flex-wrap items-end justify-between gap-3'>
          <div className='flex flex-wrap items-end gap-2'>
            <div className='min-w-0'>
              <label className='block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1 whitespace-nowrap'>
                刷新间隔（小时）
              </label>
              <input
                type='number'
                min='1'
                aria-label='电视直播刷新间隔（小时）'
                data-admin-dirty={
                  refreshIntervalHours !==
                  (config?.LiveRefreshIntervalHours || 12)
                }
                value={refreshIntervalHours}
                onChange={(e) =>
                  setRefreshIntervalHours(
                    Math.max(1, parseInt(e.target.value) || 12)
                  )
                }
                className='px-3 py-1.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 w-28 sm:w-40'
              />
            </div>
            <ApexButton
              type='button'
              tone='primary'
              size='sm'
              pull={false}
              icon={
                isLoading('saveLiveRefreshInterval') ? (
                  <Loader2
                    className='h-4 w-4 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={handleSaveRefreshInterval}
              disabled={isLoading('saveLiveRefreshInterval')}
            >
              {isLoading('saveLiveRefreshInterval') ? '保存中...' : '保存间隔'}
            </ApexButton>
          </div>
        </div>
        <div className='apex-admin-toolbar flex flex-wrap items-center justify-between gap-3'>
          <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
            直播源列表 ·{' '}
            {liveSources.filter((source) => !source.disabled).length} /{' '}
            {liveSources.length} 已启用
          </h4>
          <div className='flex flex-wrap items-center gap-2'>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              icon={
                isRefreshing || isLoading('refreshLiveSources') ? (
                  <Loader2
                    className='h-3.5 w-3.5 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={() => {
                void Promise.resolve(handleRefreshLiveSources()).catch(
                  () => {}
                );
              }}
              disabled={isRefreshing || isLoading('refreshLiveSources')}
            >
              {isRefreshing || isLoading('refreshLiveSources')
                ? '刷新中...'
                : '刷新直播源'}
            </ApexButton>
            <ApexButton
              type='button'
              tone={showAddForm ? 'surface' : 'primary'}
              size='sm'
              pull={false}
              disabled={sorting}
              onClick={() => setShowAddForm(!showAddForm)}
            >
              {showAddForm ? '取消' : '添加直播源'}
            </ApexButton>
          </div>
        </div>
      </div>

      {showAddForm && (
        <div
          data-admin-editor=''
          className='p-4 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700 space-y-4'
        >
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
            <input
              type='text'
              placeholder='名称'
              value={newLiveSource.name}
              onChange={(e) =>
                setNewLiveSource((prev) => ({ ...prev, name: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
            <input
              type='text'
              placeholder='Key'
              value={newLiveSource.key}
              onChange={(e) =>
                setNewLiveSource((prev) => ({ ...prev, key: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
            <input
              type='text'
              placeholder='M3U 地址'
              value={newLiveSource.url}
              onChange={(e) =>
                setNewLiveSource((prev) => ({ ...prev, url: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
            <input
              type='text'
              placeholder='节目单地址（选填）'
              value={newLiveSource.epg}
              onChange={(e) =>
                setNewLiveSource((prev) => ({ ...prev, epg: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
            <input
              type='text'
              placeholder='自定义 UA（选填）'
              value={newLiveSource.ua}
              onChange={(e) =>
                setNewLiveSource((prev) => ({ ...prev, ua: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
          </div>
          <div className='flex justify-end'>
            <ApexButton
              type='button'
              tone='primary'
              size='md'
              pull={false}
              onClick={handleAddLiveSource}
              disabled={
                !newLiveSource.name ||
                !newLiveSource.key ||
                !newLiveSource.url ||
                isLoading('addLiveSource')
              }
              className='w-full sm:w-auto'
            >
              {isLoading('addLiveSource') ? '添加中...' : '添加'}
            </ApexButton>
          </div>
        </div>
      )}

      {/* 编辑直播源表单 */}
      {editingLiveSource && (
        <div
          data-admin-editor=''
          className='p-4 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700 space-y-4'
        >
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <h5 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
              编辑直播源: {editingLiveSource.name}
            </h5>
            <button
              onClick={handleCancelEdit}
              className='text-gray-600 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200'
            >
              ✕
            </button>
          </div>
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
            <div>
              <label className='block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1'>
                名称
              </label>
              <input
                type='text'
                value={editingLiveSource.name}
                onChange={(e) =>
                  setEditingLiveSource((prev) =>
                    prev ? { ...prev, name: e.target.value } : null
                  )
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>
            <div>
              <label className='block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1'>
                Key (不可编辑)
              </label>
              <input
                type='text'
                value={editingLiveSource.key}
                disabled
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
              />
            </div>
            <div>
              <label className='block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1'>
                M3U 地址
              </label>
              <input
                type='text'
                value={editingLiveSource.url}
                onChange={(e) =>
                  setEditingLiveSource((prev) =>
                    prev ? { ...prev, url: e.target.value } : null
                  )
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>
            <div>
              <label className='block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1'>
                节目单地址（选填）
              </label>
              <input
                type='text'
                value={editingLiveSource.epg}
                onChange={(e) =>
                  setEditingLiveSource((prev) =>
                    prev ? { ...prev, epg: e.target.value } : null
                  )
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>
            <div>
              <label className='block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1'>
                自定义 UA（选填）
              </label>
              <input
                type='text'
                value={editingLiveSource.ua}
                onChange={(e) =>
                  setEditingLiveSource((prev) =>
                    prev ? { ...prev, ua: e.target.value } : null
                  )
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>
          </div>
          <div className='flex justify-end space-x-2'>
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              onClick={handleCancelEdit}
            >
              取消
            </ApexButton>
            <ApexButton
              type='button'
              tone='primary'
              size='md'
              pull={false}
              icon={
                isLoading('editLiveSource') ? (
                  <Loader2
                    className='h-4 w-4 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={handleEditLiveSource}
              disabled={
                !editingLiveSource.name ||
                !editingLiveSource.url ||
                isLoading('editLiveSource')
              }
            >
              {isLoading('editLiveSource') ? '保存中...' : '保存'}
            </ApexButton>
          </div>
        </div>
      )}

      <OrderToolbar
        label='直播源'
        active={sorting}
        changed={orderChanged}
        blocked={showAddForm || !!editingLiveSource || liveSources.length < 2}
        busy={isLoading('saveLiveSourceOrder')}
        onSave={handleSaveOrder}
        onChange={(next) => {
          if (!next) {
            setLiveSources(config.LiveConfig || []);
            setOrderChanged(false);
          }
          setSorting(next);
        }}
      />
      {/* 直播源表格 */}
      <div
        className='apex-admin-table-scroll border border-gray-200 dark:border-gray-700 rounded-lg max-h-[28rem] overflow-y-auto overflow-x-auto relative'
        data-table='live-source-list'
      >
        <table className='min-w-full divide-y divide-gray-200 dark:divide-gray-700'>
          <thead className='bg-gray-50 dark:bg-gray-900 sticky top-0 z-10'>
            <tr>
              <th
                className='px-2 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                aria-label='排序'
              />
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                名称
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                Key
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                M3U 地址
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                节目单地址
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                自定义 UA
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                频道数
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                状态
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                代理模式
              </th>
              <th className='px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                操作
              </th>
            </tr>
          </thead>
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            autoScroll={false}
            modifiers={[restrictToVerticalAxis, restrictToParentElement]}
          >
            <SortableContext
              items={liveSources.map((s) => s.key)}
              strategy={verticalListSortingStrategy}
            >
              <tbody className='divide-y divide-gray-200 dark:divide-gray-700'>
                {liveSources.map((liveSource) => (
                  <LiveSourceDraggableRow
                    sorting={sorting && !isLoading('saveLiveSourceOrder')}
                    key={liveSource.key}
                    liveSource={liveSource}
                    isLoading={isLoading}
                    onSetProxyMode={handleSetProxyMode}
                    onToggleEnable={handleToggleEnable}
                    onEdit={setEditingLiveSource}
                    onDelete={handleDelete}
                  />
                ))}
              </tbody>
            </SortableContext>
          </DndContext>
        </table>
      </div>

      {/* 通用弹窗组件 */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        timer={alertModal.timer}
        showConfirm={alertModal.showConfirm}
        confirmText={alertModal.confirmText}
        onConfirm={alertModal.onConfirm}
      />
    </div>
  );
};

const WebLiveForm = ({
  value,
  onChange,
  onSubmit,
  onCancel,
  busy,
  editing,
}: {
  value: any;
  onChange: (value: any) => void;
  onSubmit: () => void;
  onCancel: () => void;
  busy: boolean;
  editing: boolean;
}) => {
  const [error, setError] = useState('');
  const platform = WEB_LIVE_PLATFORMS.find(
    (item) => item.value === value.platform
  );
  const inputClass =
    'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';
  const submit = () => {
    try {
      if (!value.name.trim()) throw new Error('请输入名称');
      if (!isWebLivePlatformEnabled(value.platform))
        throw new Error('该平台暂不支持，请选择其他平台或删除此直播源');
      normalizeWebLiveRoomId(value.platform, value.roomId.trim());
      for (const field of ['avatar', 'cover']) {
        if (value[field]?.trim()) {
          const url = new URL(value[field].trim());
          if (
            !['http:', 'https:'].includes(url.protocol) ||
            url.username ||
            url.password
          )
            throw new Error('头像和封面须使用不含凭据的 HTTP 或 HTTPS 地址');
        }
      }
      setError('');
      onSubmit();
    } catch (err) {
      setError(formatAppError(err, '管理设置'));
    }
  };
  return (
    <div
      data-admin-editor=''
      className='space-y-4 rounded-lg border border-gray-200 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-900'
    >
      <h5 className='text-sm font-semibold text-gray-800 dark:text-gray-100'>
        {editing ? '编辑网络直播' : '添加网络直播'}
      </h5>
      <div className='grid gap-4 sm:grid-cols-2'>
        <label className='space-y-1 text-sm text-gray-700 dark:text-gray-300'>
          <span>展示名称</span>
          <input
            className={inputClass}
            value={value.name}
            onChange={(e) => onChange({ ...value, name: e.target.value })}
            placeholder='填写列表中显示的名称'
          />
          <span className='block text-xs text-gray-500 dark:text-gray-400'>
            仅用于展示，不用于搜索主播。
          </span>
        </label>
        <label className='space-y-1 text-sm text-gray-700 dark:text-gray-300'>
          <span>平台</span>
          <select
            className={inputClass}
            value={value.platform}
            onChange={(e) => onChange({ ...value, platform: e.target.value })}
          >
            {platform && !platform.enabled && (
              <option value={platform.value} disabled>
                {platform.label}（暂不支持）
              </option>
            )}
            {WEB_LIVE_PLATFORMS.filter((item) => item.enabled).map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label className='space-y-1 text-sm text-gray-700 dark:text-gray-300 sm:col-span-2'>
          <span>{platform?.inputLabel || '直播地址'}</span>
          <input
            className={inputClass}
            value={value.roomId}
            onChange={(e) => onChange({ ...value, roomId: e.target.value })}
            placeholder={platform?.placeholder}
          />
          <span className='block text-xs text-gray-500 dark:text-gray-400'>
            {platform?.help}
          </span>
        </label>
        {value.platform === 'custom' && (
          <label className='space-y-1 text-sm text-gray-700 dark:text-gray-300'>
            <span>直播流格式</span>
            <select
              className={inputClass}
              value={value.streamFormat || 'auto'}
              onChange={(e) =>
                onChange({ ...value, streamFormat: e.target.value })
              }
            >
              <option value='auto'>自动识别</option>
              <option value='hls'>HLS</option>
              <option value='flv'>FLV</option>
            </select>
          </label>
        )}
        <label className='space-y-1 text-sm text-gray-700 dark:text-gray-300'>
          <span>头像网址（可选，默认自动获取）</span>
          <input
            className={inputClass}
            value={value.avatar || ''}
            onChange={(e) => onChange({ ...value, avatar: e.target.value })}
            placeholder='https://…'
          />
        </label>
        <label className='space-y-1 text-sm text-gray-700 dark:text-gray-300'>
          <span>封面网址（可选，默认自动获取）</span>
          <input
            className={inputClass}
            value={value.cover || ''}
            onChange={(e) => onChange({ ...value, cover: e.target.value })}
            placeholder='https://…'
          />
        </label>
      </div>
      {error && (
        <p role='alert' className='text-sm text-red-600 dark:text-red-400'>
          {error}
        </p>
      )}
      <div className='flex justify-end gap-2'>
        <ApexButton
          type='button'
          tone='surface'
          size='md'
          pull={false}
          onClick={onCancel}
        >
          取消
        </ApexButton>
        <ApexButton
          type='button'
          tone='primary'
          size='md'
          pull={false}
          onClick={submit}
          disabled={busy}
        >
          {busy ? '保存中…' : editing ? '保存' : '添加'}
        </ApexButton>
      </div>
    </div>
  );
};

const WebLiveRow = ({
  source,
  busy,
  sortMode,
  position,
  onToggle,
  onEdit,
  onDelete,
}: {
  source: any;
  busy: boolean;
  sortMode: boolean;
  position: number;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: source.key, disabled: busy || !sortMode });
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.65 : 1,
      }}
      className='flex items-center gap-2 border-b border-gray-200 px-2 py-3 last:border-0 dark:border-gray-700 sm:px-4'
    >
      {sortMode && (
        <button
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          disabled={busy}
          aria-label={`拖动排序 ${source.name}`}
          className='apex-live-drag-handle touch-none rounded p-2 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800'
        >
          <GripVertical className='h-5 w-5' />
        </button>
      )}
      <div className='min-w-0 flex-1'>
        <div className='flex flex-wrap items-center gap-2'>
          <span className='truncate text-sm font-medium text-gray-900 dark:text-gray-100'>
            {source.name}
          </span>
          <span className='text-xs text-gray-500'>
            {source.disabled ? '已禁用' : '启用中'}
          </span>
        </div>
        <p className='truncate text-xs text-gray-500 dark:text-gray-400'>
          {webLivePlatformName(source.platform)}
          {!isWebLivePlatformEnabled(source.platform)
            ? '（暂不支持）'
            : ''} · {source.roomId}
        </p>
      </div>
      {sortMode ? (
        <span
          className='apex-live-sort-position'
          aria-label={`第 ${position} 项`}
        >
          {String(position).padStart(2, '0')}
        </span>
      ) : (
        <div className='flex flex-wrap justify-end gap-1.5'>
          <ApexButton
            type='button'
            tone='surface'
            size='sm'
            pull={false}
            onClick={onToggle}
            disabled={busy}
            className={`${adminBtnTone.compact} ${source.disabled ? adminBtnTone.success : adminBtnTone.warning}`}
          >
            {source.disabled ? '启用' : '禁用'}
          </ApexButton>
          {source.from !== 'config' && (
            <>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                onClick={onEdit}
                disabled={busy}
                className={adminBtnTone.compact}
              >
                编辑
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                onClick={onDelete}
                disabled={busy}
                className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
              >
                删除
              </ApexButton>
            </>
          )}
        </div>
      )}
    </li>
  );
};

// 网络直播配置组件
export const WebLiveConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [webLiveSources, setWebLiveSources] = useState<any[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingSource, setEditingSource] = useState<any | null>(null);
  const [newSource, setNewSource] = useState({
    name: '',
    platform: 'huya',
    roomId: '',
    streamFormat: 'auto',
    avatar: '',
    cover: '',
  });
  const [showDisclaimerModal, setShowDisclaimerModal] = useState(false);
  const [countdown, setCountdown] = useState(10);
  const [isEnabling, setIsEnabling] = useState(false);
  const [sortMode, setSortMode] = useState(false);
  const sortModeRef = useRef(false);
  const requestInFlight = useRef(false);
  const savingOrder = isLoading('saveWebLiveOrder');
  const orderChanged =
    webLiveSources.length !== (config?.WebLiveConfig?.length || 0) ||
    webLiveSources.some(
      (source, index) => source.key !== config?.WebLiveConfig?.[index]?.key
    );
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 8 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  useEffect(() => {
    const latest = config?.WebLiveConfig || [];
    setWebLiveSources((previous) =>
      sortModeRef.current
        ? mergePendingOrder(previous, latest, (item) => item.key)
        : latest
    );
  }, [config]);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (showDisclaimerModal && countdown > 0) {
      timer = setTimeout(() => setCountdown(countdown - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [showDisclaimerModal, countdown]);

  const callApi = async (body: Record<string, any>) => {
    if (requestInFlight.current) {
      showError('正在保存，请稍后再试', showAlert);
      throw new Error('正在保存，请稍后再试');
    }
    requestInFlight.current = true;
    try {
      const resp = await fetch('/api/admin/web-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || `操作失败: ${resp.status}`);
      }
      await refreshConfig();
    } catch (err) {
      showError(err instanceof Error ? err.message : '操作失败', showAlert);
      throw err;
    } finally {
      requestInFlight.current = false;
    }
  };

  const handleAdd = () => {
    if (!newSource.name || !newSource.platform || !newSource.roomId) return;
    withLoading('addWebLive', async () => {
      await callApi({
        action: 'add',
        name: newSource.name,
        platform: newSource.platform,
        roomId: newSource.roomId,
        streamFormat: newSource.streamFormat,
        avatar: newSource.avatar,
        cover: newSource.cover,
      });
      setNewSource({
        name: '',
        platform: 'huya',
        roomId: '',
        streamFormat: 'auto',
        avatar: '',
        cover: '',
      });
      setShowAddForm(false);
    }).catch(() => {});
  };

  const handleEdit = () => {
    if (!editingSource || !editingSource.name || !editingSource.roomId) return;
    withLoading('editWebLive', async () => {
      await callApi({
        action: 'edit',
        key: editingSource.key,
        name: editingSource.name,
        platform: editingSource.platform,
        roomId: editingSource.roomId,
        streamFormat: editingSource.streamFormat,
        avatar: editingSource.avatar,
        cover: editingSource.cover,
      });
      setEditingSource(null);
    }).catch(() => {});
  };

  const handleToggle = (key: string) => {
    const target = webLiveSources.find((s) => s.key === key);
    if (!target) return;
    const action = target.disabled ? 'enable' : 'disable';
    withLoading(`toggleWebLive_${key}`, () => callApi({ action, key })).catch(
      () => {}
    );
  };

  const handleDelete = (key: string) => {
    confirmAdminDelete(showAlert, hideAlert, {
      target:
        webLiveSources.find((source) => source.key === key)?.name ||
        '网络直播源',
      onConfirm: () =>
        withLoading(`deleteWebLive_${key}`, () =>
          callApi({ action: 'delete', key })
        ),
    });
  };

  const handleSort = ({ active, over }: any) => {
    if (
      !sortModeRef.current ||
      !over ||
      active.id === over.id ||
      requestInFlight.current ||
      savingOrder
    )
      return;
    setWebLiveSources((previous) => {
      const oldIndex = previous.findIndex((source) => source.key === active.id);
      const newIndex = previous.findIndex((source) => source.key === over.id);
      return oldIndex < 0 || newIndex < 0
        ? previous
        : arrayMove(previous, oldIndex, newIndex);
    });
  };

  const handleCancelOrder = () => {
    if (requestInFlight.current || savingOrder) return;
    sortModeRef.current = false;
    setSortMode(false);
    setWebLiveSources(config?.WebLiveConfig || []);
  };

  const handleSaveOrder = () => {
    if (!sortModeRef.current || !orderChanged || requestInFlight.current)
      return;
    void withLoading('saveWebLiveOrder', async () => {
      await callApi({
        action: 'sort',
        keys: webLiveSources.map((source) => source.key),
      });
      sortModeRef.current = false;
      setSortMode(false);
      showSuccess('排序已保存', showAlert);
    }).catch(() => {});
  };

  const handleToggleWebLiveEnabled = async () => {
    const currentEnabled = config?.WebLiveEnabled ?? false;

    if (!currentEnabled) {
      setShowDisclaimerModal(true);
      setCountdown(10);
    } else {
      await withLoading('toggleWebLiveEnabled', async () => {
        await callApi({ action: 'toggleEnabled', enabled: false });
      }).catch(() => {});
    }
  };

  const handleConfirmEnable = async () => {
    setIsEnabling(true);
    try {
      await callApi({ action: 'toggleEnabled', enabled: true });
      setShowDisclaimerModal(false);
      setCountdown(10);
    } catch (err) {
      // Error already handled by callApi
    } finally {
      setIsEnabling(false);
    }
  };

  if (!config) {
    return (
      <div className='text-center text-gray-500 dark:text-gray-400'>
        加载中...
      </div>
    );
  }

  return (
    <div className='apex-admin-fields space-y-6'>
      {/* 功能总开关 */}
      <div className='apex-admin-config-group'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div className='flex-1'>
            <h4 className='text-sm font-semibold text-gray-900 dark:text-gray-100 mb-1'>
              网络直播功能总开关
            </h4>
            <p className='text-xs text-gray-600 dark:text-gray-400'>
              修改后立即生效。关闭后将隐藏网络直播入口，用户无法访问该页面。
            </p>
          </div>
          <AdminSwitch
            label='网络直播功能总开关'
            checked={!!config.WebLiveEnabled}
            onChange={handleToggleWebLiveEnabled}
            disabled={isLoading('toggleWebLiveEnabled')}
          />
        </div>
      </div>

      {/* 免责声明弹窗 */}
      {showDisclaimerModal &&
        createPortal(
          <div className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10050] flex items-center justify-center p-4'>
            <div className='ptv-modal-surface ptv-modal-in rounded-lg max-w-md w-full border'>
              <div className='p-6'>
                <div className='flex justify-center mb-4'>
                  <AlertTriangle className='w-12 h-12 text-red-500' />
                </div>

                <h3 className='text-xl font-bold text-gray-900 dark:text-gray-100 mb-4 text-center'>
                  免责声明
                </h3>

                <div className='bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-4 mb-6'>
                  <p className='text-sm text-gray-700 dark:text-gray-300 leading-relaxed'>
                    本功能仅供个人学习和技术研究使用，请勿将其部署在公网环境中，更不得用于任何违法违规行为。
                    使用本功能所产生的一切法律责任由使用者自行承担，与开发者无关。
                    启用此功能即表示您已充分理解并同意承担相应风险。
                  </p>
                </div>

                <div className='flex gap-3 justify-center'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={() => {
                      setShowDisclaimerModal(false);
                      setCountdown(10);
                    }}
                    disabled={isEnabling}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={() => {
                      void Promise.resolve(handleConfirmEnable()).catch(
                        () => {}
                      );
                    }}
                    disabled={countdown > 0 || isEnabling}
                    className={adminBtnTone.danger}
                  >
                    {isEnabling
                      ? '启用中...'
                      : countdown > 0
                        ? `确认 (${countdown}s)`
                        : '确认启用'}
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      <div className='apex-admin-toolbar flex flex-wrap items-center justify-between gap-3'>
        <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
          网络直播列表
        </h4>
        <ApexButton
          type='button'
          tone={showAddForm ? 'surface' : 'primary'}
          size='sm'
          pull={false}
          onClick={() => setShowAddForm(!showAddForm)}
          disabled={sortMode || savingOrder}
        >
          {showAddForm ? '取消' : '添加网络直播'}
        </ApexButton>
      </div>

      {showAddForm && (
        <WebLiveForm
          value={newSource}
          onChange={setNewSource}
          onSubmit={handleAdd}
          onCancel={() => setShowAddForm(false)}
          busy={isLoading('addWebLive')}
          editing={false}
        />
      )}
      {editingSource && (
        <WebLiveForm
          key={editingSource.key}
          value={editingSource}
          onChange={setEditingSource}
          onSubmit={handleEdit}
          onCancel={() => setEditingSource(null)}
          busy={isLoading('editWebLive')}
          editing
        />
      )}
      <div
        className='apex-live-sortbar'
        data-active={sortMode}
        data-admin-dirty={sortMode && orderChanged}
      >
        <div className='apex-live-sortbar-main'>
          <AdminSwitch
            checked={sortMode}
            label='调整网络直播顺序'
            aria-describedby='web-live-sort-help'
            disabled={savingOrder || showAddForm || !!editingSource}
            onChange={(next) => {
              if (requestInFlight.current) return;
              if (!next) handleCancelOrder();
              else {
                sortModeRef.current = true;
                setSortMode(true);
              }
            }}
          />
          <div>
            <p id='web-live-sort-label' className='apex-live-sort-label'>
              调整展示顺序
            </p>
            <p id='web-live-sort-help' className='apex-live-sort-help'>
              {sortMode
                ? '按住手柄拖动，也可用键盘调整；完成后统一保存。关闭开关会取消调整。'
                : showAddForm || editingSource
                  ? '完成或取消当前编辑后，即可开启排序。'
                  : '开启后调整列表顺序，确认后一次性保存。'}
            </p>
          </div>
        </div>
        {sortMode && (
          <div className='apex-live-sort-actions'>
            <span role='status' className='apex-live-sort-status'>
              {savingOrder
                ? '正在保存…'
                : orderChanged
                  ? '顺序未保存'
                  : '尚未调整顺序'}
            </span>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={handleCancelOrder}
              disabled={savingOrder}
            >
              取消
            </ApexButton>
            <ApexButton
              type='button'
              tone='primary'
              size='sm'
              pull={false}
              icon={
                savingOrder ? (
                  <Loader2
                    className='h-4 w-4 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={handleSaveOrder}
              disabled={savingOrder || !orderChanged}
            >
              {savingOrder ? '保存中…' : '保存排序'}
            </ApexButton>
          </div>
        )}
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[restrictToVerticalAxis]}
        onDragEnd={handleSort}
      >
        <SortableContext
          items={webLiveSources.map((source) => source.key)}
          strategy={verticalListSortingStrategy}
        >
          <ul className='rounded-lg border border-gray-200 dark:border-gray-700'>
            {webLiveSources.map((source, index) => (
              <WebLiveRow
                key={source.key}
                source={source}
                sortMode={sortMode}
                position={index + 1}
                busy={
                  savingOrder ||
                  isLoading(`toggleWebLive_${source.key}`) ||
                  isLoading(`deleteWebLive_${source.key}`)
                }
                onToggle={() => handleToggle(source.key)}
                onEdit={() => setEditingSource({ ...source })}
                onDelete={() => handleDelete(source.key)}
              />
            ))}
            {!webLiveSources.length && (
              <li className='p-4 text-sm text-gray-500'>
                还没有直播源，点击上方按钮添加。
              </li>
            )}
          </ul>
        </SortableContext>
      </DndContext>

      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        timer={alertModal.timer}
        showConfirm={alertModal.showConfirm}
        confirmText={alertModal.confirmText}
        onConfirm={alertModal.onConfirm}
      />
    </div>
  );
};
