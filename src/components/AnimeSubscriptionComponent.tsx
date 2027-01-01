/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import { AlertCircle, FlaskConical, Loader2, Plus, RefreshCw, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { AdminSwitch as Switch } from '@/app/admin/AdminControls';
import OpenListPathInput from '@/components/OpenListPathInput';
import { ApexButton } from '@/components/ui/ApexButton';
import {
  buildFilterTextFromRecognition,
  type FansubRecognition,
  type FansubRecognizeResult,
  type FansubVariant,
} from '@/lib/anime-fansub-recognize';
import {
  ANIME_EXCLUDE_PRESETS,
  ANIME_FANSUB_PRESETS,
  applyExcludeSingleSelect,
  applyFansubSingleSelect,
  isExcludePresetActive,
  isFansubPresetActive,
  type AnimeExcludePreset,
  type AnimeFansubPreset,
} from '@/lib/anime-filter-presets';
import { AdminConfig } from '@/lib/admin.types';
import { getOpenListSources, MAIN_SOURCE_NAME } from '@/lib/openlist-sources';
import {
  AnimeSubscription,
  AnimeSubscriptionDownloadTool,
  EpisodeTestResult,
} from '@/types/anime-subscription';

interface AnimeSubscriptionComponentProps {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}

const downloadToolOptions: Array<{ value: AnimeSubscriptionDownloadTool; label: string }> = [
  { value: 'aria2', label: 'aria2' },
  { value: 'qBittorrent', label: 'qBittorrent' },
  { value: 'Transmission', label: 'Transmission' },
];

// AlertModal 组件
interface AlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message?: string;
  confirmText?: string;
  onConfirm?: () => void;
  showConfirm?: boolean;
}

const AlertModal = ({
  isOpen,
  onClose,
  type,
  title,
  message,
  confirmText = '确定',
  onConfirm,
  showConfirm = false,
}: AlertModalProps) => {
  // 关闭时延迟 160ms 卸载，让退出动画（ptv-modal-out / ptv-scrim-out）播完
  const [mounted, setMounted] = useState(isOpen);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      return undefined;
    }
    const timer = window.setTimeout(() => setMounted(false), 160);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !mounted) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (previous?.isConnected) previous.focus();
    };
  }, [isOpen, mounted]);

  if (!mounted) return null;
  const closing = !isOpen;

  const icons = {
    success: <AlertCircle className="w-12 h-12 text-green-500" />,
    error: <AlertCircle className="w-12 h-12 text-red-500" />,
    warning: <AlertCircle className="w-12 h-12 text-yellow-500" />,
    info: <AlertCircle className="w-12 h-12 text-blue-500" />,
  };

  return createPortal(
    <div
      className={`apex-admin-overlay fixed inset-0 z-[9999] flex items-center justify-center ${
        closing ? 'pointer-events-none' : ''
      }`}
    >
      <div
        className={`absolute inset-0 ptv-modal-scrim ${
          closing ? 'ptv-scrim-out' : 'ptv-scrim-in'
        }`}
        onClick={onClose}
      />
      <div
        ref={dialogRef}
        role={showConfirm && onConfirm ? 'alertdialog' : 'dialog'}
        aria-modal='true'
        aria-label={title || '提示'}
        className={`ptv-dialog apex-admin-feedback relative rounded-lg max-w-md w-full mx-4 p-6 ${
          closing ? 'ptv-modal-out' : 'ptv-modal-in'
        }`}
      >
        <div className="flex flex-col items-center text-center">
          {icons[type]}
          <h3 className="mt-4 text-lg font-semibold text-gray-900 dark:text-white">
            {title}
          </h3>
          {message && (
            <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
              {message}
            </p>
          )}

          <div className="flex justify-center gap-3 mt-6">
            {showConfirm && onConfirm ? (
              <>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={onClose}
                >
                  取消
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  onClick={() => {
                    onConfirm();
                    onClose();
                  }}
                >
                  {confirmText}
                </ApexButton>
              </>
            ) : (
              <ApexButton
                type='button'
                tone='primary'
                size='md'
                pull={false}
                onClick={onClose}
              >
                {confirmText}
              </ApexButton>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default function AnimeSubscriptionComponent({
  config,
  refreshConfig,
}: AnimeSubscriptionComponentProps) {
  const [enabled, setEnabled] = useState(false);
  const [downloadTool, setDownloadTool] = useState<AnimeSubscriptionDownloadTool>('aria2');
  const [subscriptions, setSubscriptions] = useState<AnimeSubscription[]>([]);
  const [loading, setLoading] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingSubscription, setEditingSubscription] = useState<AnimeSubscription | null>(null);
  const [reports, setReports] = useState<Record<string, string>>({});
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [recognizing, setRecognizing] = useState(false);
  const [recognizeError, setRecognizeError] = useState('');
  const [recognition, setRecognition] = useState<FansubRecognizeResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState('');
  const [testResult, setTestResult] = useState<EpisodeTestResult | null>(null);
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    type: 'success' | 'error' | 'warning' | 'info';
    title: string;
    message?: string;
    confirmText?: string;
    onConfirm?: () => void;
    showConfirm?: boolean;
  }>({
    isOpen: false,
    type: 'success',
    title: '',
  });

  const showAlert = (config: Omit<typeof alertModal, 'isOpen'>) => {
    setAlertModal({ ...config, isOpen: true });
  };

  const hideAlert = () => {
    setAlertModal(prev => ({ ...prev, isOpen: false }));
  };

  // 表单状态
  const [formData, setFormData] = useState({
    title: '',
    filterText: '',
    excludeText: '',
    source: 'mikan' as 'acgrip' | 'mikan' | 'dmhy' | 'nyaa',
    lastEpisode: 0,
    enabled: true,
    onePerEpisode: false,
    refillMissingEpisodes: false,
    episodeRegex: '',
    downloadPath: '',
  });

  // 可选的 OpenList 源名（主源在前），供「覆盖路径」选源
  const sourceNames = useMemo(() => {
    const names = getOpenListSources(config).map((item) => item.name);
    return names.length ? names : [MAIN_SOURCE_NAME];
  }, [config]);

  // 加载配置
  useEffect(() => {
    if (config?.AnimeSubscriptionConfig) {
      setEnabled(config.AnimeSubscriptionConfig.Enabled || false);
      setDownloadTool(config.AnimeSubscriptionConfig.DownloadTool || 'aria2');
      setSubscriptions(config.AnimeSubscriptionConfig.Subscriptions || []);
    }
  }, [config]);

  // 重置表单
  const resetForm = () => {
    setFormData({
      title: '',
      filterText: '',
      excludeText: '',
      source: 'mikan',
      lastEpisode: 0,
      enabled: true,
      onePerEpisode: false,
      refillMissingEpisodes: false,
      episodeRegex: '',
      downloadPath: '',
    });
    setEditingSubscription(null);
    setShowAddForm(false);
    setRecognizeError('');
    setRecognition(null);
    setTestError('');
    setTestResult(null);
  };

  // 切换启用状态
  const handleToggleEnabled = async (newEnabled: boolean) => {
    try {
      setLoading(true);
      const response = await fetch('/api/admin/anime-subscription/toggle', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: newEnabled, downloadTool }),
      });

      if (!response.ok) {
        throw new Error('切换状态失败');
      }

      setEnabled(newEnabled);
      await refreshConfig();
    } catch (error) {
      showAlert({
        type: 'error',
        title: '切换状态失败',
        message: error instanceof Error ? error.message : '切换状态失败',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadToolChange = async (newDownloadTool: AnimeSubscriptionDownloadTool) => {
    const previousDownloadTool = downloadTool;
    setDownloadTool(newDownloadTool);

    try {
      setLoading(true);
      const response = await fetch('/api/admin/anime-subscription/toggle', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled, downloadTool: newDownloadTool }),
      });

      if (!response.ok) {
        throw new Error('保存下载方式失败');
      }

      await refreshConfig();
    } catch (error) {
      setDownloadTool(previousDownloadTool);
      showAlert({
        type: 'error',
        title: '保存失败',
        message: error instanceof Error ? error.message : '保存下载方式失败',
      });
    } finally {
      setLoading(false);
    }
  };

  // 开始添加
  const handleAdd = () => {
    resetForm();
    setShowAddForm(true);
  };

  // 开始编辑
  const handleEdit = (sub: AnimeSubscription) => {
    setFormData({
      title: sub.title,
      filterText: sub.filterText,
      excludeText: sub.excludeText || '',
      source: sub.source,
      lastEpisode: sub.lastEpisode,
      enabled: sub.enabled,
      onePerEpisode: Boolean(sub.onePerEpisode),
      refillMissingEpisodes: Boolean(sub.refillMissingEpisodes),
      episodeRegex: sub.episodeRegex || '',
      downloadPath: sub.downloadPath || '',
    });
    setRecognizeError('');
    setRecognition(null);
    setTestError('');
    setTestResult(null);
    setEditingSubscription(sub);
    setShowAddForm(false);
  };

  const handleFansubSelect = (preset: AnimeFansubPreset) => {
    setFormData((prev) => ({
      ...prev,
      filterText: applyFansubSingleSelect(prev.filterText, preset),
    }));
  };

  const handleExcludeSelect = (preset: AnimeExcludePreset) => {
    setFormData((prev) => ({
      ...prev,
      excludeText: applyExcludeSingleSelect(prev.excludeText, preset),
    }));
  };

  /** 智能识别：按番剧名在当前源搜一次，对结果做字幕组 × 字幕形态分组 */
  const handleRecognize = async () => {
    const keyword = formData.title.trim();
    if (!keyword) {
      setRecognizeError('请先填写番剧名称');
      return;
    }
    try {
      setRecognizing(true);
      setRecognizeError('');
      const res = await fetch('/api/admin/anime-subscription/recognize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: keyword, source: formData.source }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '智能识别失败');
      }
      const data: FansubRecognizeResult = await res.json();
      setRecognition(data);
    } catch (error) {
      setRecognition(null);
      setRecognizeError(error instanceof Error ? error.message : '智能识别失败');
    } finally {
      setRecognizing(false);
    }
  };

  /** 点击识别结果：将「字幕组&字幕形态」写入过滤关键词（替换） */
  const applyRecognition = (fansub: FansubRecognition, variant: FansubVariant) => {
    setFormData((prev) => ({
      ...prev,
      filterText: buildFilterTextFromRecognition(fansub.fansubFilter, variant.filter),
    }));
  };

  /** 校验自定义集数正则（客户端快速反馈） */
  const checkEpisodeRegex = (regex: string): string | null => {
    const trimmed = regex.trim();
    if (!trimmed) return null;
    try {
      // eslint-disable-next-line no-new
      new RegExp(trimmed);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : '正则无效';
    }
  };

  /** 测试：按当前表单实际搜索一次，展示关键词命中与集数提取结果 */
  const handleTest = async () => {
    const keyword = formData.title.trim();
    if (!keyword) {
      setTestError('请先填写番剧名称');
      return;
    }
    if (!formData.filterText.trim()) {
      setTestError('请先填写过滤关键词');
      return;
    }
    const regexError = checkEpisodeRegex(formData.episodeRegex);
    if (regexError) {
      setTestError(`集数正则无效: ${regexError}`);
      return;
    }
    try {
      setTesting(true);
      setTestError('');
      const res = await fetch('/api/admin/anime-subscription/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: keyword,
          filterText: formData.filterText.trim(),
          excludeText: formData.excludeText.trim(),
          source: formData.source,
          episodeRegex: formData.episodeRegex.trim(),
          lastEpisode: formData.lastEpisode,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || '测试失败');
      }
      const data: EpisodeTestResult = await res.json();
      setTestResult(data);
    } catch (error) {
      setTestResult(null);
      setTestError(error instanceof Error ? error.message : '测试失败');
    } finally {
      setTesting(false);
    }
  };

  const chipClass = (active: boolean) =>
    `px-2 py-0.5 text-xs rounded-full border transition-colors ${
      active
        ? 'bg-apex-action text-apex-action-ink border-transparent'
        : 'bg-gray-50 dark:bg-gray-700/50 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-600 hover:border-apex-accent hover:text-apex-accent'
    }`;

  // 保存订阅
  const handleSave = async () => {
    if (!formData.title.trim() || !formData.filterText.trim()) {
      showAlert({
        type: 'warning',
        title: '请填写必填字段',
        message: '番剧名称和过滤关键词不能为空',
      });
      return;
    }
    const regexError = checkEpisodeRegex(formData.episodeRegex);
    if (regexError) {
      showAlert({
        type: 'warning',
        title: '集数正则无效',
        message: regexError,
      });
      return;
    }

    try {
      setLoading(true);

      if (editingSubscription) {
        // 更新
        const response = await fetch(`/api/admin/anime-subscription/${editingSubscription.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(formData),
        });

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || '更新订阅失败');
        }
      } else {
        // 创建
        const response = await fetch('/api/admin/anime-subscription', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(formData),
        });

        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || '创建订阅失败');
        }
      }

      resetForm();
      await refreshConfig();
      showAlert({
        type: 'success',
        title: editingSubscription ? '订阅已更新' : '订阅已创建',
      });
    } catch (error) {
      showAlert({
        type: 'error',
        title: '保存失败',
        message: error instanceof Error ? error.message : '保存失败',
      });
    } finally {
      setLoading(false);
    }
  };

  // 删除订阅
  const handleDelete = async (id: string, title: string) => {
    showAlert({
      type: 'warning',
      title: '确认删除',
      message: `确定要删除订阅"${title}"吗？`,
      confirmText: '删除',
      showConfirm: true,
      onConfirm: async () => {
        try {
          setLoading(true);
          const response = await fetch(`/api/admin/anime-subscription/${id}`, {
            method: 'DELETE',
          });

          if (!response.ok) {
            throw new Error('删除订阅失败');
          }

          await refreshConfig();
          showAlert({
            type: 'success',
            title: '订阅已删除',
          });
        } catch (error) {
          showAlert({
            type: 'error',
            title: '删除失败',
            message: error instanceof Error ? error.message : '删除失败',
          });
        } finally {
          setLoading(false);
        }
      },
    });
  };

  // 手动检查更新
  const handleCheckSubscription = async (id: string) => {
    try {
      setCheckingId(id);
      const response = await fetch(`/api/admin/anime-subscription/${id}/check`, {
        method: 'POST',
      });

      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success) throw new Error(result?.error || '检查失败');
      const partial = result.downloaded < result.found;
      const report = result.found
        ? '找到 ' + result.found + ' 条更新，加入下载队列 ' + result.downloaded + ' 条' +
          (partial ? '。部分资源未入队，请检查 OpenList 和下载服务。' : '')
        : '未发现新集数';
      setReports((prev) => ({ ...prev, [id]: report }));
      showAlert({ type: partial ? 'warning' : 'success', title: '检查完成', message: report });
      try {
        await refreshConfig();
      } catch {
        showAlert({ type: 'warning', title: '已完成检查，列表刷新失败', message: report });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '检查失败';
      setReports((prev) => ({ ...prev, [id]: '检查失败 · ' + message }));
      showAlert({ type: 'error', title: '检查失败', message });
    } finally {
      setCheckingId(null);
    }
  };

  // 切换订阅启用状态
  const handleToggleSubscription = async (sub: AnimeSubscription) => {
    try {
      setLoading(true);
      const response = await fetch(`/api/admin/anime-subscription/${sub.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !sub.enabled }),
      });

      if (!response.ok) {
        throw new Error('切换状态失败');
      }

      await refreshConfig();
    } catch (error) {
      showAlert({
        type: 'error',
        title: '切换状态失败',
        message: error instanceof Error ? error.message : '切换状态失败',
      });
    } finally {
      setLoading(false);
    }
  };

  /** 「覆盖路径」填写时的实际保存目录（覆盖父目录 + 番剧名） */
  const formatSavePath = (sub: AnimeSubscription) => {
    const raw = (sub.downloadPath || '').trim();
    if (!raw) return '';
    return `${raw.replace(/\/+$/, '')}/${sub.title}/`;
  };

  const formatTime = (timestamp: number) => {
    if (!timestamp) return '从未';
    const now = Date.now();
    const diff = now - timestamp;
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return '刚刚';
    if (minutes < 60) return `${minutes}分钟前`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}小时前`;
    const days = Math.floor(hours / 24);
    return `${days}天前`;
  };

  return (
    <div className='apex-admin-fields space-y-6'>
      {/* 顶部控制 */}
      <div className='apex-anime-sub-toolbar flex flex-col gap-4 md:flex-row md:items-center md:justify-between'>
        <div className='apex-anime-sub-toolbar-controls flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-6'>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='text-sm font-medium text-gray-700 dark:text-gray-300'>
              启用追番功能
            </span>
            <Switch label='启用追番功能' checked={enabled} onChange={handleToggleEnabled} disabled={loading} />
          </div>
          <div className='flex flex-wrap items-center gap-2'>
            <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
              下载方式
            </label>
            <select
              aria-label='下载方式'
              value={downloadTool}
              onChange={(e) => handleDownloadToolChange(e.target.value as AnimeSubscriptionDownloadTool)}
              disabled={loading}
              className="min-w-40 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-sm text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent disabled:opacity-50"
            >
              {downloadToolOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <ApexButton
          type='button'
          tone='primary'
          size='md'
          pull={false}
          icon={<Plus size={16} aria-hidden='true' />}
          iconPosition='start'
          onClick={handleAdd}
          disabled={loading || showAddForm || !!editingSubscription}
        >
          添加订阅
        </ApexButton>
      </div>

      <div className='flex flex-wrap items-center justify-between gap-2 text-sm text-apex-muted'>
        <span>已启用 {subscriptions.filter((item) => item.enabled).length} / {subscriptions.length} 条订阅</span>
        <span>追番总开关和下载方式修改后立即生效</span>
      </div>
      {!config?.OpenListConfig?.OfflineDownloadPath && (
        <p className='rounded-lg border border-amber-500/40 p-3 text-sm'>
          尚未设置 OpenList 离线下载目录。请在「OpenList 影库」配置，或为每条订阅指定覆盖路径。
        </p>
      )}
      <details className='apex-admin-config-group'>
        <summary className='cursor-pointer text-sm font-semibold'>下载依赖与过滤规则</summary>
      {/* 说明 */}
      <div className='bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4'>
        <div className='flex gap-2'>
          <AlertCircle className='w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5' />
          <div className='text-sm text-blue-800 dark:text-blue-200 space-y-1'>
            <p>• 定时任务会自动检查订阅更新</p>
            <p>• 下载路径：默认「OpenList 离线下载根目录/番剧名称/」，可用订阅里的「覆盖路径」改写父目录（支持「源名@路径」指定备用源）</p>
            <p>
              • 过滤/排除支持 <code className='text-xs'>&amp;</code>（且）、
              <code className='text-xs'>|</code>（或）、
              <code className='text-xs'>()</code>；无运算符时逗号仍可用（过滤=且，排除=或）
            </p>
            <p>• 快捷建议按字幕组填入（显示组名，写入已带语种/封装偏好；可再手改）</p>
            <p>• 「智能识别」会按番剧名在所选源搜索一次，点击结果即可填入过滤关键词</p>
            <p>• 集数提取正则可覆盖内置集数识别（部分字幕组命名特殊时使用），「测试」可实际搜索预览能过滤到哪些集数</p>
            <p>• 「单集只下载一次」为每条可选保险：同集多个种子只入队一条</p>
            <p>• 当前集数：已看到第几集，只下载更新的集数</p>
          </div>
        </div>
      </div>

      </details>

      {/* 添加/编辑表单 */}
      {(showAddForm || editingSubscription) && (
        <div data-admin-editor='' className='bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg p-6'>
          <div className='flex items-center justify-between mb-4'>
            <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100'>
              {editingSubscription ? '编辑订阅' : '添加订阅'}
            </h3>
            <button
              type='button'
              onClick={resetForm}
              aria-label='关闭'
              className='inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-700/60 dark:hover:text-gray-200 transition-colors'
            >
              <X size={20} aria-hidden='true' />
            </button>
          </div>
          <div className='space-y-4'>
            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                番剧名称 *
              </label>
              <input
                type='text'
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder='葬送的芙莉莲'
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                用作 ACG 源搜索词
              </p>
            </div>
            <div>
              <div className='flex flex-wrap items-center justify-between gap-2 mb-1'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
                  过滤关键词 *
                </label>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={handleRecognize}
                  disabled={recognizing}
                  title='按番剧名搜索一次，识别字幕组与字幕形态'
                  icon={
                    recognizing ? (
                      <Loader2 size={14} className='animate-spin' aria-hidden='true' />
                    ) : (
                      <Sparkles size={14} aria-hidden='true' />
                    )
                  }
                  iconPosition='start'
                >
                  智能识别
                </ApexButton>
              </div>
              <input
                type='text'
                value={formData.filterText}
                onChange={(e) => setFormData({ ...formData, filterText: e.target.value })}
                placeholder='喵萌奶茶屋&(简日双语|简日内嵌)'
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                支持 &amp; | ()
              </p>
              {recognizeError ? (
                <p className='mt-1 text-xs text-red-600 dark:text-red-400'>
                  {recognizeError}
                </p>
              ) : null}
              {recognition ? (
                <div className='mt-2 rounded-lg border border-gray-200 dark:border-gray-700 p-2.5 space-y-2.5'>
                  <div className='flex items-center justify-between'>
                    <p className='text-[11px] text-gray-500 dark:text-gray-400'>
                      识别到 {recognition.total} 条种子，点击填入过滤关键词
                    </p>
                    <button
                      type='button'
                      onClick={() => setRecognition(null)}
                      aria-label='关闭'
                      className="relative p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 after:content-[''] after:absolute after:-inset-2.5"
                    >
                      <X size={12} aria-hidden='true' />
                    </button>
                  </div>
                  {recognition.fansubs.length === 0 ? (
                    <p className='text-xs text-gray-400'>搜索结果为空</p>
                  ) : (
                    recognition.fansubs.map((fansub) => (
                      <div key={fansub.fansub}>
                        <div className='flex items-baseline gap-1.5'>
                          <span className='text-xs font-medium text-gray-800 dark:text-gray-100'>
                            {fansub.fansub}
                          </span>
                          <span className='text-[11px] text-gray-400'>
                            {fansub.count} 条
                          </span>
                        </div>
                        <div className='mt-1 flex flex-wrap gap-1.5'>
                          {fansub.variants.map((variant) => (
                            <button
                              key={variant.id}
                              type='button'
                              title={variant.sampleTitle}
                              onClick={() => applyRecognition(fansub, variant)}
                              className={chipClass(
                                formData.filterText ===
                                  buildFilterTextFromRecognition(
                                    fansub.fansubFilter,
                                    variant.filter
                                  )
                              )}
                            >
                              {variant.label} ×{variant.count}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              ) : null}
              <div className='mt-2'>
                <p className='text-[11px] text-gray-400 dark:text-gray-500 mb-1'>
                  字幕组
                </p>
                <div className='flex flex-wrap gap-1.5'>
                  {ANIME_FANSUB_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type='button'
                      title={p.hint ? `${p.insert}\n${p.hint}` : p.insert}
                      onClick={() => handleFansubSelect(p)}
                      className={chipClass(isFansubPresetActive(formData.filterText, p))}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                排除关键词
              </label>
              <input
                type='text'
                value={formData.excludeText}
                onChange={(e) => setFormData({ ...formData, excludeText: e.target.value })}
                placeholder='先行|预告|PV'
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                可选；支持 &amp; | ()
              </p>
              <div className='mt-2 flex flex-wrap gap-1.5'>
                {ANIME_EXCLUDE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type='button'
                    title={p.insert}
                    onClick={() => handleExcludeSelect(p)}
                    className={chipClass(isExcludePresetActive(formData.excludeText, p))}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className='flex flex-wrap items-center justify-between gap-2 mb-1'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
                  集数提取正则
                </label>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='sm'
                  pull={false}
                  onClick={handleTest}
                  disabled={testing}
                  title='按当前表单实际搜索一次，查看能过滤到哪些集数'
                  icon={
                    testing ? (
                      <Loader2 size={14} className='animate-spin' aria-hidden='true' />
                    ) : (
                      <FlaskConical size={14} aria-hidden='true' />
                    )
                  }
                  iconPosition='start'
                >
                  测试
                </ApexButton>
              </div>
              <input
                type='text'
                value={formData.episodeRegex}
                onChange={(e) => setFormData({ ...formData, episodeRegex: e.target.value })}
                placeholder='第(\d{1,3})[话話集]'
                className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                可选；首个捕获组将作为集数（无捕获组时取整个匹配），留空使用内置规则
              </p>
              {testError ? (
                <p className='mt-1 text-xs text-red-600 dark:text-red-400'>
                  {testError}
                </p>
              ) : null}
              {testResult ? (
                <div className='mt-2 rounded-lg border border-gray-200 dark:border-gray-700 p-2.5 space-y-2.5'>
                  <div className='flex items-center justify-between'>
                    <p className='text-[11px] text-gray-500 dark:text-gray-400'>
                      搜索到 {testResult.total} 条 · 关键词命中 {testResult.matched} 条
                    </p>
                    <button
                      type='button'
                      onClick={() => setTestResult(null)}
                      aria-label='关闭'
                      className="relative p-0.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 after:content-[''] after:absolute after:-inset-2.5"
                    >
                      <X size={12} aria-hidden='true' />
                    </button>
                  </div>
                  {testResult.matched === 0 ? (
                    <p className='text-xs text-gray-400'>没有种子命中过滤条件</p>
                  ) : (
                    <>
                      <div className='flex flex-wrap gap-1.5'>
                        {testResult.episodes.map((ep) => {
                          const isNew = testResult.newEpisodes.includes(ep);
                          return (
                            <span
                              key={ep}
                              className={`px-2 py-0.5 text-xs rounded-full border ${
                                isNew
                                  ? 'bg-apex-action text-apex-action-ink border-transparent'
                                  : 'bg-gray-50 dark:bg-gray-700/50 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-600'
                              }`}
                              title={isNew ? '新集数，会触发下载' : '不大于当前集数，不会下载'}
                            >
                              第 {ep} 集{isNew ? ' ·新' : ''}
                            </span>
                          );
                        })}
                        {testResult.unparsed > 0 ? (
                          <span
                            className='px-2 py-0.5 text-xs rounded-full border border-amber-300 dark:border-amber-500/60 text-amber-600 dark:text-amber-400'
                            title='命中过滤关键词但未能提取集数'
                          >
                            {testResult.unparsed} 条未识别集数
                          </span>
                        ) : null}
                      </div>
                      {testResult.newEpisodes.length > 0 ? (
                        <p className='text-[11px] text-gray-500 dark:text-gray-400'>
                          当前集数 {testResult.lastEpisode}，会下载新集数：
                          {testResult.newEpisodes.join('、')}
                        </p>
                      ) : (
                        <p className='text-[11px] text-gray-500 dark:text-gray-400'>
                          当前集数 {testResult.lastEpisode}，没有需要下载的新集数
                        </p>
                      )}
                      <div className='max-h-48 overflow-y-auto space-y-1'>
                        {testResult.items.map((item, idx) => (
                          <div
                            key={`${idx}-${item.title}`}
                            className='flex items-start gap-1.5 text-[11px] leading-relaxed'
                          >
                            <span
                              className={`flex-shrink-0 mt-px px-1.5 rounded ${
                                item.episode == null
                                  ? 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20'
                                  : 'text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-gray-700'
                              }`}
                            >
                              {item.episode == null ? '未识别' : `第${item.episode}集`}
                            </span>
                            <span className='break-all text-gray-500 dark:text-gray-400'>
                              {item.title}
                            </span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              ) : null}
            </div>
            <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
              <div>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                  搜索源
                </label>
                <select
                  value={formData.source}
                  onChange={(e) => setFormData({ ...formData, source: e.target.value as any })}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
                >
                  <option value='mikan'>蜜柑 (Mikan)</option>
                  <option value='acgrip'>ACG.RIP</option>
                  <option value='dmhy'>动漫花园 (DMHY)</option>
                  <option value='nyaa'>Nyaa</option>
                </select>
              </div>
              <div>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                  当前集数
                </label>
                <input
                  type='number'
                  min='0'
                  value={formData.lastEpisode}
                  onChange={(e) => setFormData({ ...formData, lastEpisode: parseInt(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
                />
                <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                  已看到第几集
                </p>
              </div>
            </div>
            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                覆盖路径
              </label>
              <OpenListPathInput
                value={formData.downloadPath}
                onChange={(value) => setFormData({ ...formData, downloadPath: value })}
                sourceNames={sourceNames}
                placeholder='/anime'
                fieldClass="px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent"
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                可选；留空用「离线下载目录/番剧名称」，填写后为「该路径/番剧名称」（源按左侧选择，默认主源）
              </p>
            </div>
            <div className='flex flex-col sm:flex-row sm:items-center gap-4 flex-wrap'>
              <div className='flex flex-wrap items-center gap-2'>
                <span className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                  启用此订阅
                </span>
                <Switch
                  label='启用此订阅'
                  checked={formData.enabled}
                  onChange={(checked) => setFormData({ ...formData, enabled: checked })}
                />
              </div>
              <div className='flex flex-wrap items-center gap-2'>
                <span className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                  单集只下载一次
                </span>
                <Switch
                  label='单集只下载一次'
                  checked={formData.onePerEpisode}
                  onChange={(checked) => setFormData({ ...formData, onePerEpisode: checked })}
                />
              </div>
              <div className='flex flex-wrap items-center gap-2'>
                <span className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                  缺集重新检索
                </span>
                <Switch
                  label='缺集重新检索'
                  checked={formData.refillMissingEpisodes}
                  onChange={(checked) =>
                    setFormData({ ...formData, refillMissingEpisodes: checked })
                  }
                />
              </div>
            </div>
            <p className='text-xs text-gray-500 dark:text-gray-400 -mt-2'>
              单集只下一次：同集多种子只入队一条。缺集重新检索：首搜跳集时按「番名+集数」补搜中间集（如 02）
            </p>
            <div className='apex-admin-action-bar pt-2'>
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={resetForm}
                disabled={loading}
              >
                取消
              </ApexButton>
              <ApexButton
                type='button'
                tone='primary'
                size='md'
                pull={false}
                icon={loading ? <Loader2 size={16} className='animate-spin' aria-hidden='true' /> : undefined}
                iconPosition='start'
                onClick={handleSave}
                disabled={loading}
              >
                {loading ? (editingSubscription ? '更新中...' : '添加中...') : editingSubscription ? '更新' : '添加'}
              </ApexButton>
            </div>
          </div>
        </div>
      )}

      {/* 订阅列表 */}
      {subscriptions.length === 0 ? (
        <div className='text-center py-12 text-gray-500 dark:text-gray-400'>
          暂无订阅，点击"添加订阅"开始追番
        </div>
      ) : (
        <div className='space-y-3'>
          {subscriptions.map((sub) => (
            <div
              key={sub.id}
              className='min-w-0 bg-[var(--ptv-panel)] border border-[var(--ptv-line)] rounded-xl p-4 sm:p-5'
            >
              {reports[sub.id] && (
                <p role='status' className='mb-3 break-words text-sm text-apex-muted'>上次手动检查 · {reports[sub.id]}</p>
              )}
              {/* 桌面端布局 */}
              <div className='hidden md:flex items-start justify-between gap-4'>
                <div className='flex-1 min-w-0 space-y-3'>
                  <div className='flex flex-wrap items-center gap-2'>
                    <h3 className='min-w-0 break-words text-lg font-semibold text-gray-900 dark:text-gray-100'>
                      {sub.title}
                    </h3>
                    <span className='px-2 py-0.5 text-xs rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'>
                      {sub.source === 'acgrip' ? 'ACG.RIP' : sub.source === 'mikan' ? '蜜柑' : sub.source === 'nyaa' ? 'Nyaa' : '动漫花园'}
                    </span>
                    {sub.onePerEpisode ? (
                      <span className='px-2 py-0.5 text-xs rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'>
                        单集×1
                      </span>
                    ) : null}
                    {sub.refillMissingEpisodes ? (
                      <span className="px-2 py-0.5 text-xs rounded-full bg-apex-selected text-apex-accent-on-soft dark:bg-apex-selected/40 dark:text-apex-accent-on-soft">
                        缺集补搜
                      </span>
                    ) : null}
                  </div>
                  <div className='min-w-0 break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-gray-600 dark:text-gray-400 space-y-1'>
                    <p>过滤条件：{sub.filterText}</p>
                    {sub.excludeText ? <p>排除条件：{sub.excludeText}</p> : null}
                    {sub.episodeRegex ? <p>集数正则：{sub.episodeRegex}</p> : null}
                    <p>当前集数：第 {sub.lastEpisode} 集</p>
                    {sub.downloadPath ? (
                      <p>覆盖路径：{sub.downloadPath}（保存到 {formatSavePath(sub)}）</p>
                    ) : null}
                    <p>上次检查：{formatTime(sub.lastCheckTime)}</p>
                  </div>
                </div>
                <div className='flex items-center gap-2'>
                  <Switch
                    label={'启用订阅 ' + sub.title}
                    checked={sub.enabled}
                    onChange={() => handleToggleSubscription(sub)}
                    disabled={loading}
                  />
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    iconOnly
                    pull={false}
                    onClick={() => handleCheckSubscription(sub.id)}
                    disabled={loading || checkingId !== null}
                    title='立即检查'
                    aria-label='立即检查'
                    icon={
                      checkingId === sub.id ? (
                        <Loader2 size={16} className='animate-spin' aria-hidden='true' />
                      ) : (
                        <RefreshCw size={16} aria-hidden='true' />
                      )
                    }
                  />
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    iconOnly
                    pull={false}
                    onClick={() => handleEdit(sub)}
                    disabled={loading || showAddForm || !!editingSubscription}
                    title='编辑'
                    aria-label='编辑'
                    icon={
                      <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24' aria-hidden='true'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z' />
                      </svg>
                    }
                  />
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    iconOnly
                    pull={false}
                    onClick={() => handleDelete(sub.id, sub.title)}
                    disabled={loading || checkingId === sub.id || editingSubscription?.id === sub.id}
                    title='删除'
                    aria-label='删除'
                    className='text-red-600 dark:text-red-400'
                    icon={<Trash2 size={16} aria-hidden='true' />}
                  />
                </div>
              </div>

              {/* 移动端布局 */}
              <div className='md:hidden space-y-3'>
                <div className='flex items-start justify-between gap-2'>
                  <div className='flex-1 min-w-0'>
                    <h3 className='text-base font-semibold text-gray-900 dark:text-gray-100 break-words'>
                      {sub.title}
                    </h3>
                    <div className='flex flex-wrap gap-1 mt-1'>
                      <span className='inline-block px-2 py-0.5 text-xs rounded-full bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'>
                        {sub.source === 'acgrip' ? 'ACG.RIP' : sub.source === 'mikan' ? '蜜柑' : sub.source === 'nyaa' ? 'Nyaa' : '动漫花园'}
                      </span>
                      {sub.onePerEpisode ? (
                        <span className='inline-block px-2 py-0.5 text-xs rounded-full bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200'>
                          单集×1
                        </span>
                      ) : null}
                      {sub.refillMissingEpisodes ? (
                        <span className="inline-block px-2 py-0.5 text-xs rounded-full bg-apex-selected text-apex-accent-on-soft dark:bg-apex-selected/40 dark:text-apex-accent-on-soft">
                          缺集补搜
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <Switch
                    label={'启用订阅 ' + sub.title}
                    checked={sub.enabled}
                    onChange={() => handleToggleSubscription(sub)}
                    disabled={loading}
                  />
                </div>
                <div className='min-w-0 break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-gray-600 dark:text-gray-400 space-y-1'>
                  <p className='break-all'>过滤：{sub.filterText}</p>
                  {sub.excludeText ? (
                    <p className='break-all'>排除：{sub.excludeText}</p>
                  ) : null}
                  {sub.episodeRegex ? (
                    <p className='break-all'>集数正则：{sub.episodeRegex}</p>
                  ) : null}
                  <p>集数：第 {sub.lastEpisode} 集 · {formatTime(sub.lastCheckTime)}</p>
                  {sub.downloadPath ? (
                    <p className='break-all'>保存：{formatSavePath(sub)}</p>
                  ) : null}
                </div>
                <div className='flex flex-wrap items-center gap-2 pt-1'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => handleCheckSubscription(sub.id)}
                    disabled={loading || checkingId !== null}
                    className='flex-1'
                    icon={
                      checkingId === sub.id ? (
                        <Loader2 size={15} className='animate-spin' aria-hidden='true' />
                      ) : (
                        <RefreshCw size={15} aria-hidden='true' />
                      )
                    }
                    iconPosition='start'
                  >
                    {checkingId === sub.id ? '检查中' : '检查'}
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => handleEdit(sub)}
                    disabled={loading || showAddForm || !!editingSubscription}
                    className='flex-1'
                    icon={
                      <svg className='w-4 h-4' fill='none' stroke='currentColor' viewBox='0 0 24 24' aria-hidden='true'>
                        <path strokeLinecap='round' strokeLinejoin='round' strokeWidth={2} d='M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z' />
                      </svg>
                    }
                    iconPosition='start'
                  >
                    编辑
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => handleDelete(sub.id, sub.title)}
                    disabled={loading || checkingId === sub.id || editingSubscription?.id === sub.id}
                    className='flex-1 text-red-600 dark:text-red-400'
                    icon={<Trash2 size={15} aria-hidden='true' />}
                    iconPosition='start'
                  >
                    删除
                  </ApexButton>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* AlertModal */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        confirmText={alertModal.confirmText}
        onConfirm={alertModal.onConfirm}
        showConfirm={alertModal.showConfirm}
      />
    </div>
  );
}
