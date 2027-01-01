'use client';

/* eslint-disable @typescript-eslint/no-explicit-any, no-console, @typescript-eslint/no-non-null-assertion,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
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
import { GripVertical, Loader2, Settings } from 'lucide-react';

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { mergePendingOrder } from '@/lib/admin-config-client';
import { AdminConfig } from '@/lib/admin.types';

import { readJsonResponse, reportAppError } from '@/lib/app-error';

import { AnimatedNumber } from '@/components/motion';

import { OrderToolbar } from './OrderToolbar';
import { ApexButton } from '@/components/ui/ApexButton';

import { AdminSwitch } from './AdminControls';
import {
  resolveAlertConfirmLabel,
  adminBtnTone,
  AdminPillCount,
  AlertModal,
  useAlertModal,
  showError,
  showSuccess,
  confirmAdminDelete,
  useLoadingState,
  StandaloneSourceScript,
  DataSource,
  CustomCategory,
} from './AdminShared';

function recommendedWeight(index: number, total: number) {
  return total <= 1 ? 40 : Math.round(((total - index - 1) * 40) / (total - 1));
}

// 权重弹窗行：必须定义在 VideoSourceConfig 外部，否则每次父组件渲染都会生成新的组件类型，
// 导致整行重挂载，丢失 dnd-kit 落位动画和输入框焦点
const WeightModalInput = memo(
  ({
    sourceKey,
    weight,
    onWeightChange,
  }: {
    sourceKey: string;
    weight: number;
    onWeightChange: (key: string, weight: number) => void;
  }) => {
    const commitWeight = (value: number) => {
      onWeightChange(sourceKey, Math.min(100, Math.max(0, value)));
    };

    return (
      <div
        className='flex items-center gap-3'
        onPointerDown={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        <input
          type='range'
          aria-label={sourceKey + ' 权重滑块'}
          min='0'
          max='100'
          value={weight}
          onChange={(e) => commitWeight(parseInt(e.target.value, 10) || 0)}
          className='w-full accent-blue-600'
        />
        <input
          type='number'
          inputMode='numeric'
          aria-label={sourceKey + ' 权重数值'}
          min='0'
          max='100'
          value={weight}
          onChange={(e) => commitWeight(parseInt(e.target.value, 10) || 0)}
          className='w-20 px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent'
        />
      </div>
    );
  }
);

const WeightModalRow = memo(
  ({
    source,
    index,
    recommendedWeight,
    onWeightChange,
  }: {
    source: DataSource;
    index: number;
    recommendedWeight: number;
    onWeightChange: (key: string, weight: number) => void;
  }) => {
    const {
      attributes,
      listeners,
      setNodeRef,
      transform,
      transition,
      isDragging,
    } = useSortable({ id: source.key });

    const style = {
      transform: CSS.Transform.toString(transform),
      transition,
    } as React.CSSProperties;

    return (
      <div
        ref={setNodeRef}
        style={style}
        className={`grid grid-cols-[88px_minmax(0,1fr)_112px_112px_220px] items-center gap-3 rounded-lg border border-apex-line/70 bg-apex-surface px-4 py-3 transition-[border-color,box-shadow] hover:border-apex-accent/50 ${
          isDragging ? 'relative z-10 shadow-lg opacity-90' : ''
        }`}
      >
        <div
          className='flex items-center gap-3 text-sm text-gray-500 dark:text-gray-400 cursor-grab'
          style={{ touchAction: 'none' }}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={16} />
          <span className='font-medium text-gray-700 dark:text-gray-200'>
            #{index + 1}
          </span>
        </div>
        <div className='min-w-0'>
          <div className='truncate text-sm font-medium text-gray-900 dark:text-gray-100'>
            {source.name}
          </div>
          <div className='truncate text-xs text-gray-500 dark:text-gray-400'>
            {source.key}
          </div>
        </div>
        <div>
          <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
              source.disabled
                ? 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300'
                : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300'
            }`}
          >
            {source.disabled ? '已禁用' : '启用中'}
          </span>
        </div>
        <div>
          <span className='inline-flex rounded-full bg-blue-100 px-2.5 py-1 text-xs font-medium text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'>
            {recommendedWeight}
          </span>
        </div>
        <WeightModalInput
          sourceKey={source.key}
          weight={source.weight ?? 0}
          onWeightChange={onWeightChange}
        />
      </div>
    );
  }
);

// 视频源配置组件
export type SourceCheck = {
  time: number;
  total: number;
  failed: number;
  empty: number;
};

export const VideoSourceConfig = ({
  config,
  refreshConfig,
  onChecked,
}: {
  onChecked: (result: SourceCheck) => void;
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [sources, setSources] = useState<DataSource[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingSource, setEditingSource] = useState<DataSource | null>(null);
  const [sourceSearch, setSourceSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [newSource, setNewSource] = useState<DataSource>({
    name: '',
    key: '',
    api: '',
    detail: '',
    disabled: false,
    from: 'config',
  });

  // 批量操作相关状态
  const [selectedSources, setSelectedSources] = useState<Set<string>>(
    new Set()
  );

  // 确认弹窗状态
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    onCancel: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
    onCancel: () => {},
  });

  // 有效性检测相关状态
  const [showValidationModal, setShowValidationModal] = useState(false);
  const [showWeightModal, setShowWeightModal] = useState(false);
  const [showSpecialSourcesModal, setShowSpecialSourcesModal] = useState(false);
  const [showClientAdSourcesModal, setShowClientAdSourcesModal] =
    useState(false);
  const [specialSourceDraftApis, setSpecialSourceDraftApis] = useState<
    string[]
  >([]);
  const [clientAdSourceDraftApis, setClientAdSourceDraftApis] = useState<
    string[]
  >([]);
  const [weightDraftSources, setWeightDraftSources] = useState<DataSource[]>(
    []
  );
  const [searchKeyword, setSearchKeyword] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [validationResults, setValidationResults] = useState<
    Array<{
      key: string;
      name: string;
      status: 'valid' | 'no_results' | 'invalid' | 'validating';
      message: string;
      resultCount: number;
    }>
  >([]);

  const matchingSources = useMemo(() => {
    const query = sourceSearch.trim().toLowerCase();
    const special = new Set(config?.SpecialSourceApis);
    const clientAd = new Set(config?.ClientAdSourceApis);
    const results = new Map(
      validationResults.map((item) => [item.key, item.status])
    );
    return sources.filter((source) => {
      if (
        query &&
        ![source.name, source.key, source.api].some((text) =>
          text?.toLowerCase().includes(query)
        )
      )
        return false;
      if (filter === 'enabled') return !source.disabled;
      if (filter === 'disabled') return source.disabled;
      if (filter === 'special') return special.has(source.key);
      if (filter === 'clientAd') return clientAd.has(source.key);
      if (filter === 'invalid' || filter === 'no_results')
        return results.get(source.key) === filter;
      return true;
    });
  }, [sources, config, validationResults, sourceSearch, filter]);
  const selectAll =
    matchingSources.length > 0 &&
    matchingSources.every((source) => selectedSources.has(source.key));

  // 一键批量操作的目标源：已禁用的、检测为无效的、检测为无法搜索的
  const disabledSourceKeys = useMemo(
    () => sources.filter((s) => s.disabled).map((s) => s.key),
    [sources]
  );
  const invalidSourceKeys = useMemo(
    () =>
      validationResults.filter((r) => r.status === 'invalid').map((r) => r.key),
    [validationResults]
  );
  const noResultSourceKeys = useMemo(
    () =>
      validationResults
        .filter((r) => r.status === 'no_results')
        .map((r) => r.key),
    [validationResults]
  );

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
    if (config?.SourceConfig) {
      setSources(config.SourceConfig);
      // 重置选择状态
      setSelectedSources(new Set());
    }
  }, [config]);

  // 通用 API 请求
  const callSourceApi = async (body: Record<string, any>) => {
    try {
      const resp = await fetch('/api/admin/source', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...body }),
      });

      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || `操作失败: ${resp.status}`);
      }

      // 获取响应数据
      const data = await resp.json();

      // 成功后刷新配置
      await refreshConfig();

      // 返回响应数据供调用者使用
      return data;
    } catch (err) {
      showError(err instanceof Error ? err.message : '操作失败', showAlert);
      throw err; // 向上抛出方便调用处判断
    }
  };

  const handleToggleEnable = (key: string) => {
    const target = sources.find((s) => s.key === key);
    if (!target) return;
    const action = target.disabled ? 'enable' : 'disable';
    withLoading(`toggleSource_${key}`, () =>
      callSourceApi({ action, key })
    ).catch(() => {
      reportAppError(key, '操作失败');
    });
  };

  const handleDelete = (key: string) => {
    confirmAdminDelete(showAlert, hideAlert, {
      target: sources.find((source) => source.key === key)?.name || '视频源',
      onConfirm: () =>
        withLoading(`deleteSource_${key}`, () =>
          callSourceApi({ action: 'delete', key })
        ),
    });
  };

  const handleToggleProxyMode = (key: string) => {
    const target = sources.find((s) => s.key === key);
    if (!target) return;

    // 更新本地状态
    setSources((prev) =>
      prev.map((s) => (s.key === key ? { ...s, proxyMode: !s.proxyMode } : s))
    );

    // 调用API更新
    withLoading(`toggleProxyMode_${key}`, async () => {
      try {
        const response = await fetch('/api/admin/source', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'toggle_proxy_mode',
            key,
          }),
        });

        if (!response.ok) {
          const data = await readJsonResponse<any>(response, '管理设置');
          throw new Error(data.error || `操作失败: ${response.status}`);
        }

        await refreshConfig();
      } catch (error) {
        // 失败时回滚本地状态
        setSources((prev) =>
          prev.map((s) =>
            s.key === key ? { ...s, proxyMode: !s.proxyMode } : s
          )
        );
        showError(
          error instanceof Error ? error.message : '切换代理模式失败',
          showAlert
        );
        throw error;
      }
    }).catch(() => {
      reportAppError(key, '操作失败');
    });
  };

  const openSpecialSourcesModal = () => {
    setSpecialSourceDraftApis(config?.SpecialSourceApis || []);
    setShowSpecialSourcesModal(true);
  };

  const closeSpecialSourcesModal = () => {
    setShowSpecialSourcesModal(false);
    setSpecialSourceDraftApis([]);
  };

  const doSaveSpecialSources = async () => {
    await withLoading('saveSpecialSources', async () => {
      await callSourceApi({
        action: 'set_special_sources',
        keys: specialSourceDraftApis,
      });
      closeSpecialSourcesModal();
    }).catch(() => {
      reportAppError('set_special_sources', '操作失败');
    });
  };

  const openClientAdSourcesModal = () => {
    setClientAdSourceDraftApis(config?.ClientAdSourceApis || []);
    setShowClientAdSourcesModal(true);
  };

  const closeClientAdSourcesModal = () => {
    setShowClientAdSourcesModal(false);
    setClientAdSourceDraftApis([]);
  };

  const handleSaveClientAdSources = async () => {
    await withLoading('saveClientAdSources', async () => {
      await callSourceApi({
        action: 'set_client_ad_sources',
        keys: clientAdSourceDraftApis,
      });
      closeClientAdSourcesModal();
    }).catch(() => {
      reportAppError('set_client_ad_sources', '操作失败');
    });
  };

  const handleSaveSpecialSources = async () => {
    const enabledSourceKeys =
      config?.SourceConfig?.filter((source) => !source.disabled).map(
        (source) => source.key
      ) || [];
    const selectedSet = new Set(specialSourceDraftApis);
    const selectedAllEnabledSources =
      enabledSourceKeys.length > 0 &&
      enabledSourceKeys.every((key) => selectedSet.has(key));

    if (selectedAllEnabledSources) {
      setConfirmModal({
        isOpen: true,
        title: '确认设置特殊源',
        message:
          '你已将全部启用的视频源设置为特殊源，未开启特殊源开关的用户可能无法使用搜索。确定要继续保存吗？',
        onConfirm: async () => {
          await doSaveSpecialSources();
          setConfirmModal({
            isOpen: false,
            title: '',
            message: '',
            onConfirm: () => {},
            onCancel: () => {},
          });
        },
        onCancel: () => {
          setConfirmModal({
            isOpen: false,
            title: '',
            message: '',
            onConfirm: () => {},
            onCancel: () => {},
          });
        },
      });
      return;
    }

    await doSaveSpecialSources();
  };

  const handleAddSource = () => {
    if (!newSource.name || !newSource.key || !newSource.api) return;
    withLoading('addSource', async () => {
      await callSourceApi({
        action: 'add',
        key: newSource.key,
        name: newSource.name,
        api: newSource.api,
        detail: newSource.detail,
      });
      setNewSource({
        name: '',
        key: '',
        api: '',
        detail: '',
        disabled: false,
        from: 'custom',
      });
      setShowAddForm(false);
    }).catch(() => {
      reportAppError(newSource, '操作失败');
    });
  };

  const handleEditSource = (source: DataSource) => {
    setEditingSource({ ...source });
    setShowAddForm(false);
  };

  const handleUpdateSource = () => {
    if (!editingSource || !editingSource.name || !editingSource.api) return;
    withLoading('updateSource', async () => {
      await callSourceApi({
        action: 'update',
        key: editingSource.key,
        name: editingSource.name,
        api: editingSource.api,
        detail: editingSource.detail,
      });
      setEditingSource(null);
    }).catch(() => {
      reportAppError(editingSource, '操作失败');
    });
  };

  const applyRecommendedWeights = useCallback((list: DataSource[]) => {
    return list.map((source, index) => ({
      ...source,
      weight: recommendedWeight(index, list.length),
    }));
  }, []);

  const openWeightModal = useCallback(() => {
    setWeightDraftSources(sources.map((source) => ({ ...source })));
    setShowWeightModal(true);
  }, [sources]);

  const handleCloseWeightModal = useCallback(() => {
    setShowWeightModal(false);
    setWeightDraftSources([]);
  }, []);

  useEffect(() => {
    if (!showWeightModal) return;

    const isInsideAllowedScroll = (target: EventTarget | null) => {
      if (!(target instanceof Node)) return false;
      return !!target.parentElement?.closest('[data-weight-modal-scroll]');
    };

    const preventBackgroundScroll = (event: TouchEvent | WheelEvent) => {
      if (isInsideAllowedScroll(event.target)) return;
      event.preventDefault();
    };

    document.addEventListener('touchmove', preventBackgroundScroll, {
      passive: false,
    });
    document.addEventListener('wheel', preventBackgroundScroll, {
      passive: false,
    });

    return () => {
      document.removeEventListener(
        'touchmove',
        preventBackgroundScroll as EventListener
      );
      document.removeEventListener(
        'wheel',
        preventBackgroundScroll as EventListener
      );
    };
  }, [showWeightModal]);

  const handleWeightDraftChange = useCallback((key: string, weight: number) => {
    setWeightDraftSources((prev) =>
      prev.map((source) =>
        source.key === key ? { ...source, weight } : source
      )
    );
  }, []);

  const handleApplyRecommendedWeights = useCallback(() => {
    setWeightDraftSources((prev) => applyRecommendedWeights(prev));
  }, [applyRecommendedWeights]);

  const handleResetWeightDraft = useCallback(() => {
    setWeightDraftSources(sources.map((source) => ({ ...source })));
  }, [sources]);

  const handleWeightModalDragEnd = useCallback(
    (event: any) => {
      const { active, over } = event;
      if (!over || active.id === over.id) return;

      setWeightDraftSources((prev) => {
        const oldIndex = prev.findIndex((source) => source.key === active.id);
        const newIndex = prev.findIndex((source) => source.key === over.id);
        if (oldIndex === -1 || newIndex === -1) return prev;
        return applyRecommendedWeights(arrayMove(prev, oldIndex, newIndex));
      });
    },
    [applyRecommendedWeights]
  );

  const weightChanges = useMemo(() => {
    if (!showWeightModal) return 0;
    return weightDraftSources.filter((source, index) => {
      const current = sources[index];
      return (
        current?.key !== source.key ||
        (current.weight ?? 0) !== (source.weight ?? 0)
      );
    }).length;
  }, [showWeightModal, sources, weightDraftSources]);

  const weightListChanged = weightDraftSources.length !== sources.length;
  const cancelWeightEdit = () => {
    if (isLoading('saveWeightConfig')) return;
    if (weightChanges && !window.confirm('放弃未保存的权重与排序修改？'))
      return;
    handleCloseWeightModal();
  };

  const handleSaveWeightConfig = useCallback(() => {
    withLoading('saveWeightConfig', async () => {
      await callSourceApi({
        action: 'batch_update_weights',
        weights: weightDraftSources.map((source) => ({
          key: source.key,
          weight: source.weight ?? 0,
        })),
        order: weightDraftSources.map((source) => source.key),
      });
      setSources(weightDraftSources.map((source) => ({ ...source })));
      handleCloseWeightModal();
    }).catch(() => {
      reportAppError('batch_update_weights', '操作失败');
    });
  }, [callSourceApi, handleCloseWeightModal, weightDraftSources, withLoading]);

  // 有效性检测函数
  const handleValidateSources = async () => {
    if (!searchKeyword.trim()) {
      showAlert({
        type: 'warning',
        title: '请输入搜索关键词',
        message: '搜索关键词不能为空',
      });
      return;
    }

    await withLoading('validateSources', async () => {
      setIsValidating(true);
      setValidationResults([]); // 清空之前的结果
      setShowValidationModal(false); // 立即关闭弹窗

      // 初始化所有视频源为检测中状态
      const initialResults = sources.map((source) => ({
        key: source.key,
        name: source.name,
        status: 'validating' as const,
        message: '检测中...',
        resultCount: 0,
      }));
      setValidationResults(initialResults);

      try {
        // 使用EventSource接收流式数据
        const eventSource = new EventSource(
          `/api/admin/source/validate?q=${encodeURIComponent(
            searchKeyword.trim()
          )}`
        );

        let failed = 0;
        let empty = 0;
        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);

            switch (data.type) {
              case 'start':
                console.log(`开始检测 ${data.totalSources} 个视频源`);
                break;

              case 'source_result':
              case 'source_error':
                if (data.status === 'invalid') failed++;
                if (data.status === 'no_results') empty++;
                // 更新验证结果
                setValidationResults((prev) => {
                  const existing = prev.find((r) => r.key === data.source);
                  if (existing) {
                    return prev.map((r) =>
                      r.key === data.source
                        ? {
                            key: data.source,
                            name:
                              sources.find((s) => s.key === data.source)
                                ?.name || data.source,
                            status: data.status,
                            message:
                              data.status === 'valid'
                                ? '搜索正常'
                                : data.status === 'no_results'
                                  ? '无法搜索到结果'
                                  : '连接失败',
                            resultCount: data.status === 'valid' ? 1 : 0,
                          }
                        : r
                    );
                  } else {
                    return [
                      ...prev,
                      {
                        key: data.source,
                        name:
                          sources.find((s) => s.key === data.source)?.name ||
                          data.source,
                        status: data.status,
                        message:
                          data.status === 'valid'
                            ? '搜索正常'
                            : data.status === 'no_results'
                              ? '无法搜索到结果'
                              : '连接失败',
                        resultCount: data.status === 'valid' ? 1 : 0,
                      },
                    ];
                  }
                });
                break;

              case 'complete':
                onChecked({
                  time: Date.now(),
                  total: data.completedSources,
                  failed,
                  empty,
                });
                console.log(
                  `检测完成，共检测 ${data.completedSources} 个视频源`
                );
                eventSource.close();
                setIsValidating(false);
                break;
            }
          } catch (error) {
            reportAppError(error, '解析EventSource数据失败');
          }
        };

        eventSource.onerror = (error) => {
          reportAppError(error, 'EventSource错误');
          eventSource.close();
          setIsValidating(false);
          showAlert({
            type: 'error',
            title: '验证失败',
            message: '连接错误，请重试',
          });
        };

        // 设置超时，防止长时间等待
        setTimeout(() => {
          if (eventSource.readyState === EventSource.OPEN) {
            eventSource.close();
            setIsValidating(false);
            showAlert({
              type: 'warning',
              title: '验证超时',
              message: '检测超时，请重试',
            });
          }
        }, 60000); // 60秒超时
      } catch (error) {
        setIsValidating(false);
        showAlert({
          type: 'error',
          title: '验证失败',
          message: error instanceof Error ? error.message : '未知错误',
        });
        throw error;
      }
    });
  };

  // 获取有效性状态显示
  const getValidationStatus = (sourceKey: string) => {
    const result = validationResults.find((r) => r.key === sourceKey);
    if (!result) return null;

    switch (result.status) {
      case 'validating':
        return {
          text: '检测中',
          className:
            'bg-blue-100 dark:bg-blue-900/20 text-blue-800 dark:text-blue-300',
          icon: '⟳',
          message: result.message,
        };
      case 'valid':
        return {
          text: '有效',
          className:
            'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300',
          icon: '✓',
          message: result.message,
        };
      case 'no_results':
        return {
          text: '无法搜索',
          className:
            'bg-yellow-100 dark:bg-yellow-900/20 text-yellow-800 dark:text-yellow-300',
          icon: '⚠',
          message: result.message,
        };
      case 'invalid':
        return {
          text: '无效',
          className:
            'bg-red-100 dark:bg-red-900/20 text-red-800 dark:text-red-300',
          icon: '✗',
          message: result.message,
        };
      default:
        return null;
    }
  };

  const SourceRow = memo(({ source }: { source: DataSource }) => {
    return (
      <tr className='hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors'>
        <td className='px-2 py-4 text-center'>
          <input
            type='checkbox'
            aria-label={'选择 ' + source.name}
            checked={selectedSources.has(source.key)}
            onChange={(e) => handleSelectSource(source.key, e.target.checked)}
            className='w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-apex-accent dark:focus:ring-apex-accent dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600'
          />
        </td>
        <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100'>
          {source.name}
          <p className='text-xs text-apex-muted'>
            {source.from === 'config' ? '订阅管理' : '手动维护'}
            {config?.SpecialSourceApis?.includes(source.key) && ' · 特殊源'}
            {config?.ClientAdSourceApis?.includes(source.key) &&
              ' · 客户端去广告'}
          </p>
        </td>
        <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100'>
          {source.key}
        </td>
        <td className='px-6 py-4 text-sm text-gray-900 dark:text-gray-100'>
          <div className='apex-admin-url-cell' title={source.api}>
            {source.api}
          </div>
        </td>
        <td className='px-6 py-4 text-sm text-gray-900 dark:text-gray-100'>
          <div className='apex-admin-url-cell' title={source.detail || '-'}>
            {source.detail || '-'}
          </div>
        </td>
        <td className='px-6 py-4 whitespace-nowrap'>
          <span
            className={`px-2 py-1 text-xs rounded-full ${
              !source.disabled
                ? 'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300'
                : 'bg-red-100 dark:bg-red-900/20 text-red-800 dark:text-red-300'
            }`}
          >
            {!source.disabled ? '启用中' : '已禁用'}
          </span>
        </td>
        <td className='px-6 py-4 whitespace-nowrap text-center'>
          <AdminSwitch
            label={source.name + ' 代理模式'}
            checked={!!source.proxyMode}
            disabled={isLoading('toggleProxyMode_' + source.key)}
            onChange={() => handleToggleProxyMode(source.key)}
          />
        </td>
        <td className='px-6 py-4 whitespace-nowrap'>
          {(() => {
            const status = getValidationStatus(source.key);
            if (!status) {
              return (
                <span className='px-2 py-1 text-xs rounded-full bg-gray-100 dark:bg-gray-900/20 text-gray-600 dark:text-gray-400'>
                  未检测
                </span>
              );
            }
            return (
              <span
                className={`px-2 py-1 text-xs rounded-full ${status.className}`}
                title={status.message}
              >
                {status.icon} {status.text}
              </span>
            );
          })()}
        </td>
        <td className='px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2'>
          <ApexButton
            type='button'
            tone='surface'
            size='sm'
            pull={false}
            onClick={() => handleToggleEnable(source.key)}
            disabled={isLoading(`toggleSource_${source.key}`)}
            className={`${adminBtnTone.compact} ${
              !source.disabled ? adminBtnTone.warning : adminBtnTone.success
            }`}
          >
            {!source.disabled ? '禁用' : '启用'}
          </ApexButton>
          {source.from !== 'config' && (
            <>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                onClick={() => handleEditSource(source)}
                className={adminBtnTone.compact}
              >
                编辑
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                onClick={() => handleDelete(source.key)}
                disabled={isLoading(`deleteSource_${source.key}`)}
                className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
              >
                删除
              </ApexButton>
            </>
          )}
        </td>
      </tr>
    );
  });

  // 全选/取消全选
  const handleSelectAll = (checked: boolean) => {
    setSelectedSources(
      checked ? new Set(matchingSources.map((item) => item.key)) : new Set()
    );
  };

  // 单个选择
  const handleSelectSource = useCallback((key: string, checked: boolean) => {
    setSelectedSources((prev) => {
      const newSelected = new Set(prev);
      if (checked) {
        newSelected.add(key);
      } else {
        newSelected.delete(key);
      }
      return newSelected;
    });
  }, []);

  // 批量操作
  const handleBatchOperation = async (
    action: 'batch_enable' | 'batch_disable' | 'batch_delete'
  ) => {
    if (selectedSources.size === 0) {
      showAlert({
        type: 'warning',
        title: '请先选择要操作的视频源',
        message: '请选择至少一个视频源',
      });
      return;
    }

    const keys = Array.from(selectedSources);
    let confirmMessage = '';
    let actionName = '';

    switch (action) {
      case 'batch_enable':
        confirmMessage = `确定要启用选中的 ${keys.length} 个视频源吗？`;
        actionName = '批量启用';
        break;
      case 'batch_disable':
        confirmMessage = `确定要禁用选中的 ${keys.length} 个视频源吗？`;
        actionName = '批量禁用';
        break;
      case 'batch_delete':
        confirmMessage = `确定要删除选中的 ${keys.length} 个视频源吗？此操作不可恢复！`;
        actionName = '批量删除';
        break;
    }

    // 显示确认弹窗
    setConfirmModal({
      isOpen: true,
      title: '确认操作',
      message: confirmMessage,
      onConfirm: async () => {
        try {
          const result = await withLoading(`batchSource_${action}`, () =>
            callSourceApi({ action, keys })
          );

          // 根据操作类型和结果显示不同的消息
          if (
            action === 'batch_delete' &&
            result?.deleted !== undefined &&
            result?.skipped !== undefined
          ) {
            const { deleted, skipped } = result;
            if (skipped > 0) {
              showAlert({
                type: 'warning',
                title: '批量删除完成',
                message: `成功删除了 ${deleted} 个视频源，跳过了 ${skipped} 个配置文件中的源（不可删除）`,
                timer: 3000,
              });
            } else if (deleted > 0) {
              showAlert({
                type: 'success',
                title: '批量删除成功',
                message: `成功删除了 ${deleted} 个视频源`,
                timer: 2000,
              });
            } else {
              showAlert({
                type: 'warning',
                title: '无法删除',
                message: '所选视频源均为配置文件中的源，不可删除',
                timer: 3000,
              });
            }
          } else {
            showAlert({
              type: 'success',
              title: `${actionName}成功`,
              message: `${actionName}了 ${keys.length} 个视频源`,
              timer: 2000,
            });
          }

          // 重置选择状态
          setSelectedSources(new Set());
        } catch (err) {
          showAlert({
            type: 'error',
            title: `${actionName}失败`,
            message: err instanceof Error ? err.message : '操作失败',
          });
        }
        setConfirmModal({
          isOpen: false,
          title: '',
          message: '',
          onConfirm: () => {},
          onCancel: () => {},
        });
      },
      onCancel: () => {
        setConfirmModal({
          isOpen: false,
          title: '',
          message: '',
          onConfirm: () => {},
          onCancel: () => {},
        });
      },
    });
  };

  // 一键批量：不依赖勾选，直接对给定的 keys 走已有的 batch_enable / batch_disable
  const handleQuickBatch = (
    action: 'batch_enable' | 'batch_disable',
    keys: string[],
    actionName: string,
    emptyMessage: string
  ) => {
    const closeConfirm = () =>
      setConfirmModal({
        isOpen: false,
        title: '',
        message: '',
        onConfirm: () => {},
        onCancel: () => {},
      });

    if (keys.length === 0) {
      showAlert({
        type: 'warning',
        title: `没有需要${action === 'batch_enable' ? '启用' : '禁用'}的视频源`,
        message: emptyMessage,
      });
      return;
    }

    setConfirmModal({
      isOpen: true,
      title: '确认操作',
      message: `确定要${actionName}吗？共 ${keys.length} 个视频源。`,
      onConfirm: async () => {
        try {
          await withLoading(`batchSource_${action}`, () =>
            callSourceApi({ action, keys })
          );
          showAlert({
            type: 'success',
            title: `${actionName}成功`,
            message: `已处理 ${keys.length} 个视频源`,
            timer: 2000,
          });
          setSelectedSources(new Set());
        } catch (err) {
          showAlert({
            type: 'error',
            title: `${actionName}失败`,
            message: err instanceof Error ? err.message : '操作失败',
          });
        }
        closeConfirm();
      },
      onCancel: closeConfirm,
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
      {weightChanges > 0 && <span hidden data-admin-dirty='true' />}
      {/* 添加视频源表单 */}
      <div className='apex-admin-toolbar flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4'>
        <h4 className='shrink-0 whitespace-nowrap text-sm font-medium text-gray-700 dark:text-gray-300'>
          视频源列表
        </h4>
        <div className='flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-2'>
          {/* 批量操作按钮 - 移动端显示在下一行，PC端显示在左侧 */}
          {selectedSources.size > 0 && (
            <>
              <div className='flex flex-wrap items-center gap-3 order-2 sm:order-1'>
                <span className='text-sm text-gray-600 dark:text-gray-400'>
                  <span className='sm:hidden'>
                    已选 <AnimatedNumber value={selectedSources.size} />
                  </span>
                  <span className='hidden sm:inline'>
                    已选择 <AnimatedNumber value={selectedSources.size} />{' '}
                    个视频源
                  </span>
                </span>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={() => handleBatchOperation('batch_enable')}
                  disabled={isLoading('batchSource_batch_enable')}
                  className={adminBtnTone.success}
                >
                  {isLoading('batchSource_batch_enable')
                    ? '启用中...'
                    : '批量启用'}
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={() => handleBatchOperation('batch_disable')}
                  disabled={isLoading('batchSource_batch_disable')}
                  className={adminBtnTone.warning}
                >
                  {isLoading('batchSource_batch_disable')
                    ? '禁用中...'
                    : '批量禁用'}
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={() => handleBatchOperation('batch_delete')}
                  disabled={isLoading('batchSource_batch_delete')}
                  className={adminBtnTone.danger}
                >
                  {isLoading('batchSource_batch_delete')
                    ? '删除中...'
                    : '批量删除'}
                </ApexButton>
              </div>
              <div className='hidden sm:block w-px h-6 bg-gray-300 dark:bg-gray-600 order-2'></div>
            </>
          )}
          <div className='flex w-full min-w-0 flex-col gap-2 order-1 sm:order-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-2'>
            <div className='w-full min-w-0 sm:w-auto'>
              <div className='flex flex-wrap items-center justify-end gap-2'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  icon={
                    isValidating ? (
                      <Loader2
                        className='h-3.5 w-3.5 animate-spin'
                        aria-hidden='true'
                      />
                    ) : undefined
                  }
                  iconPosition='start'
                  onClick={() => setShowValidationModal(true)}
                  disabled={isValidating}
                >
                  {isValidating ? '检测中...' : '有效性检测'}
                </ApexButton>
                <ApexButton
                  type='button'
                  tone={showAddForm ? 'surface' : 'primary'}
                  size='sm'
                  pull={false}
                  onClick={() => setShowAddForm(!showAddForm)}
                >
                  {showAddForm ? '取消' : '添加视频源'}
                </ApexButton>
              </div>
            </div>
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
              value={newSource.name}
              onChange={(e) =>
                setNewSource((prev) => ({ ...prev, name: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
            <input
              type='text'
              placeholder='Key'
              value={newSource.key}
              onChange={(e) =>
                setNewSource((prev) => ({ ...prev, key: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
            <input
              type='text'
              placeholder='API 地址'
              value={newSource.api}
              onChange={(e) =>
                setNewSource((prev) => ({ ...prev, api: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
            <input
              type='text'
              placeholder='Detail 地址（选填）'
              value={newSource.detail}
              onChange={(e) =>
                setNewSource((prev) => ({ ...prev, detail: e.target.value }))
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
              onClick={handleAddSource}
              disabled={
                !newSource.name ||
                !newSource.key ||
                !newSource.api ||
                isLoading('addSource')
              }
              className='w-full sm:w-auto'
            >
              {isLoading('addSource') ? '添加中...' : '添加'}
            </ApexButton>
          </div>
        </div>
      )}

      {/* 编辑视频源表单 */}
      {editingSource && (
        <div
          data-admin-editor=''
          className='p-4 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700 space-y-4'
        >
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <h5 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
              编辑视频源: {editingSource.name}
            </h5>
            <button
              type='button'
              onClick={() => setEditingSource(null)}
              className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
              aria-label='关闭编辑'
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
                value={editingSource.name}
                onChange={(e) =>
                  setEditingSource((prev) =>
                    prev ? { ...prev, name: e.target.value } : null
                  )
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>
            <div>
              <label className='block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1'>
                Key（不可编辑）
              </label>
              <input
                type='text'
                value={editingSource.key}
                disabled
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400 cursor-not-allowed'
              />
            </div>
            <div>
              <label className='block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1'>
                API 地址
              </label>
              <input
                type='text'
                value={editingSource.api}
                onChange={(e) =>
                  setEditingSource((prev) =>
                    prev ? { ...prev, api: e.target.value } : null
                  )
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>
            <div>
              <label className='block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1'>
                Detail 地址（选填）
              </label>
              <input
                type='text'
                value={editingSource.detail || ''}
                onChange={(e) =>
                  setEditingSource((prev) =>
                    prev ? { ...prev, detail: e.target.value } : null
                  )
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>
          </div>
          <div className='flex justify-end gap-2'>
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              onClick={() => setEditingSource(null)}
            >
              取消
            </ApexButton>
            <ApexButton
              type='button'
              tone='primary'
              size='md'
              pull={false}
              icon={
                isLoading('updateSource') ? (
                  <Loader2
                    className='h-4 w-4 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={handleUpdateSource}
              disabled={
                !editingSource.name ||
                !editingSource.api ||
                isLoading('updateSource')
              }
            >
              {isLoading('updateSource') ? '保存中...' : '保存'}
            </ApexButton>
          </div>
        </div>
      )}

      <details className='apex-admin-config-group'>
        <summary className='cursor-pointer text-sm font-semibold'>
          更多操作 · 权重、特殊源、客户端去广告与批量维护
        </summary>
        <div className='space-y-3'>
          <div className='w-full min-w-0 sm:w-auto'>
            <div className='flex flex-wrap items-center justify-end gap-2'>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                icon={<Settings size={14} aria-hidden='true' />}
                iconPosition='start'
                onClick={openSpecialSourcesModal}
                title='批量选择哪些视频源属于特殊源'
              >
                <span className='inline-flex items-center gap-1.5'>
                  <span>特殊源设置</span>
                  {(config?.SpecialSourceApis?.length || 0) > 0 && (
                    <span className='rounded-full bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:bg-rose-900/30 dark:text-rose-300'>
                      <AdminPillCount
                        data={{ value: config?.SpecialSourceApis?.length || 0 }}
                      />
                    </span>
                  )}
                </span>
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                icon={<Settings size={14} aria-hidden='true' />}
                iconPosition='start'
                onClick={openWeightModal}
                title='拖动排序并批量生成推荐权重'
              >
                权重设置
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                icon={<Settings size={14} aria-hidden='true' />}
                iconPosition='start'
                onClick={openClientAdSourcesModal}
                title='选择在手机/电视客户端播放时自动去广告的视频源'
              >
                <span className='inline-flex items-center gap-1.5'>
                  <span>客户端去广告配置</span>
                  {(config?.ClientAdSourceApis?.length || 0) > 0 && (
                    <span className='rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'>
                      <AdminPillCount
                        data={{
                          value: config?.ClientAdSourceApis?.length || 0,
                        }}
                      />
                    </span>
                  )}
                </span>
              </ApexButton>
            </div>
          </div>
          <p className='text-right text-xs text-apex-muted'>
            下列操作针对全部符合条件的视频源，不受搜索和筛选限制。
          </p>
          <div className='flex flex-wrap justify-end gap-2'>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() =>
                handleQuickBatch(
                  'batch_enable',
                  disabledSourceKeys,
                  '启用全部源',
                  '所有视频源都已处于启用状态'
                )
              }
              disabled={isLoading('batchSource_batch_enable')}
              className={adminBtnTone.success}
              title='把所有已禁用的视频源一键启用'
            >
              <span className='inline-flex items-center gap-1.5'>
                <span>
                  {isLoading('batchSource_batch_enable')
                    ? '启用中...'
                    : '启用全部源'}
                </span>
                {disabledSourceKeys.length > 0 && (
                  <span className='rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold'>
                    <AdminPillCount
                      data={{ value: disabledSourceKeys.length }}
                    />
                  </span>
                )}
              </span>
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() =>
                handleQuickBatch(
                  'batch_disable',
                  invalidSourceKeys,
                  '禁用无效源',
                  '当前没有检测为无效的视频源，请先执行「有效性检测」'
                )
              }
              disabled={isValidating || isLoading('batchSource_batch_disable')}
              className={adminBtnTone.danger}
              title='禁用有效性检测中连接失败（无效）的视频源'
            >
              <span className='inline-flex items-center gap-1.5'>
                <span>禁用无效源</span>
                {invalidSourceKeys.length > 0 && (
                  <span className='rounded-full bg-red-500/15 px-1.5 py-0.5 text-[11px] font-semibold'>
                    <AdminPillCount
                      data={{ value: invalidSourceKeys.length }}
                    />
                  </span>
                )}
              </span>
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() =>
                handleQuickBatch(
                  'batch_disable',
                  noResultSourceKeys,
                  '禁用无法搜索源',
                  '当前没有检测为无法搜索的视频源，请先执行「有效性检测」'
                )
              }
              disabled={isValidating || isLoading('batchSource_batch_disable')}
              className={adminBtnTone.warning}
              title='禁用有效性检测中能连通但搜不到结果的视频源'
            >
              <span className='inline-flex items-center gap-1.5'>
                <span>禁用无法搜索源</span>
                {noResultSourceKeys.length > 0 && (
                  <span className='rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold'>
                    <AdminPillCount
                      data={{ value: noResultSourceKeys.length }}
                    />
                  </span>
                )}
              </span>
            </ApexButton>
          </div>
        </div>
      </details>
      <div className='flex flex-wrap items-center gap-3'>
        <input
          type='search'
          placeholder='搜索名称、Key 或 API 地址'
          aria-label='搜索视频源'
          value={sourceSearch}
          onChange={(event) => {
            setSourceSearch(event.target.value);
            setSelectedSources(new Set());
          }}
          className='min-w-0 flex-1 px-3 py-2 text-sm'
        />
        <select
          value={filter}
          aria-label='筛选视频源'
          className='px-3 py-2 text-sm'
          onChange={(event) => {
            setFilter(event.target.value);
            setSelectedSources(new Set());
          }}
        >
          <option value='all'>全部状态</option>
          <option value='enabled'>已启用</option>
          <option value='disabled'>已禁用</option>
          <option value='special'>特殊源</option>
          <option value='clientAd'>客户端去广告</option>
          <option value='invalid'>检测失败</option>
          <option value='no_results'>无搜索结果</option>
        </select>
        <span role='status' className='text-sm text-apex-muted'>
          {matchingSources.length} / {sources.length} 个源
        </span>
      </div>
      {/* 视频源表格 */}
      <div
        className='apex-admin-table-scroll border border-gray-200 dark:border-gray-700 rounded-lg max-h-[28rem] overflow-y-auto overflow-x-auto relative'
        data-table='source-list'
      >
        <table className='min-w-full divide-y divide-gray-200 dark:divide-gray-700'>
          <thead className='bg-gray-50 dark:bg-gray-900 sticky top-0 z-10'>
            <tr>
              <th className='w-12 px-2 py-3 text-center'>
                <input
                  type='checkbox'
                  aria-label='选择筛选结果中的全部视频源'
                  checked={selectAll}
                  onChange={(e) => handleSelectAll(e.target.checked)}
                  className='w-4 h-4 text-blue-600 bg-gray-100 border-gray-300 rounded focus:ring-apex-accent dark:focus:ring-apex-accent dark:ring-offset-gray-800 focus:ring-2 dark:bg-gray-700 dark:border-gray-600'
                />
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                名称
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                Key
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                API 地址
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                Detail 地址
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                状态
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                代理模式
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                有效性
              </th>
              <th className='px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                操作
              </th>
            </tr>
          </thead>
          <tbody className='divide-y divide-gray-200 dark:divide-gray-700'>
            {!matchingSources.length && (
              <tr>
                <td
                  colSpan={9}
                  className='p-6 text-center text-sm text-apex-muted'
                >
                  {sources.length
                    ? '没有符合筛选条件的视频源'
                    : '尚未添加视频源'}
                </td>
              </tr>
            )}
            {matchingSources.map((source) => (
              <SourceRow key={source.key} source={source} />
            ))}
          </tbody>
        </table>
      </div>

      {showSpecialSourcesModal &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
            onClick={closeSpecialSourcesModal}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in flex max-h-[min(84dvh,calc(100dvh-2rem))] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='shrink-0 flex items-start justify-between gap-4 border-b border-gray-200 px-6 py-5 dark:border-gray-700'>
                <div>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    特殊源设置
                  </h3>
                  <p className='mt-1 text-sm text-gray-600 dark:text-gray-400'>
                    选中的视频源对普通搜索完全隐藏，只在 /under 入口可用；/under
                    也不会出现普通源。开关状态见 /sp。
                  </p>
                </div>
                <button
                  type='button'
                  onClick={closeSpecialSourcesModal}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-2xl leading-none text-apex-muted transition-colors hover:text-apex-text hover:bg-apex-soft'
                  aria-label='关闭特殊源设置弹窗'
                >
                  ×
                </button>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto px-6 py-5'>
                <div className='mb-5 rounded-lg border border-rose-200 bg-rose-50 p-4 dark:border-rose-800 dark:bg-rose-900/20'>
                  <div className='text-sm font-medium text-rose-800 dark:text-rose-300'>
                    配置说明
                  </div>
                  <p className='mt-1 text-sm text-rose-700 dark:text-rose-400'>
                    这里维护的是特殊源列表，不是用户权限；TVBox、OrionTV、WebTV
                    始终不会使用这些特殊源。
                  </p>
                </div>

                <div className='grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3'>
                  {config?.SourceConfig?.map((source) => (
                    <label
                      key={source.key}
                      className='flex cursor-pointer items-center space-x-3 rounded-lg border border-gray-200 p-3 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-900/50'
                    >
                      <input
                        type='checkbox'
                        checked={specialSourceDraftApis.includes(source.key)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSpecialSourceDraftApis((prev) =>
                              prev.includes(source.key)
                                ? prev
                                : [...prev, source.key]
                            );
                          } else {
                            setSpecialSourceDraftApis((prev) =>
                              prev.filter((api) => api !== source.key)
                            );
                          }
                        }}
                        className='rounded border-gray-300 text-rose-600 focus:ring-rose-500 dark:border-gray-600 dark:bg-gray-700'
                      />
                      <div className='min-w-0 flex-1'>
                        <div className='truncate text-sm font-medium text-gray-900 dark:text-gray-100'>
                          {source.name}
                        </div>
                        <div className='truncate text-xs text-gray-500 dark:text-gray-400'>
                          {source.key}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className='flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-gray-50 px-6 py-4 dark:border-gray-700 dark:bg-gray-900/30'>
                <div className='flex flex-wrap gap-2'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => setSpecialSourceDraftApis([])}
                    className={adminBtnTone.compact}
                  >
                    全不选
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => {
                      const allApis =
                        config?.SourceConfig?.filter(
                          (source) => !source.disabled
                        ).map((source) => source.key) || [];
                      setSpecialSourceDraftApis(allApis);
                    }}
                    className={adminBtnTone.compact}
                  >
                    全选启用源
                  </ApexButton>
                </div>
                <div className='flex items-center gap-3'>
                  <span className='text-sm text-gray-600 dark:text-gray-400'>
                    已选择：
                    <span className='font-medium text-rose-600 dark:text-rose-400'>
                      <AnimatedNumber value={specialSourceDraftApis.length} />{' '}
                      个源
                    </span>
                  </span>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={closeSpecialSourcesModal}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='primary'
                    size='md'
                    pull={false}
                    icon={
                      isLoading('saveSpecialSources') ? (
                        <Loader2
                          className='h-4 w-4 animate-spin'
                          aria-hidden='true'
                        />
                      ) : undefined
                    }
                    iconPosition='start'
                    onClick={() => {
                      void Promise.resolve(handleSaveSpecialSources()).catch(
                        () => {}
                      );
                    }}
                    disabled={isLoading('saveSpecialSources')}
                  >
                    {isLoading('saveSpecialSources') ? '保存中...' : '保存'}
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {showClientAdSourcesModal &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
            onClick={closeClientAdSourcesModal}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in flex max-h-[min(84dvh,calc(100dvh-2rem))] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='shrink-0 flex items-start justify-between gap-4 border-b border-gray-200 px-6 py-5 dark:border-gray-700'>
                <div>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    客户端去广告配置
                  </h3>
                  <p className='mt-1 text-sm text-amber-500 dark:text-amber-400'>
                    ⚠️客户端已具备本地去广告功能，该功能可能在未来移除
                  </p>
                </div>
                <button
                  type='button'
                  onClick={closeClientAdSourcesModal}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-2xl leading-none text-apex-muted transition-colors hover:text-apex-text hover:bg-apex-soft'
                  aria-label='关闭客户端去广告配置弹窗'
                >
                  ×
                </button>
              </div>

              <div className='min-h-0 flex-1 overflow-y-auto px-6 py-5'>
                <div className='grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3'>
                  {config?.SourceConfig?.map((source) => (
                    <label
                      key={source.key}
                      className='flex cursor-pointer items-center space-x-3 rounded-lg border border-gray-200 p-3 transition-colors hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-900/50'
                    >
                      <input
                        type='checkbox'
                        checked={clientAdSourceDraftApis.includes(source.key)}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setClientAdSourceDraftApis((prev) =>
                              prev.includes(source.key)
                                ? prev
                                : [...prev, source.key]
                            );
                          } else {
                            setClientAdSourceDraftApis((prev) =>
                              prev.filter((api) => api !== source.key)
                            );
                          }
                        }}
                        className='rounded border-gray-300 text-amber-600 focus:ring-amber-500 dark:border-gray-600 dark:bg-gray-700'
                      />
                      <div className='min-w-0 flex-1'>
                        <div className='truncate text-sm font-medium text-gray-900 dark:text-gray-100'>
                          {source.name}
                        </div>
                        <div className='truncate text-xs text-gray-500 dark:text-gray-400'>
                          {source.key}
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div className='flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 bg-gray-50 px-6 py-4 dark:border-gray-700 dark:bg-gray-900/30'>
                <div className='flex flex-wrap gap-2'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => setClientAdSourceDraftApis([])}
                    className={adminBtnTone.compact}
                  >
                    全不选
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => {
                      const allApis =
                        config?.SourceConfig?.filter(
                          (source) => !source.disabled
                        ).map((source) => source.key) || [];
                      setClientAdSourceDraftApis(allApis);
                    }}
                    className={adminBtnTone.compact}
                  >
                    全选启用源
                  </ApexButton>
                </div>
                <div className='flex items-center gap-3'>
                  <span className='text-sm text-gray-600 dark:text-gray-400'>
                    已选择：
                    <span className='font-medium text-amber-600 dark:text-amber-400'>
                      <AnimatedNumber value={clientAdSourceDraftApis.length} />{' '}
                      个源
                    </span>
                  </span>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={closeClientAdSourcesModal}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='primary'
                    size='md'
                    pull={false}
                    icon={
                      isLoading('saveClientAdSources') ? (
                        <Loader2
                          className='h-4 w-4 animate-spin'
                          aria-hidden='true'
                        />
                      ) : undefined
                    }
                    iconPosition='start'
                    onClick={() => {
                      void Promise.resolve(handleSaveClientAdSources()).catch(
                        () => {}
                      );
                    }}
                    disabled={isLoading('saveClientAdSources')}
                  >
                    {isLoading('saveClientAdSources') ? '保存中...' : '保存'}
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {showWeightModal &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
            onClick={cancelWeightEdit}
            onTouchMove={(e) => {
              e.preventDefault();
            }}
            onWheel={(e) => {
              e.preventDefault();
            }}
            style={{
              touchAction: 'none',
            }}
          >
            <div
              className='apex-admin-dialog-shell ptv-modal-in ptv-dialog flex w-full max-w-6xl max-h-[min(90dvh,calc(100dvh-2rem))] flex-col overflow-hidden rounded-2xl border'
              onClick={(e) => e.stopPropagation()}
              onTouchMove={(e) => e.stopPropagation()}
              onWheel={(e) => e.stopPropagation()}
              style={{ touchAction: 'auto' }}
            >
              <div className='shrink-0 flex items-start justify-between gap-4 border-b border-gray-200 dark:border-gray-700 px-4 py-3.5 sm:px-6 sm:py-5'>
                <div>
                  <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                    视频源权重设置
                  </h3>
                  <p className='mt-1 text-sm text-apex-muted' role='status'>
                    {weightListChanged
                      ? '源列表已变化，请先恢复当前配置。'
                      : '已修改 ' +
                        weightChanges +
                        ' / ' +
                        sources.length +
                        ' 个视频源'}
                  </p>
                </div>
                <button
                  type='button'
                  onClick={cancelWeightEdit}
                  className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors text-2xl leading-none'
                  aria-label='关闭权重设置弹窗'
                >
                  ×
                </button>
              </div>

              <div
                className='flex-1 min-h-0 overflow-y-auto px-0 overscroll-contain'
                data-panel-content
                data-weight-modal-scroll
                onTouchMove={(e) => {
                  e.stopPropagation();
                }}
                onWheel={(e) => {
                  e.stopPropagation();
                }}
                style={{
                  touchAction: 'pan-y',
                  overscrollBehavior: 'contain',
                }}
              >
                <div className='flex flex-wrap items-center justify-between gap-3 px-6 py-4'>
                  <div className='text-sm text-gray-600 dark:text-gray-400'>
                    权重范围为 0–100。拖动排序会按新顺序重新分配 0–40
                    的推荐权重，越靠前权重越高。
                  </div>
                  <div className='flex flex-wrap items-center gap-2'>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={handleApplyRecommendedWeights}
                    >
                      按当前顺序应用推荐权重
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={handleResetWeightDraft}
                      disabled={!weightChanges && !weightListChanged}
                    >
                      恢复当前配置
                    </ApexButton>
                  </div>
                </div>

                <div className='px-4 pb-4 sm:px-6 sm:pb-6'>
                  <div className='overflow-x-auto rounded-xl border border-apex-line bg-apex-panel'>
                    <div className='grid min-w-[820px] grid-cols-[88px_minmax(0,1fr)_112px_112px_220px] gap-3 border-b border-apex-line bg-apex-soft/60 px-4 py-3 text-xs font-medium uppercase tracking-wide text-apex-muted'>
                      <div>排序</div>
                      <div>视频源</div>
                      <div>状态</div>
                      <div>推荐值</div>
                      <div>生效权重</div>
                    </div>
                    <div className='min-w-[820px] p-2'>
                      <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragEnd={handleWeightModalDragEnd}
                        autoScroll={false}
                        modifiers={[
                          restrictToVerticalAxis,
                          restrictToParentElement,
                        ]}
                      >
                        <SortableContext
                          items={weightDraftSources.map((source) => source.key)}
                          strategy={verticalListSortingStrategy}
                        >
                          <div className='space-y-2'>
                            {weightDraftSources.map((source, index) => {
                              return (
                                <WeightModalRow
                                  key={source.key}
                                  source={source}
                                  index={index}
                                  recommendedWeight={recommendedWeight(
                                    index,
                                    weightDraftSources.length
                                  )}
                                  onWeightChange={handleWeightDraftChange}
                                />
                              );
                            })}
                          </div>
                        </SortableContext>
                      </DndContext>
                    </div>
                  </div>
                </div>
              </div>

              <div className='shrink-0 flex items-center justify-end gap-3 border-t border-gray-200 dark:border-gray-700 px-6 py-4'>
                <div className='flex items-center gap-3'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={cancelWeightEdit}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='primary'
                    size='md'
                    pull={false}
                    icon={
                      isLoading('saveWeightConfig') ? (
                        <Loader2
                          className='h-4 w-4 animate-spin'
                          aria-hidden='true'
                        />
                      ) : undefined
                    }
                    iconPosition='start'
                    onClick={() => {
                      void Promise.resolve(handleSaveWeightConfig()).catch(
                        () => {}
                      );
                    }}
                    disabled={
                      !weightChanges ||
                      weightListChanged ||
                      isLoading('saveWeightConfig')
                    }
                  >
                    {isLoading('saveWeightConfig') ? '保存中...' : '保存'}
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* 有效性检测弹窗 */}
      {showValidationModal &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 flex items-center justify-center z-[10000] p-4'
            onClick={() => setShowValidationModal(false)}
          >
            <div
              className='ptv-modal-surface ptv-modal-in rounded-lg p-6 w-full max-w-md mx-4'
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className='text-lg font-medium text-gray-900 dark:text-gray-100 mb-4'>
                视频源有效性检测
              </h3>
              <p className='text-sm text-gray-600 dark:text-gray-400 mb-4'>
                请输入检测用的搜索关键词
              </p>
              <div className='space-y-4'>
                <input
                  type='text'
                  placeholder='请输入搜索关键词'
                  value={searchKeyword}
                  onChange={(e) => setSearchKeyword(e.target.value)}
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
                  onKeyPress={(e) =>
                    e.key === 'Enter' && handleValidateSources()
                  }
                />
                <div className='flex justify-end space-x-3'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={() => setShowValidationModal(false)}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='primary'
                    size='md'
                    pull={false}
                    onClick={() => {
                      void Promise.resolve(handleValidateSources()).catch(
                        () => {}
                      );
                    }}
                    disabled={!searchKeyword.trim()}
                  >
                    开始检测
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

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

      {/* 批量操作确认弹窗 */}
      {confirmModal.isOpen &&
        createPortal(
          <div
            className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10050] flex items-center justify-center p-4'
            onClick={confirmModal.onCancel}
          >
            <div
              className='ptv-modal-surface ptv-modal-in rounded-lg max-w-md w-full'
              onClick={(e) => e.stopPropagation()}
            >
              <div className='p-6'>
                <div className='flex flex-wrap items-center justify-between gap-3 mb-4'>
                  <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100'>
                    {confirmModal.title}
                  </h3>
                  <button
                    type='button'
                    aria-label='关闭'
                    onClick={confirmModal.onCancel}
                    className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
                  >
                    <svg
                      className='w-5 h-5'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M6 18L18 6M6 6l12 12'
                      />
                    </svg>
                  </button>
                </div>

                <div className='mb-6'>
                  <p className='text-sm text-gray-600 dark:text-gray-400'>
                    {confirmModal.message}
                  </p>
                </div>

                {/* 操作按钮 */}
                <div className='flex justify-end space-x-3'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={confirmModal.onCancel}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone={
                      confirmModal.message.includes('删除')
                        ? 'surface'
                        : 'primary'
                    }
                    size='md'
                    pull={false}
                    onClick={() => {
                      void Promise.resolve(confirmModal.onConfirm()).catch(
                        () => {}
                      );
                    }}
                    disabled={
                      isLoading('batchSource_batch_enable') ||
                      isLoading('batchSource_batch_disable') ||
                      isLoading('batchSource_batch_delete')
                    }
                    className={
                      confirmModal.message.includes('删除')
                        ? adminBtnTone.danger
                        : undefined
                    }
                  >
                    {isLoading('batchSource_batch_enable') ||
                    isLoading('batchSource_batch_disable') ||
                    isLoading('batchSource_batch_delete')
                      ? '操作中...'
                      : resolveAlertConfirmLabel(
                          confirmModal.title,
                          confirmModal.message
                        )}
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

// 可拖拽行封装 (dnd-kit)：必须定义在 CategoryConfig 外部，否则每次父组件渲染都会重挂载整行，
// 丢失 dnd-kit 落位动画和焦点
const CategoryDraggableRow = ({
  sorting,
  category,
  isLoading,
  onToggleEnable,
  onDelete,
}: {
  sorting: boolean;
  category: CustomCategory;
  isLoading: (key: string) => boolean;
  onToggleEnable: (query: string, type: 'movie' | 'tv') => void;
  onDelete: (query: string, type: 'movie' | 'tv') => void;
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: `${category.query}:${category.type}`,
    disabled: !sorting,
  });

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
            aria-label={'调整顺序 ' + category.name}
          >
            <GripVertical size={16} aria-hidden='true' />
          </button>
        )}
      </td>
      <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100'>
        {category.name || '-'}
        <small className='block text-apex-muted'>
          {category.from === 'config' ? '订阅管理' : '手动维护'}
        </small>
      </td>
      <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-900 dark:text-gray-100'>
        <span
          className={`px-2 py-1 text-xs rounded-full ${
            category.type === 'movie'
              ? 'bg-blue-100 dark:bg-blue-900/20 text-blue-800 dark:text-blue-300'
              : 'bg-apex-selected dark:bg-apex-selected/20 text-apex-accent-on-soft dark:text-apex-accent-on-soft'
          }`}
        >
          {category.type === 'movie' ? '电影' : '电视剧'}
        </span>
      </td>
      <td className='px-6 py-4 text-sm text-gray-900 dark:text-gray-100'>
        <div className='apex-admin-url-cell' title={category.query}>
          {category.query}
        </div>
      </td>
      <td className='px-6 py-4 whitespace-nowrap'>
        <span
          className={`px-2 py-1 text-xs rounded-full ${
            !category.disabled
              ? 'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-300'
              : 'bg-red-100 dark:bg-red-900/20 text-red-800 dark:text-red-300'
          }`}
        >
          {!category.disabled ? '启用中' : '已禁用'}
        </span>
      </td>
      <td className='px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2'>
        <ApexButton
          type='button'
          tone='surface'
          size='sm'
          pull={false}
          onClick={() => onToggleEnable(category.query, category.type)}
          disabled={isLoading(
            `toggleCategory_${category.query}_${category.type}`
          )}
          className={`${adminBtnTone.compact} ${
            !category.disabled ? adminBtnTone.warning : adminBtnTone.success
          }`}
        >
          {!category.disabled ? '禁用' : '启用'}
        </ApexButton>
        {category.from !== 'config' && (
          <ApexButton
            type='button'
            tone='surface'
            size='sm'
            pull={false}
            onClick={() => onDelete(category.query, category.type)}
            disabled={isLoading(
              `deleteCategory_${category.query}_${category.type}`
            )}
            className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
          >
            删除
          </ApexButton>
        )}
      </td>
    </tr>
  );
};

// 分类配置组件
export const CategoryConfig = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [orderChanged, setOrderChanged] = useState(false);
  const [sorting, setSorting] = useState(false);
  const [newCategory, setNewCategory] = useState<CustomCategory>({
    name: '',
    type: 'movie',
    query: '',
    disabled: false,
    from: 'config',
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
    if (config?.CustomCategories) {
      const latest = config.CustomCategories;
      setCategories((previous) =>
        orderChanged
          ? mergePendingOrder(
              previous,
              latest,
              (item) => `${item.query}:${item.type}`
            )
          : latest
      );
    }
  }, [config]);

  // 通用 API 请求
  const callCategoryApi = async (body: Record<string, any>) => {
    try {
      const resp = await fetch('/api/admin/category', {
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

  const handleToggleEnable = (query: string, type: 'movie' | 'tv') => {
    const target = categories.find((c) => c.query === query && c.type === type);
    if (!target) return;
    const action = target.disabled ? 'enable' : 'disable';
    withLoading(`toggleCategory_${query}_${type}`, () =>
      callCategoryApi({ action, query, type })
    ).catch(() => {
      reportAppError(type, '操作失败');
    });
  };

  const handleDelete = (query: string, type: 'movie' | 'tv') => {
    confirmAdminDelete(showAlert, hideAlert, {
      target:
        categories.find(
          (category) => category.query === query && category.type === type
        )?.name || query,
      onConfirm: () =>
        withLoading(`deleteCategory_${query}_${type}`, () =>
          callCategoryApi({ action: 'delete', query, type })
        ),
    });
  };

  const handleAddCategory = () => {
    if (!newCategory.name || !newCategory.query) return;
    withLoading('addCategory', async () => {
      await callCategoryApi({
        action: 'add',
        name: newCategory.name,
        type: newCategory.type,
        query: newCategory.query,
      });
      setNewCategory({
        name: '',
        type: 'movie',
        query: '',
        disabled: false,
        from: 'custom',
      });
      setShowAddForm(false);
    }).catch(() => {
      reportAppError(newCategory, '操作失败');
    });
  };

  const handleDragEnd = (event: any) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    if (!sorting || isLoading('saveCategoryOrder')) return;
    const oldIndex = categories.findIndex(
      (c) => `${c.query}:${c.type}` === active.id
    );
    const newIndex = categories.findIndex(
      (c) => `${c.query}:${c.type}` === over.id
    );
    if (oldIndex < 0 || newIndex < 0) return;
    setCategories((prev) => arrayMove(prev, oldIndex, newIndex));
    setOrderChanged(true);
  };

  const handleSaveOrder = () => {
    const order = categories.map((c) => `${c.query}:${c.type}`);
    withLoading('saveCategoryOrder', () =>
      callCategoryApi({ action: 'sort', order })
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
      {/* 添加分类表单 */}
      <div className='apex-admin-toolbar flex flex-wrap items-center justify-between gap-3'>
        <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
          自定义分类列表
        </h4>
        <ApexButton
          type='button'
          tone={showAddForm ? 'surface' : 'primary'}
          size='sm'
          pull={false}
          disabled={sorting}
          onClick={() => setShowAddForm(!showAddForm)}
        >
          {showAddForm ? '取消' : '添加分类'}
        </ApexButton>
      </div>

      {showAddForm && (
        <div
          data-admin-editor=''
          className='p-4 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700 space-y-4'
        >
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
            <input
              type='text'
              placeholder='分类名称'
              value={newCategory.name}
              onChange={(e) =>
                setNewCategory((prev) => ({ ...prev, name: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
            <select
              value={newCategory.type}
              onChange={(e) =>
                setNewCategory((prev) => ({
                  ...prev,
                  type: e.target.value as 'movie' | 'tv',
                }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            >
              <option value='movie'>电影</option>
              <option value='tv'>电视剧</option>
            </select>
            <input
              type='text'
              placeholder='搜索关键词'
              value={newCategory.query}
              onChange={(e) =>
                setNewCategory((prev) => ({ ...prev, query: e.target.value }))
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
              onClick={handleAddCategory}
              disabled={
                !newCategory.name ||
                !newCategory.query ||
                isLoading('addCategory')
              }
              className='w-full sm:w-auto'
            >
              {isLoading('addCategory') ? '添加中...' : '添加'}
            </ApexButton>
          </div>
        </div>
      )}

      <OrderToolbar
        label='分类'
        active={sorting}
        changed={orderChanged}
        blocked={showAddForm || categories.length < 2}
        busy={isLoading('saveCategoryOrder')}
        onSave={handleSaveOrder}
        onChange={(next) => {
          if (!next) {
            setCategories(config.CustomCategories || []);
            setOrderChanged(false);
          }
          setSorting(next);
        }}
      />
      {/* 分类表格 */}
      <div className='apex-admin-table-scroll border border-gray-200 dark:border-gray-700 rounded-lg max-h-[28rem] overflow-y-auto overflow-x-auto relative'>
        <table className='min-w-full divide-y divide-gray-200 dark:divide-gray-700'>
          <thead className='bg-gray-50 dark:bg-gray-900 sticky top-0 z-10'>
            <tr>
              <th
                className='w-10 px-2 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'
                aria-label='排序'
              />
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                分类名称
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                类型
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                搜索关键词
              </th>
              <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                状态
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
              items={categories.map((c) => `${c.query}:${c.type}`)}
              strategy={verticalListSortingStrategy}
            >
              <tbody className='divide-y divide-gray-200 dark:divide-gray-700'>
                {categories.map((category) => (
                  <CategoryDraggableRow
                    sorting={sorting && !isLoading('saveCategoryOrder')}
                    key={`${category.query}:${category.type}`}
                    category={category}
                    isLoading={isLoading}
                    onToggleEnable={handleToggleEnable}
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

export const VideoSourceScriptLab = () => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [scripts, setScripts] = useState<StandaloneSourceScript[]>([]);
  const [loadingScripts, setLoadingScripts] = useState(true);
  const [template, setTemplate] = useState('');
  const [selectedScriptId, setSelectedScriptId] = useState<string | null>(null);
  const [editor, setEditor] = useState<{
    id?: string;
    key: string;
    name: string;
    description: string;
    code: string;
    enabled: boolean;
    version?: string;
    updatedAt?: number;
  }>({
    key: '',
    name: '',
    description: '',
    code: '',
    enabled: true,
  });
  const [testHook, setTestHook] = useState<
    'getSources' | 'search' | 'recommend' | 'detail' | 'resolvePlayUrl'
  >('getSources');
  const [testPayload, setTestPayload] = useState(JSON.stringify({}, null, 2));
  const [testOutput, setTestOutput] = useState('');
  const [tested, setTested] = useState<{
    code: string;
    hook: string;
    payload: string;
    key: string;
    name: string;
    summary: string;
  } | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const initial = scripts.find((script) => script.id === selectedScriptId);
  const hasEdits =
    editor.name !== (initial?.name || '') ||
    editor.key !== (initial?.key || '') ||
    editor.description !== (initial?.description || '') ||
    editor.code !== (initial?.code ?? template);
  const mayReplaceDraft = () =>
    !hasEdits || window.confirm('当前脚本尚未保存，确定放弃本次修改？');
  const currentTest =
    tested &&
    tested.code === editor.code &&
    tested.name === editor.name &&
    tested.key === editor.key &&
    tested.payload === testPayload &&
    tested.hook === testHook;

  const applyEditorFromScript = (script: StandaloneSourceScript | null) => {
    if (!script) {
      setEditor({
        key: '',
        name: '',
        description: '',
        code: template,
        enabled: true,
      });
      setSelectedScriptId(null);
      return;
    }

    setEditor({
      id: script.id,
      key: script.key,
      name: script.name,
      description: script.description || '',
      code: script.code,
      enabled: script.enabled,
      version: script.version,
      updatedAt: script.updatedAt,
    });
    setSelectedScriptId(script.id);
  };

  const loadScripts = async (preferId?: string | null) => {
    setLoadingScripts(true);
    setTestOutput('');
    setTested(null);
    try {
      const response = await fetch('/api/admin/source-script', {
        cache: 'no-store',
      });
      const data = await readJsonResponse<any>(response, '管理设置');
      if (!response.ok) {
        throw new Error(data.error || '加载脚本失败');
      }

      const nextScripts = (data.items || []) as StandaloneSourceScript[];
      setScripts(nextScripts);
      setTemplate(data.template || '');

      const targetId =
        preferId !== undefined
          ? preferId
          : selectedScriptId || nextScripts[0]?.id || null;

      const selected = nextScripts.find((item) => item.id === targetId) || null;
      if (selected) {
        applyEditorFromScript(selected);
      } else {
        setEditor({
          key: '',
          name: '',
          description: '',
          code: data.template || '',
          enabled: true,
        });
        setSelectedScriptId(null);
      }
    } catch (error) {
      showError(
        error instanceof Error ? error.message : '加载脚本失败',
        showAlert
      );
    } finally {
      setLoadingScripts(false);
    }
  };

  useEffect(() => {
    loadScripts();
  }, []);

  const handleCreateNew = () => {
    if (!mayReplaceDraft()) return;
    setSelectedScriptId(null);
    setEditor({
      key: '',
      name: '',
      description: '',
      code: template,
      enabled: true,
    });
    setTestOutput('');
    setTested(null);
  };

  const handleExportCurrent = () => {
    if (!editor.key || !editor.name || !editor.code) {
      showError('当前没有可导出的脚本', showAlert);
      return;
    }

    const payload = {
      key: editor.key,
      name: editor.name,
      description: editor.description,
      code: editor.code,
      enabled: editor.enabled,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${editor.key}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw);
      const items = Array.isArray(parsed) ? parsed : [parsed];

      await withLoading('importSourceScript', async () => {
        const response = await fetch('/api/admin/source-script', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'import',
            items,
          }),
        });

        const data = await readJsonResponse<any>(response, '管理设置');
        if (!response.ok) {
          throw new Error(data.error || '导入失败');
        }

        showSuccess(`已导入 ${data.items?.length || 0} 个脚本`, showAlert);
        await loadScripts(data.items?.[0]?.id || null);
      });
    } catch (error) {
      showError(error instanceof Error ? error.message : '导入失败', showAlert);
    } finally {
      event.target.value = '';
    }
  };

  const handleSave = async () => {
    if (!editor.key || !editor.name || !editor.code) {
      showError('请填写脚本 Key、名称和代码', showAlert);
      return;
    }

    await withLoading('saveSourceScript', async () => {
      const response = await fetch('/api/admin/source-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          id: editor.id,
          key: editor.key,
          name: editor.name,
          description: editor.description,
          code: editor.code,
          enabled: editor.enabled,
        }),
      });
      const data = await readJsonResponse<any>(response, '管理设置');
      if (!response.ok) {
        throw new Error(data.error || '保存失败');
      }

      showSuccess('脚本已保存', showAlert);
      await loadScripts(data.item?.id || editor.id || null);
      window.dispatchEvent(new Event('apex-admin-saved'));
    }).catch((error) => {
      showError(error instanceof Error ? error.message : '保存失败', showAlert);
    });
  };

  const handleDelete = async () => {
    if (!editor.id) {
      handleCreateNew();
      return;
    }

    showAlert({
      type: 'warning',
      title: '删除脚本',
      message: `确定要删除脚本 "${editor.name}" 吗？`,
      showConfirm: true,
      onConfirm: async () => {
        hideAlert();
        await withLoading('deleteSourceScript', async () => {
          const response = await fetch('/api/admin/source-script', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'delete',
              id: editor.id,
            }),
          });
          const data = await readJsonResponse<any>(response, '管理设置');
          if (!response.ok) {
            throw new Error(data.error || '删除失败');
          }
          showSuccess('脚本已删除', showAlert);
          await loadScripts(null);
        }).catch((error) => {
          showError(
            error instanceof Error ? error.message : '删除失败',
            showAlert
          );
        });
      },
    });
  };

  const handleToggleEnabled = async (id: string) => {
    await withLoading(`toggleSourceScript_${id}`, async () => {
      const response = await fetch('/api/admin/source-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'toggle_enabled',
          id,
        }),
      });
      const data = await readJsonResponse<any>(response, '管理设置');
      if (!response.ok) {
        throw new Error(data.error || '更新失败');
      }
      await loadScripts(id);
    }).catch((error) => {
      showError(error instanceof Error ? error.message : '更新失败', showAlert);
    });
  };

  const handleTest = async () => {
    let payload = {};
    try {
      payload = testPayload.trim() ? JSON.parse(testPayload) : {};
    } catch {
      showError('测试输入必须是合法 JSON', showAlert);
      return;
    }

    setTested(null);
    setTestOutput('');
    await withLoading('testSourceScript', async () => {
      const response = await fetch('/api/admin/source-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test',
          key: editor.key || 'test-script',
          name: editor.name || '测试脚本',
          code: editor.code,
          hook: testHook,
          payload,
        }),
      });
      const data = await readJsonResponse<any>(response, '管理设置');
      setTestOutput(JSON.stringify(data, null, 2));
      if (!response.ok) {
        throw new Error(data.error || data.message || '测试失败');
      }
      const children =
        testHook === 'getSources' && Array.isArray(data.result)
          ? data.result
              .map(
                (item: { id?: string; name?: string } | null) =>
                  item?.name || item?.id
              )
              .filter(Boolean)
          : [];
      setTested({
        code: editor.code,
        hook: testHook,
        payload: testPayload,
        name: editor.name,
        key: editor.key,
        summary: children.length
          ? '返回子源 · ' + children.join('、')
          : testHook + ' 测试通过',
      });
      showSuccess('测试执行完成', showAlert);
    }).catch((error) => {
      showError(error instanceof Error ? error.message : '测试失败', showAlert);
    });
  };

  useEffect(() => {
    setTestPayload(
      testHook === 'getSources'
        ? JSON.stringify({}, null, 2)
        : testHook === 'search'
          ? JSON.stringify(
              { keyword: '凡人修仙传', page: 1, sourceId: 'main' },
              null,
              2
            )
          : testHook === 'recommend'
            ? JSON.stringify({ page: 1 }, null, 2)
            : testHook === 'detail'
              ? JSON.stringify({ id: 'demo-id', sourceId: 'main' }, null, 2)
              : JSON.stringify(
                  {
                    sourceId: 'main',
                    playUrl: 'https://example.com/video.m3u8',
                    episodeIndex: 0,
                  },
                  null,
                  2
                )
    );
  }, [testHook]);

  return (
    <div className='apex-admin-fields space-y-6'>
      <div className='apex-admin-script-workspace'>
        <div className='apex-admin-script-list space-y-4'>
          <div className='apex-admin-toolbar flex flex-wrap items-center justify-between gap-3'>
            <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300'>
              脚本列表
            </h4>
            <div className='flex items-center gap-2'>
              <input
                ref={importInputRef}
                type='file'
                accept='application/json,.json'
                onChange={handleImportFile}
                className='hidden'
              />
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                onClick={() => {
                  if (mayReplaceDraft()) importInputRef.current?.click();
                }}
                disabled={isLoading('importSourceScript')}
                className={adminBtnTone.compact}
              >
                导入
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                onClick={() => {
                  if (!mayReplaceDraft()) return;
                  void Promise.resolve(loadScripts(selectedScriptId)).catch(
                    () => {}
                  );
                }}
                disabled={loadingScripts}
                className={adminBtnTone.compact}
              >
                刷新
              </ApexButton>
              <ApexButton
                type='button'
                tone='primary'
                size='sm'
                pull={false}
                onClick={handleCreateNew}
                className={adminBtnTone.compact}
              >
                新建
              </ApexButton>
            </div>
          </div>

          <div className='space-y-3 max-h-[38rem] overflow-y-auto pr-1'>
            {loadingScripts ? (
              <div className='text-sm text-gray-500 dark:text-gray-400'>
                加载中...
              </div>
            ) : scripts.length === 0 ? (
              <div className='p-4 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 text-sm text-gray-500 dark:text-gray-400'>
                还没有脚本，点右上角新建一个。
              </div>
            ) : (
              scripts.map((script) => (
                <div
                  key={script.id}
                  role='button'
                  tabIndex={0}
                  onClick={() => {
                    if (!mayReplaceDraft()) return;
                    setTested(null);
                    applyEditorFromScript(script);
                    setTestOutput('');
                  }}
                  onKeyDown={(e) => {
                    if (
                      e.target === e.currentTarget &&
                      (e.key === 'Enter' || e.key === ' ')
                    ) {
                      e.preventDefault();
                      if (!mayReplaceDraft()) return;
                      setTested(null);
                      applyEditorFromScript(script);
                      setTestOutput('');
                    }
                  }}
                  className={`w-full cursor-pointer text-left p-4 rounded-xl border transition-colors ${
                    selectedScriptId === script.id
                      ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20'
                      : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900'
                  }`}
                >
                  <div className='flex items-center justify-between gap-3'>
                    <div className='min-w-0'>
                      <div className='font-medium text-gray-900 dark:text-gray-100 truncate'>
                        {script.name}
                      </div>
                      <div className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                        {script.key} · {script.version || '未标记版本'}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-1 text-xs rounded-full ${
                        script.enabled
                          ? 'bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-300'
                          : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
                      }`}
                    >
                      {script.enabled ? '启用' : '停用'}
                    </span>
                  </div>
                  <div className='mt-3 flex items-center justify-between text-xs text-gray-500 dark:text-gray-400'>
                    <span>
                      {new Date(script.updatedAt).toLocaleString('zh-CN')}
                    </span>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!mayReplaceDraft()) return;
                        void Promise.resolve(
                          handleToggleEnabled(script.id)
                        ).catch(() => {});
                      }}
                      disabled={isLoading(`toggleSourceScript_${script.id}`)}
                      className={`${adminBtnTone.compact} ${
                        script.enabled
                          ? adminBtnTone.warning
                          : adminBtnTone.success
                      }`}
                    >
                      {script.enabled ? '停用' : '启用'}
                    </ApexButton>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div
          className='apex-admin-script-editor space-y-6'
          data-admin-dirty={hasEdits}
        >
          <div className='flex flex-wrap items-center justify-between gap-2 text-sm text-apex-muted'>
            <span>
              {hasEdits ? '有未保存的修改' : initial ? '已保存' : '新建脚本'}
            </span>
            <span role='status' className='break-all'>
              {isLoading('testSourceScript')
                ? '测试中…'
                : currentTest
                  ? tested?.summary
                  : tested
                    ? '脚本或参数已变化，请重新测试'
                    : testOutput
                      ? '测试失败，请查看输出'
                      : '选择 getSources 测试可查看子源'}
            </span>
          </div>
          <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
            <input
              type='text'
              placeholder='脚本名称'
              value={editor.name}
              onChange={(e) =>
                setEditor((prev) => ({ ...prev, name: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
            <input
              type='text'
              placeholder='脚本 Key'
              value={editor.key}
              onChange={(e) =>
                setEditor((prev) => ({ ...prev, key: e.target.value }))
              }
              className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
          </div>

          <textarea
            placeholder='脚本描述（可选）'
            value={editor.description}
            onChange={(e) =>
              setEditor((prev) => ({ ...prev, description: e.target.value }))
            }
            rows={2}
            className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
          />

          <div>
            <div className='flex items-center justify-between mb-2'>
              <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                脚本代码
              </label>
              <div className='text-xs text-gray-500 dark:text-gray-400'>
                {editor.version ? `当前版本: ${editor.version}` : '未保存'}
              </div>
            </div>
            <textarea
              value={editor.code}
              onChange={(e) =>
                setEditor((prev) => ({ ...prev, code: e.target.value }))
              }
              rows={24}
              spellCheck={false}
              className='apex-admin-code w-full px-3 py-3 font-mono text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-950 text-gray-100'
            />
          </div>

          <div className='flex flex-wrap items-center gap-3'>
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              icon={
                isLoading('testSourceScript') ? (
                  <Loader2
                    className='h-4 w-4 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={() => {
                void Promise.resolve(handleTest()).catch(() => {});
              }}
              disabled={isLoading('testSourceScript')}
            >
              {isLoading('testSourceScript') ? '测试中...' : '运行测试'}
            </ApexButton>
            <ApexButton
              type='button'
              tone='primary'
              size='md'
              pull={false}
              icon={
                isLoading('saveSourceScript') ? (
                  <Loader2
                    className='h-4 w-4 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={() => handleSave().catch(() => {})}
              disabled={isLoading('saveSourceScript')}
            >
              {isLoading('saveSourceScript') ? '保存中...' : '保存脚本'}
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              onClick={handleExportCurrent}
            >
              导出当前脚本
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              onClick={handleDelete}
              className={adminBtnTone.danger}
            >
              {editor.id ? '删除脚本' : '清空编辑器'}
            </ApexButton>
          </div>

          <div className='apex-admin-script-io'>
            <div className='space-y-3'>
              <div className='flex items-center gap-3'>
                <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                  测试 Hook
                </label>
                <select
                  value={testHook}
                  onChange={(e) =>
                    setTestHook(
                      e.target.value as
                        | 'getSources'
                        | 'search'
                        | 'recommend'
                        | 'detail'
                        | 'resolvePlayUrl'
                    )
                  }
                  className='px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
                >
                  <option value='getSources'>getSources</option>
                  <option value='search'>search</option>
                  <option value='recommend'>recommend</option>
                  <option value='detail'>detail</option>
                  <option value='resolvePlayUrl'>resolvePlayUrl</option>
                </select>
              </div>
              <p className='text-xs text-gray-500 dark:text-gray-400'>
                现在脚本可以自己管理多个源，测试入参可传 `sourceId`。
              </p>
              <textarea
                value={testPayload}
                onChange={(e) => setTestPayload(e.target.value)}
                rows={10}
                spellCheck={false}
                className='w-full px-3 py-3 font-mono text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>

            <div className='space-y-3'>
              <div className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                测试输出
              </div>
              <pre className='w-full min-h-[16rem] whitespace-pre-wrap break-all px-3 py-3 text-xs border border-gray-300 dark:border-gray-600 rounded-lg bg-gray-950 text-gray-100 overflow-auto'>
                {testOutput || '运行测试后会显示结果、日志和错误信息'}
              </pre>
            </div>
          </div>
        </div>
      </div>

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
