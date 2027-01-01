'use client';

/* eslint-disable @typescript-eslint/no-explicit-any, no-console, @typescript-eslint/no-non-null-assertion,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

import {
  Check,
  ChevronDown,
  Info,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  adminConfigSaveError,
  getAdminConfigVersion,
} from '@/lib/admin-config-client';
import { AdminConfig, OpenListExtraSource } from '@/lib/admin.types';

import { readJsonResponse } from '@/lib/app-error';

import { MAIN_SOURCE_NAME } from '@/lib/openlist-sources';

import CorrectDialog from '@/components/CorrectDialog';

import { GlassLayer } from '@/components/liquid-glass/glass-layer';
import { AnimatedNumber, NumberFlowGroup } from '@/components/motion';
import OpenListPathInput from '@/components/OpenListPathInput';

import { ApexButton } from '@/components/ui/ApexButton';

import { AdminSecretInput, AdminSwitch } from './AdminControls';
import { SettingsPanels } from './SettingsPanels';
import {
  adminBtnTone,
  shiftIndexSetAfterRemove,
  AlertModal,
  useAlertModal,
  showError,
  showSuccess,
  confirmAdminDelete,
  useLoadingState,
} from './AdminShared';

// 私人影库配置组件
export const OpenListConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [panel, setPanel] = useState('connections');
  const [enabled, setEnabled] = useState(false);
  const [url, setUrl] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rootPaths, setRootPaths] = useState<string[]>(['/']);
  const [offlineDownloadPath, setOfflineDownloadPath] = useState('/');
  const [extraSources, setExtraSources] = useState<OpenListExtraSource[]>([]);
  const [scanInterval, setScanInterval] = useState(0);
  const [scanMode, setScanMode] = useState<'torrent' | 'name' | 'hybrid'>(
    'hybrid'
  );
  const [disableVideoPreview, setDisableVideoPreview] = useState(false);
  const [pathMetaRows, setPathMetaRows] = useState<
    Array<{
      path: string;
      category: string;
      refresh14m: boolean;
      proxyPlay: boolean;
      proxyCacheMinutes: number;
    }>
  >([]);
  const [videos, setVideos] = useState<any[]>([]);
  const videoPageSize = 100;
  const [videoPage, setVideoPage] = useState(1);
  const [videoTotal, setVideoTotal] = useState(0);
  const [videosLoading, setVideosLoading] = useState(false);
  const [videoSearchInput, setVideoSearchInput] = useState('');
  const [videoSearchQuery, setVideoSearchQuery] = useState('');
  const videoRequestId = useRef(0);
  const videoTotalPages = Math.max(1, Math.ceil(videoTotal / videoPageSize));
  const [refreshing, setRefreshing] = useState(false);
  const [scanStopping, setScanStopping] = useState(false);
  const scanAbortRef = useRef(false);
  const [scanProgress, setScanProgress] = useState<{
    current: number;
    total: number;
    currentFolder?: string;
    phase?: 'preparing' | 'scanning' | 'finalizing';
    newCount?: number;
    updatedCount?: number;
    errorCount?: number;
  } | null>(null);

  useEffect(() => {
    return () => {
      scanAbortRef.current = true;
    };
  }, []);
  const [correctDialogOpen, setCorrectDialogOpen] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<any | null>(null);
  const [selectedVideoIds, setSelectedVideoIds] = useState<Set<string>>(
    new Set()
  );
  const [batchDeleting, setBatchDeleting] = useState(false);
  const selectAllCheckboxRef = useRef<HTMLInputElement | null>(null);
  const [savedDraft, setSavedDraft] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [extraSourcesDialogOpen, setExtraSourcesDialogOpen] = useState(false);
  const [extraSourceExpanded, setExtraSourceExpanded] = useState<Set<number>>(
    new Set()
  );
  // 正在检查连通性的备用源索引（与主源的检查互不影响）
  const [extraSourceChecking, setExtraSourceChecking] = useState<Set<number>>(
    new Set()
  );
  const [pathMetaDialogOpen, setPathMetaDialogOpen] = useState(false);
  const [pathMetaExpanded, setPathMetaExpanded] = useState<Set<number>>(
    new Set()
  );

  // 根目录 / 离线下载目录可选的源名（主源 + 备用源）
  const sourceNames = useMemo(() => {
    const names = [MAIN_SOURCE_NAME];
    for (const source of extraSources) {
      const name = (source.name || '').trim();
      if (name && !names.includes(name)) names.push(name);
    }
    return names;
  }, [extraSources]);

  // 视频扫描、纠错等操作只更新统计数据，保留其他分区中的表单草稿。
  const savedOpenList = config?.OpenListConfig;
  const openListSettingsKey = JSON.stringify(
    savedOpenList && [
      savedOpenList.Enabled,
      savedOpenList.URL,
      savedOpenList.Username,
      savedOpenList.Password,
      savedOpenList.RootPaths,
      savedOpenList.RootPath,
      savedOpenList.OfflineDownloadPath,
      savedOpenList.ExtraSources,
      savedOpenList.ScanInterval,
      savedOpenList.ScanMode,
      savedOpenList.DisableVideoPreview,
      savedOpenList.PathMeta,
    ]
  );
  useEffect(() => {
    if (config?.OpenListConfig) {
      setEnabled(config.OpenListConfig.Enabled || false);
      setUrl(config.OpenListConfig.URL || '');
      setUsername(config.OpenListConfig.Username || '');
      setPassword(config.OpenListConfig.Password || '');
      setRootPaths(
        config.OpenListConfig.RootPaths ||
          (config.OpenListConfig.RootPath
            ? [config.OpenListConfig.RootPath]
            : ['/'])
      );
      setOfflineDownloadPath(config.OpenListConfig.OfflineDownloadPath || '/');
      setExtraSources(
        (config.OpenListConfig.ExtraSources || []).map((source) => ({
          name: source.name || '',
          url: source.url || '',
          username: source.username || '',
          password: source.password || '',
        }))
      );
      setScanInterval(config.OpenListConfig.ScanInterval || 0);
      setScanMode(config.OpenListConfig.ScanMode || 'hybrid');
      setDisableVideoPreview(
        config.OpenListConfig.DisableVideoPreview || false
      );
      const pathMeta = config.OpenListConfig.PathMeta || {};
      setPathMetaRows(
        Object.entries(pathMeta).map(([path, meta]) => ({
          path,
          category: meta?.category || '',
          refresh14m: Boolean(meta?.refresh14m),
          proxyPlay: Boolean(meta?.proxyPlay),
          proxyCacheMinutes:
            typeof meta?.proxyCacheMinutes === 'number' &&
            meta.proxyCacheMinutes > 0
              ? meta.proxyCacheMinutes
              : 60,
        }))
      );
    }
    setHydrated(true);
    setSavedDraft(null);
  }, [openListSettingsKey]);

  const currentDraft = JSON.stringify([
    enabled,
    url,
    username,
    password,
    rootPaths,
    offlineDownloadPath,
    extraSources,
    scanInterval,
    scanMode,
    disableVideoPreview,
    pathMetaRows,
  ]);
  useEffect(() => {
    if (hydrated && savedDraft === null) setSavedDraft(currentDraft);
  }, [currentDraft, savedDraft, hydrated]);

  useEffect(() => {
    if (
      panel === 'videos' &&
      savedOpenList?.Enabled &&
      savedOpenList.URL &&
      savedOpenList.Username &&
      savedOpenList.Password
    ) {
      void fetchVideos();
    }
  }, [panel, openListSettingsKey]);

  const fetchVideos = async (
    noCache = true,
    page = videoPage,
    searchQuery = videoSearchQuery
  ): Promise<void> => {
    const requestId = ++videoRequestId.current;
    const normalizedQuery = searchQuery.trim();
    setVideosLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(videoPageSize),
        includeFailed: 'true',
      });
      if (noCache) params.set('noCache', 'true');
      if (normalizedQuery) params.set('q', normalizedQuery);
      const response = await fetch(`/api/openlist/list?${params}`);
      if (!response.ok) {
        throw new Error(`获取视频列表失败：${response.status}`);
      }
      const data = await readJsonResponse<any>(response, '管理设置');
      if (!data.success || !Array.isArray(data.list)) {
        throw new Error(data.error || '视频列表返回异常');
      }
      if (requestId !== videoRequestId.current) return;
      const totalPages = Math.max(1, Math.ceil(data.total / videoPageSize));
      if (page > totalPages) {
        await fetchVideos(noCache, totalPages, normalizedQuery);
        return;
      }
      setVideos(data.list);
      setVideoPage(page);
      setVideoTotal(data.total);
      setSelectedVideoIds(new Set());
    } catch (error) {
      if (requestId !== videoRequestId.current) return;
      showError(
        error instanceof Error ? error.message : '获取视频列表失败',
        showAlert
      );
    } finally {
      if (requestId === videoRequestId.current) setVideosLoading(false);
    }
  };

  const handleVideoSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = videoSearchInput.trim();
    setVideoSearchQuery(trimmed);
    void fetchVideos(true, 1, trimmed);
  };

  const handleClearVideoSearch = () => {
    setVideoSearchInput('');
    setVideoSearchQuery('');
    void fetchVideos(true, 1, '');
  };

  const handleSave = async () => {
    await withLoading('saveOpenList', async () => {
      try {
        if (enabled && (!url.trim() || !username.trim() || !password)) {
          setPanel('connections');
          throw new Error('请填写主 OpenList 源的地址、账号和密码');
        }
        if (
          scanInterval !== 0 &&
          (!Number.isInteger(scanInterval) || scanInterval < 60)
        ) {
          setPanel('scan');
          throw new Error('定时扫描间隔请填 0 或至少 60 分钟');
        }
        if (
          new Set(pathMetaRows.map((row) => row.path.trim())).size !==
          pathMetaRows.length
        ) {
          setPanel('paths');
          throw new Error('路径元信息中存在相同的路径，请检查后再保存');
        }
        // 路径元信息：序列化为 map（匹配时按最长前缀）
        if (pathMetaRows.some((row) => !(row.path || '').trim())) {
          setPanel('paths');
          throw new Error('路径元信息中的路径不能为空');
        }
        const pathMetaPayload: Record<
          string,
          {
            category: string;
            refresh14m: boolean;
            proxyPlay: boolean;
            proxyCacheMinutes: number;
          }
        > = {};
        for (const row of pathMetaRows) {
          const p = (row.path || '').trim();
          pathMetaPayload[p] = {
            category: (row.category || '').trim(),
            refresh14m: Boolean(row.refresh14m),
            proxyPlay: Boolean(row.proxyPlay),
            proxyCacheMinutes:
              typeof row.proxyCacheMinutes === 'number' &&
              row.proxyCacheMinutes > 0
                ? Math.min(Math.max(Math.round(row.proxyCacheMinutes), 1), 1440)
                : 60,
          };
        }

        // 备用源：清理并校验名字
        const cleanedExtraSources = extraSources.map((source) => ({
          name: (source.name || '').trim(),
          url: (source.url || '').trim(),
          username: (source.username || '').trim(),
          password: source.password || '',
        }));
        const seenExtraNames = new Set<string>();
        for (const source of cleanedExtraSources) {
          if (!source.name) {
            throw new Error('备用 OpenList 源的名称不能为空');
          }
          if (source.name.includes('@')) {
            throw new Error(`备用源名称不能包含 @：${source.name}`);
          }
          if (source.name === MAIN_SOURCE_NAME) {
            throw new Error(`备用源名称不能叫「${MAIN_SOURCE_NAME}」`);
          }
          if (seenExtraNames.has(source.name)) {
            throw new Error(`备用源名称重复：${source.name}`);
          }
          seenExtraNames.add(source.name);
        }

        const response = await fetch('/api/admin/openlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save',
            Enabled: enabled,
            URL: url,
            Username: username,
            Password: password,
            RootPaths: rootPaths,
            ExtraSources: cleanedExtraSources,
            OfflineDownloadPath: offlineDownloadPath,
            ScanInterval: scanInterval,
            ScanMode: scanMode,
            DisableVideoPreview: disableVideoPreview,
            PathMeta: pathMetaPayload,
          }),
        });

        if (!response.ok) {
          const data = await readJsonResponse<any>(response, '管理设置');
          throw new Error(data.error || '保存失败');
        }

        await refreshConfig();
        setSavedDraft(null);
        showSuccess('保存成功', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '保存失败',
          showAlert
        );
        throw error;
      }
    });
  };

  const handleStopRefresh = () => {
    scanAbortRef.current = true;
    setScanStopping(true);
  };

  const handleRefresh = async (clearMetaInfo = false) => {
    const BATCH_SIZE = 8;
    scanAbortRef.current = false;
    setScanStopping(false);
    setRefreshing(true);
    setScanProgress({
      current: 0,
      total: 0,
      phase: 'preparing',
      currentFolder: '正在列举 OpenList 根目录...',
    });

    try {
      // 第 1 步：无状态列举全部目录清单
      const prepareRes = await fetch('/api/openlist/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'prepare', clearMetaInfo }),
      });

      if (!prepareRes.ok) {
        const data = await readJsonResponse<any>(prepareRes, '管理设置');
        throw new Error(data.error || '列举目录失败');
      }

      const prepared = await readJsonResponse<{
        totalFolders: number;
        existingCount: number;
        pendingItems: Array<{ folderName: string; fullFolderPath: string }>;
        allFolderPaths: string[];
      }>(prepareRes, '管理设置');

      const pendingItems = Array.isArray(prepared.pendingItems)
        ? prepared.pendingItems
        : [];
      const totalPending = pendingItems.length;
      const existingCount = Number(prepared.existingCount || 0);

      let processed = 0;
      let totalNew = 0;
      let totalUpdated = 0;
      let totalErrors = 0;
      let failedBatches = 0;

      if (totalPending > 0) {
        setScanProgress({
          current: 0,
          total: totalPending,
          phase: 'scanning',
          currentFolder: pendingItems[0]?.folderName,
          newCount: 0,
          updatedCount: 0,
          errorCount: 0,
        });

        // 第 2 步：前端驱动分批处理（每批 8 个目录、批内并发、立即落库，彻底适配 Vercel Serverless）
        for (let i = 0; i < totalPending; i += BATCH_SIZE) {
          if (scanAbortRef.current) break;

          const batchItems = pendingItems.slice(i, i + BATCH_SIZE);
          setScanProgress({
            current: processed,
            total: totalPending,
            phase: 'scanning',
            currentFolder: batchItems[0]?.folderName,
            newCount: totalNew,
            updatedCount: totalUpdated,
            errorCount: totalErrors,
          });

          let batchResult: {
            processed: number;
            new: number;
            updated: number;
            errors: number;
            lastFolder?: string;
          } | null = null;

          // 单批失败自动重试 1 次，避免偶发抖动打断 700+ 目录长扫描
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const batchRes = await fetch('/api/openlist/refresh', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'batch',
                  clearMetaInfo,
                  items: batchItems,
                }),
              });

              if (!batchRes.ok) {
                const errData = await batchRes.json().catch(() => ({}));
                throw new Error(
                  errData.error || `批次请求失败 (${batchRes.status})`
                );
              }

              batchResult = await readJsonResponse<any>(batchRes, '管理设置');
              break;
            } catch (batchErr) {
              if (attempt === 0 && !scanAbortRef.current) {
                await new Promise((resolve) => setTimeout(resolve, 1200));
                continue;
              }
              console.warn(
                '[OpenList Refresh] 批次处理失败，跳过继续:',
                batchErr
              );
              failedBatches++;
              totalErrors += batchItems.length;
            }
          }

          if (batchResult) {
            totalNew += Number(batchResult.new || 0);
            totalUpdated += Number(batchResult.updated || 0);
            totalErrors += Number(batchResult.errors || 0);
          }

          processed = Math.min(totalPending, i + batchItems.length);
          setScanProgress({
            current: processed,
            total: totalPending,
            phase: 'scanning',
            currentFolder:
              batchResult?.lastFolder ||
              batchItems[batchItems.length - 1]?.folderName,
            newCount: totalNew,
            updatedCount: totalUpdated,
            errorCount: totalErrors,
          });
        }
      }

      const wasAborted = scanAbortRef.current;

      // 第 3 步：收尾更新统计；仅完整重扫未中断且无批次丢包时清理 OpenList 已删除目录
      setScanProgress((prev) => ({
        current: prev?.current ?? processed,
        total: prev?.total ?? totalPending,
        phase: 'finalizing',
        currentFolder: wasAborted
          ? '正在保存已扫描进度...'
          : '正在整理资源统计...',
        newCount: totalNew,
        updatedCount: totalUpdated,
        errorCount: totalErrors,
      }));

      let prunedCount = 0;
      try {
        const finalizeRes = await fetch('/api/openlist/refresh', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'finalize',
            allFolderPaths: prepared.allFolderPaths,
            pruneMissing: clearMetaInfo && !wasAborted && failedBatches === 0,
          }),
        });
        if (finalizeRes.ok) {
          const finData = await finalizeRes.json().catch(() => ({}));
          prunedCount = Number(finData.pruned || 0);
        }
      } catch (finErr) {
        console.warn('[OpenList Refresh] 收尾统计更新失败:', finErr);
      }

      setScanProgress(null);
      setRefreshing(false);
      setScanStopping(false);

      const summaryParts: string[] = [];
      if (totalNew > 0) summaryParts.push(`新增 ${totalNew} 个`);
      if (totalUpdated > 0) summaryParts.push(`更新 ${totalUpdated} 个`);
      if (existingCount > 0) summaryParts.push(`跳过已有 ${existingCount} 个`);
      if (prunedCount > 0) summaryParts.push(`清理失效 ${prunedCount} 个`);
      if (totalErrors > 0) summaryParts.push(`失败 ${totalErrors} 个`);

      const summaryText =
        summaryParts.length > 0 ? summaryParts.join('，') : '无新增目录';

      showSuccess(
        wasAborted
          ? `已停止扫描（已处理 ${processed}/${totalPending}，结果已保存）：${summaryText}`
          : `扫描完成！${summaryText}`,
        showAlert
      );

      // 强制从数据库读取最新视频列表并刷新配置统计
      await fetchVideos(true);
      await refreshConfig();
    } catch (error) {
      setScanProgress(null);
      setRefreshing(false);
      setScanStopping(false);
      showError(error instanceof Error ? error.message : '刷新失败', showAlert);
    }
  };

  const handleRefreshVideo = async (folder: string) => {
    try {
      const response = await fetch('/api/openlist/refresh-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder }),
      });

      if (!response.ok) {
        const data = await readJsonResponse<any>(response, '管理设置');
        throw new Error(data.error || '刷新失败');
      }

      showSuccess('刷新成功', showAlert);
    } catch (error) {
      showError(error instanceof Error ? error.message : '刷新失败', showAlert);
    }
  };

  const handleCorrectSuccess = () => {
    fetchVideos(true); // 强制从数据库重新读取，不使用缓存
  };

  const handleCheckConnectivity = async () => {
    await withLoading('checkOpenList', async () => {
      try {
        const response = await fetch('/api/openlist/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url,
            username,
            password,
          }),
        });

        const data = await readJsonResponse<any>(response, '管理设置');

        if (response.ok && data.success) {
          showSuccess('连接成功', showAlert);
        } else {
          throw new Error(data.error || '连接失败');
        }
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '连接失败',
          showAlert
        );
        throw error;
      }
    });
  };

  // 备用源各自独立的连通性检查，只测这一张卡片填的地址和账号
  const handleCheckExtraSource = async (
    index: number,
    source: OpenListExtraSource
  ) => {
    const name = (source.name || '').trim();
    if (!name) {
      showError('请先填写源名', showAlert);
      return;
    }
    if (!source.url || !source.username || !source.password) {
      showError(`OpenList 源「${name}」配置不完整`, showAlert);
      return;
    }
    setExtraSourceChecking((prev) => new Set(prev).add(index));
    try {
      const response = await fetch('/api/openlist/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: source.url,
          username: source.username,
          password: source.password,
        }),
      });

      const data = await readJsonResponse<any>(response, '管理设置');

      if (response.ok && data.success) {
        showSuccess(`「${name}」连接成功`, showAlert);
      } else {
        throw new Error(data.error || '连接失败');
      }
    } catch (error) {
      showError(
        `「${name}」${error instanceof Error ? error.message : '连接失败'}`,
        showAlert
      );
    } finally {
      setExtraSourceChecking((prev) => {
        const next = new Set(prev);
        next.delete(index);
        return next;
      });
    }
  };

  const failedVideoIds = useMemo(
    () => videos.filter((v) => v.failed && v.id).map((v) => String(v.id)),
    [videos]
  );

  const allCurrentPageSelected =
    videos.length > 0 &&
    videos.every((v) => selectedVideoIds.has(String(v.id)));
  const someCurrentPageSelected =
    videos.some((v) => selectedVideoIds.has(String(v.id))) &&
    !allCurrentPageSelected;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someCurrentPageSelected;
    }
  }, [someCurrentPageSelected]);

  const toggleSelectVideo = (id: string) => {
    setSelectedVideoIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAllCurrentPage = () => {
    if (allCurrentPageSelected) {
      setSelectedVideoIds(new Set());
    } else {
      setSelectedVideoIds(new Set(videos.map((v) => String(v.id))));
    }
  };

  const handleSelectFailedVideos = () => {
    if (failedVideoIds.length === 0) return;
    setSelectedVideoIds(new Set(failedVideoIds));
  };

  const handleBatchDeleteVideos = () => {
    const keys = videos
      .filter((v) => selectedVideoIds.has(String(v.id)))
      .map((v) => String(v.id));
    if (keys.length === 0 || batchDeleting) return;

    const previewTitles = videos
      .filter((v) => selectedVideoIds.has(String(v.id)))
      .slice(0, 3)
      .map((v) => `「${v.title}」`)
      .join('、');
    const suffix =
      keys.length > 3
        ? ` 等共 ${keys.length} 条记录`
        : ` 共 ${keys.length} 条记录`;

    showAlert({
      type: 'warning',
      title: '确认批量删除',
      message: `确定要删除 ${previewTitles}${suffix}吗？此操作不会删除网盘中的实际文件，只会从列表中移除。`,
      showConfirm: true,
      onConfirm: async () => {
        setBatchDeleting(true);
        try {
          const response = await fetch('/api/openlist/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ keys }),
          });

          const data = await readJsonResponse<any>(response, '管理设置');
          if (!response.ok) {
            throw new Error(data.error || '批量删除失败');
          }

          setSelectedVideoIds(new Set());
          showSuccess(
            data.message ||
              `已删除 ${data.deletedCount ?? keys.length} 条视频记录`,
            showAlert
          );
          await fetchVideos(true);
          void refreshConfig().catch(() => {});
        } catch (error) {
          showError(
            error instanceof Error ? error.message : '批量删除失败',
            showAlert
          );
        } finally {
          setBatchDeleting(false);
        }
      },
    });
  };

  const handleDeleteVideo = async (key: string, title: string) => {
    // 显示确认对话框，直接在 onConfirm 中执行删除操作
    showAlert({
      type: 'warning',
      title: '确认删除',
      message: `确定要删除视频记录"${title}"吗？此操作不会删除实际文件，只会从列表中移除。`,
      showConfirm: true,
      onConfirm: async () => {
        try {
          const response = await fetch('/api/openlist/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key }),
          });

          if (!response.ok) {
            const data = await readJsonResponse<any>(response, '管理设置');
            throw new Error(data.error || '删除失败');
          }

          showSuccess('删除成功', showAlert);
          await fetchVideos(true); // 强制从数据库重新读取
          void refreshConfig().catch(() => {}); // 刷新错误由 fetchConfig 显示
        } catch (error) {
          showError(
            error instanceof Error ? error.message : '删除失败',
            showAlert
          );
        }
      },
    });
  };

  const formatDate = (timestamp?: number) => {
    if (!timestamp) return '未刷新';
    return new Date(timestamp).toLocaleString('zh-CN');
  };

  return (
    <div
      className='apex-admin-fields space-y-6'
      data-admin-dirty={savedDraft !== null && savedDraft !== currentDraft}
    >
      <details className='apex-admin-config-group'>
        <summary>OpenList 使用说明</summary>
        <div className='space-y-1 text-sm text-apex-muted'>
          <p>
            • 私人影库功能需要配合 OpenList 使用，用于管理和播放您自己的视频文件
          </p>
          <p>
            • OpenList
            是一个开源的网盘聚合程序，支持多种存储后端（本地、阿里云盘、OneDrive
            等）
          </p>
          <p>
            • 配置后，系统会自动扫描指定目录下的视频文件夹，并通过 TMDB
            匹配元数据信息
          </p>
          <p>• 定时扫描间隔设置为 0 表示关闭自动扫描，最低间隔为 60 分钟</p>
          <p>• 视频文件夹名称为影片名称，精准命名可以提高 TMDB 匹配准确率</p>
        </div>
      </details>

      {/* 功能开关 */}
      <div className='flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700'>
        <div>
          <h3 className='text-sm font-medium text-gray-900 dark:text-gray-100'>
            启用私人影库功能
          </h3>
          <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
            关闭后将不显示私人影库入口，也不会执行定时扫描
          </p>
        </div>
        <AdminSwitch
          label='启用私人影库功能'
          checked={enabled}
          onChange={setEnabled}
        />
      </div>

      <SettingsPanels
        label='OpenList 管理'
        options={{
          connections: '连接设置',
          scan: '扫描设置',
          paths: '路径规则',
          videos: '视频管理',
        }}
        value={panel}
        onChange={setPanel}
      />
      <section
        aria-label='OpenList 配置'
        className='space-y-4'
        hidden={panel === 'videos'}
      >
        <div
          data-admin-tab='connections'
          hidden={panel !== 'connections'}
          className='apex-admin-config-group space-y-4'
        >
          <div className='space-y-4'>
            <div>
              <h3 className='text-sm font-medium text-gray-900 dark:text-gray-100'>
                主 OpenList 源
              </h3>
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                扫描与播放默认使用此源，路径不写「源名@」前缀即指向主源
              </p>
            </div>
            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                OpenList URL
              </label>
              <input
                type='text'
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={!enabled}
                placeholder='https://your-openlist-server.com'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed'
              />
            </div>

            <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
              <div className='apex-admin-field-row'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  账号
                </label>
                <input
                  type='text'
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  disabled={!enabled}
                  placeholder='admin'
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed'
                />
              </div>
              <div className='apex-admin-field-row'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  密码
                </label>
                <AdminSecretInput
                  autoComplete='new-password'
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={!enabled}
                  placeholder='password'
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed'
                />
              </div>
            </div>
          </div>

          <div className='flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700'>
            <div>
              <h3 className='text-sm font-medium text-gray-900 dark:text-white'>
                备用 OpenList 源列表
              </h3>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                可添加多个 OpenList
                {extraSources.length > 0
                  ? ` · 已配置 ${extraSources.length} 个`
                  : ''}
              </p>
            </div>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() => setExtraSourcesDialogOpen(true)}
              disabled={!enabled}
            >
              设置
            </ApexButton>
          </div>

          {extraSourcesDialogOpen &&
            createPortal(
              <div
                className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
                onClick={() => setExtraSourcesDialogOpen(false)}
                onTouchMove={(e) => e.preventDefault()}
                onWheel={(e) => e.preventDefault()}
                style={{ touchAction: 'none' }}
              >
                <div
                  className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in w-full max-w-2xl max-h-[85dvh] flex flex-col overflow-hidden rounded-xl border'
                  onClick={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  style={{ touchAction: 'auto' }}
                >
                  <div className='shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-gray-200 dark:border-gray-700'>
                    <div className='min-w-0'>
                      <h3 className='text-base font-semibold text-gray-900 dark:text-white'>
                        备用 OpenList 源列表
                      </h3>
                      <p className='mt-0.5 text-xs text-gray-500 dark:text-gray-400'>
                        可添加多个 OpenList
                      </p>
                    </div>
                    <button
                      type='button'
                      onClick={() => setExtraSourcesDialogOpen(false)}
                      className='min-w-11 min-h-11 flex-shrink-0 inline-flex items-center justify-center rounded-lg text-apex-muted hover:bg-apex-soft hover:text-apex-text transition-colors'
                      aria-label='关闭'
                    >
                      <X className='h-5 w-5' />
                    </button>
                  </div>

                  <div className='shrink-0 flex justify-end px-5 pt-3'>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      icon={<Plus className='h-4 w-4' aria-hidden='true' />}
                      iconPosition='start'
                      onClick={() => {
                        setExtraSources([
                          ...extraSources,
                          { name: '', url: '', username: '', password: '' },
                        ]);
                        // 新添加的卡片默认展开，便于直接编辑
                        setExtraSourceExpanded((prev) => {
                          const next = new Set(prev);
                          next.add(extraSources.length);
                          return next;
                        });
                      }}
                    >
                      添加
                    </ApexButton>
                  </div>

                  <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-2.5'>
                    {extraSources.length === 0 ? (
                      <p className='text-sm text-apex-muted text-center py-8'>
                        暂无配置，点击上方「添加」开始
                      </p>
                    ) : (
                      extraSources.map((source, index) => {
                        const expanded = extraSourceExpanded.has(index);
                        const fieldClass =
                          'w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-transparent focus:ring-2 focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100';
                        const updateSource = (
                          patch: Partial<OpenListExtraSource>
                        ) => {
                          setExtraSources((prev) =>
                            prev.map((item, i) =>
                              i === index ? { ...item, ...patch } : item
                            )
                          );
                        };
                        const removeSource = () => {
                          confirmAdminDelete(showAlert, hideAlert, {
                            target: source.name || 'OpenList 备用源',
                            description: '仅移除此备用源设置，保存配置后生效。',
                            onConfirm: () => {
                              setExtraSources((prev) =>
                                prev.filter((_, i) => i !== index)
                              );
                              // 删除后同步平移索引，避免展开 / 检查状态错位
                              setExtraSourceExpanded((prev) =>
                                shiftIndexSetAfterRemove(prev, index)
                              );
                              setExtraSourceChecking((prev) =>
                                shiftIndexSetAfterRemove(prev, index)
                              );
                            },
                          });
                        };
                        const collapseSource = () => {
                          if (!source.name.trim()) {
                            showError('源名不能为空', showAlert);
                            return;
                          }
                          setExtraSourceExpanded((prev) => {
                            const next = new Set(prev);
                            next.delete(index);
                            return next;
                          });
                        };
                        const checking = extraSourceChecking.has(index);
                        const checkButton = (
                          <ApexButton
                            type='button'
                            tone='surface'
                            size='sm'
                            pull={false}
                            onClick={() => {
                              void Promise.resolve(
                                handleCheckExtraSource(index, source)
                              ).catch(() => {});
                            }}
                            disabled={checking}
                            title={`检查「${source.name || '备用源'}」连通性`}
                            icon={
                              <Wifi
                                className={`h-3.5 w-3.5 ${checking ? 'animate-pulse' : ''}`}
                                aria-hidden='true'
                              />
                            }
                            iconPosition='start'
                            className={adminBtnTone.compact}
                          >
                            <span className='hidden md:inline'>
                              {checking ? '检查中' : '检测'}
                            </span>
                          </ApexButton>
                        );

                        const incomplete = (
                          <span className='text-amber-600 dark:text-amber-400'>
                            未填
                          </span>
                        );

                        return (
                          <div
                            key={index}
                            className='rounded-xl border border-gray-200 bg-gray-50/60 dark:border-gray-700 dark:bg-gray-800/40'
                          >
                            {expanded ? (
                              <div className='ptv-content-in'>
                                {/* 编辑态：源名 + 检测 / 完成 / 删除 */}
                                <div className='flex items-center gap-2 border-b border-gray-200 px-3 py-2 dark:border-gray-700'>
                                  <input
                                    type='text'
                                    value={source.name}
                                    onChange={(e) =>
                                      updateSource({ name: e.target.value })
                                    }
                                    placeholder='源名（如 115）'
                                    className='min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-900 focus:border-transparent focus:ring-2 focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                                  />
                                  {checkButton}
                                  <ApexButton
                                    type='button'
                                    tone='surface'
                                    size='sm'
                                    pull={false}
                                    onClick={collapseSource}
                                    title='完成'
                                    icon={
                                      <Check
                                        className='h-3.5 w-3.5'
                                        aria-hidden='true'
                                      />
                                    }
                                    iconPosition='start'
                                    className={`${adminBtnTone.compact} ${adminBtnTone.success}`}
                                  >
                                    <span className='hidden md:inline'>
                                      完成
                                    </span>
                                  </ApexButton>
                                  <ApexButton
                                    type='button'
                                    tone='surface'
                                    size='sm'
                                    pull={false}
                                    onClick={removeSource}
                                    title='删除'
                                    icon={
                                      <Trash2
                                        className='h-3.5 w-3.5'
                                        aria-hidden='true'
                                      />
                                    }
                                    iconPosition='start'
                                    className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
                                  >
                                    <span className='hidden md:inline'>
                                      删除
                                    </span>
                                  </ApexButton>
                                </div>
                                <div className='space-y-3 px-3 py-3'>
                                  <div>
                                    <label className='mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400'>
                                      OpenList URL
                                    </label>
                                    <input
                                      type='text'
                                      value={source.url}
                                      onChange={(e) =>
                                        updateSource({ url: e.target.value })
                                      }
                                      placeholder='https://another-openlist-server.com'
                                      className={fieldClass}
                                    />
                                  </div>
                                  <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
                                    <div>
                                      <label className='mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400'>
                                        账号
                                      </label>
                                      <input
                                        type='text'
                                        value={source.username}
                                        onChange={(e) =>
                                          updateSource({
                                            username: e.target.value,
                                          })
                                        }
                                        placeholder='admin'
                                        className={fieldClass}
                                      />
                                    </div>
                                    <div>
                                      <label className='mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400'>
                                        密码
                                      </label>
                                      <AdminSecretInput
                                        autoComplete='new-password'
                                        value={source.password}
                                        onChange={(e) =>
                                          updateSource({
                                            password: e.target.value,
                                          })
                                        }
                                        placeholder='password'
                                        className={fieldClass}
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              /* 展示卡：源名 + 地址 + 账号，右侧检测 / 编辑 / 删除 */
                              <div className='ptv-content-in flex items-start justify-between gap-3 px-4 py-3'>
                                <div className='min-w-0 flex-1'>
                                  <p className='truncate text-sm font-semibold text-gray-900 dark:text-gray-100'>
                                    {source.name}
                                  </p>
                                  <p className='mt-1 truncate text-xs text-gray-500 dark:text-gray-400'>
                                    {source.url ? (
                                      source.url
                                    ) : (
                                      <span className='text-amber-600 dark:text-amber-400'>
                                        未填地址
                                      </span>
                                    )}
                                  </p>
                                  <p className='mt-0.5 truncate text-xs text-apex-muted'>
                                    账号 {source.username || incomplete} · 密码{' '}
                                    {source.password ? '••••••' : incomplete}
                                  </p>
                                </div>
                                <div className='flex flex-shrink-0 items-center gap-1.5'>
                                  {checkButton}
                                  <ApexButton
                                    type='button'
                                    tone='surface'
                                    size='sm'
                                    pull={false}
                                    onClick={() =>
                                      setExtraSourceExpanded((prev) => {
                                        const next = new Set(prev);
                                        next.add(index);
                                        return next;
                                      })
                                    }
                                    title='编辑'
                                    icon={
                                      <Pencil
                                        className='h-3.5 w-3.5'
                                        aria-hidden='true'
                                      />
                                    }
                                    iconPosition='start'
                                    className={adminBtnTone.compact}
                                  >
                                    <span className='hidden md:inline'>
                                      编辑
                                    </span>
                                  </ApexButton>
                                  <ApexButton
                                    type='button'
                                    tone='surface'
                                    size='sm'
                                    pull={false}
                                    onClick={removeSource}
                                    title='删除'
                                    icon={
                                      <Trash2
                                        className='h-3.5 w-3.5'
                                        aria-hidden='true'
                                      />
                                    }
                                    iconPosition='start'
                                    className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
                                  >
                                    <span className='hidden md:inline'>
                                      删除
                                    </span>
                                  </ApexButton>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className='shrink-0 flex items-center justify-end gap-3 px-5 py-4 border-t border-gray-200 dark:border-gray-700'>
                    <ApexButton
                      type='button'
                      tone='primary'
                      size='md'
                      pull={false}
                      onClick={() => {
                        if (
                          extraSources.some(
                            (source) => !(source.name || '').trim()
                          )
                        ) {
                          showError('源名不能为空', showAlert);
                          return;
                        }
                        setExtraSourcesDialogOpen(false);
                      }}
                    >
                      完成
                    </ApexButton>
                  </div>
                </div>
              </div>,
              document.body
            )}
        </div>
        <div
          data-admin-tab='scan'
          hidden={panel !== 'scan'}
          className='apex-admin-config-group space-y-4'
        >
          <div className='apex-admin-field-row'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              根目录列表
            </label>
            <div className='space-y-2'>
              {rootPaths.map((path, index) => (
                <div key={index} className='flex gap-2'>
                  <div className='flex-1 min-w-0'>
                    <OpenListPathInput
                      value={path}
                      onChange={(value) => {
                        const newPaths = [...rootPaths];
                        newPaths[index] = value;
                        setRootPaths(newPaths);
                      }}
                      sourceNames={sourceNames}
                      disabled={!enabled}
                    />
                  </div>
                  {rootPaths.length > 1 && (
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => {
                        confirmAdminDelete(showAlert, hideAlert, {
                          target: rootPaths[index] || '扫描根目录',
                          description: '仅移除此扫描目录设置，保存配置后生效。',
                          onConfirm: () =>
                            setRootPaths((paths) =>
                              paths.filter((_, i) => i !== index)
                            ),
                        });
                      }}
                      disabled={!enabled}
                      className={`self-center ${adminBtnTone.danger}`}
                    >
                      删除
                    </ApexButton>
                  )}
                </div>
              ))}
              <ApexButton
                type='button'
                tone='surface'
                size='sm'
                pull={false}
                icon={<Plus className='h-4 w-4' aria-hidden='true' />}
                iconPosition='start'
                onClick={() => setRootPaths([...rootPaths, '/'])}
                disabled={!enabled}
                className='w-full'
              >
                添加根目录
              </ApexButton>
            </div>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              OpenList
              中的视频文件夹路径，可以配置多个根目录；可分别为每个根目录选择所在源
            </p>
          </div>

          <div className='apex-admin-field-row'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              离线下载目录
            </label>
            <OpenListPathInput
              value={offlineDownloadPath}
              onChange={setOfflineDownloadPath}
              sourceNames={sourceNames}
              disabled={!enabled}
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              动漫磁力等离线下载任务的保存目录，默认为根目录
              /；选择的源决定任务提交到哪个
              OpenList（「存到私人影库」弹窗可临时改选）
            </p>
          </div>

          <div className='apex-admin-field-row'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              定时扫描间隔（分钟）
            </label>
            <input
              type='number'
              value={scanInterval}
              onChange={(e) => setScanInterval(parseInt(e.target.value) || 0)}
              disabled={!enabled}
              placeholder='0'
              min='0'
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed'
            />
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              设置为 0 关闭定时扫描，最低 60 分钟
            </p>
          </div>

          <div className='apex-admin-field-row'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              扫描模式
            </label>
            <select
              value={scanMode}
              onChange={(e) =>
                setScanMode(e.target.value as 'torrent' | 'name' | 'hybrid')
              }
              disabled={!enabled}
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent disabled:opacity-50 disabled:cursor-not-allowed'
            >
              <option value='hybrid'>混合模式（推荐）</option>
              <option value='torrent'>种子库匹配</option>
              <option value='name'>名字匹配</option>
            </select>
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              混合模式：先用种子库匹配，失败后降级为名字匹配
            </p>
          </div>
        </div>
        <div
          data-admin-tab='paths'
          hidden={panel !== 'paths'}
          className='apex-admin-config-group space-y-4'
        >
          <div className='flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700'>
            <div>
              <h3 className='text-sm font-medium text-gray-900 dark:text-white'>
                禁用预览视频
              </h3>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                开启后将直接返回直连链接，不使用视频预览流
              </p>
            </div>
            <AdminSwitch
              label='禁用预览视频'
              checked={disableVideoPreview}
              onChange={setDisableVideoPreview}
              disabled={!enabled}
            />
          </div>

          <div className='flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700'>
            <div>
              <h3 className='text-sm font-medium text-gray-900 dark:text-white'>
                路径元信息
              </h3>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                可配置特定路径下的功能
                {pathMetaRows.length > 0
                  ? ` · 已配置 ${pathMetaRows.length} 条`
                  : ''}
              </p>
            </div>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() => setPathMetaDialogOpen(true)}
              disabled={!enabled}
            >
              设置
            </ApexButton>
          </div>

          {pathMetaDialogOpen &&
            createPortal(
              <div
                className='ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10000] flex items-center justify-center p-4'
                onClick={() => setPathMetaDialogOpen(false)}
                onTouchMove={(e) => e.preventDefault()}
                onWheel={(e) => e.preventDefault()}
                style={{ touchAction: 'none' }}
              >
                <div
                  className='apex-admin-dialog-shell ptv-modal-surface ptv-modal-in w-full max-w-3xl max-h-[85dvh] flex flex-col overflow-hidden rounded-xl border'
                  onClick={(e) => e.stopPropagation()}
                  onTouchMove={(e) => e.stopPropagation()}
                  onWheel={(e) => e.stopPropagation()}
                  style={{ touchAction: 'auto' }}
                >
                  <div className='shrink-0 flex items-center justify-between gap-3 px-5 py-4 border-b border-gray-200 dark:border-gray-700'>
                    <div className='min-w-0'>
                      <h3 className='text-base font-semibold text-gray-900 dark:text-white'>
                        路径元信息
                      </h3>
                      <p className='mt-0.5 text-xs text-gray-500 dark:text-gray-400'>
                        为特定目录下的影片统一设置分类、刷新与代理
                      </p>
                    </div>
                    <button
                      type='button'
                      onClick={() => setPathMetaDialogOpen(false)}
                      className='min-w-11 min-h-11 flex-shrink-0 inline-flex items-center justify-center rounded-lg text-apex-muted hover:bg-apex-soft hover:text-apex-text transition-colors'
                      aria-label='关闭'
                    >
                      <X className='h-5 w-5' />
                    </button>
                  </div>

                  <div className='shrink-0 px-5 pt-3'>
                    <div className='flex items-start gap-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 px-3 py-2.5 text-xs text-blue-700 dark:text-blue-300'>
                      <Info className='mt-px h-4 w-4 flex-shrink-0' />
                      <span>
                        填写目录路径即可作用于其下所有影片（如
                        /videos）；加「源名@」前缀只对指定源生效（如
                        115@/videos）。更具体的路径优先。改完后点「保存配置」才会生效。
                      </span>
                    </div>
                  </div>

                  <div className='shrink-0 flex justify-end px-5 pt-3'>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      icon={<Plus className='h-4 w-4' aria-hidden='true' />}
                      iconPosition='start'
                      onClick={() => {
                        setPathMetaRows((rows) => [
                          ...rows,
                          {
                            path: '',
                            category: '',
                            refresh14m: false,
                            proxyPlay: false,
                            proxyCacheMinutes: 60,
                          },
                        ]);
                        // 新添加的行默认展开，便于直接配置
                        setPathMetaExpanded((prev) => {
                          const next = new Set(prev);
                          next.add(pathMetaRows.length);
                          return next;
                        });
                      }}
                    >
                      添加
                    </ApexButton>
                  </div>

                  <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 space-y-2.5'>
                    {pathMetaRows.length === 0 ? (
                      <p className='text-sm text-apex-muted text-center py-8'>
                        暂无配置，点击下方「添加」开始
                      </p>
                    ) : (
                      pathMetaRows.map((row, index) => {
                        const expanded = pathMetaExpanded.has(index);
                        return (
                          <div
                            key={index}
                            className='rounded-xl border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900'
                          >
                            {/* 折叠头部：展开箭头 + 路径 + 删除 */}
                            <div
                              className={`flex items-center gap-2 bg-gray-50 px-2 py-2 dark:bg-gray-800/60 sm:px-3 ${expanded ? 'rounded-t-xl' : 'rounded-xl'}`}
                            >
                              <button
                                type='button'
                                onClick={() =>
                                  setPathMetaExpanded((prev) => {
                                    const next = new Set(prev);
                                    if (next.has(index)) {
                                      next.delete(index);
                                    } else {
                                      next.add(index);
                                    }
                                    return next;
                                  })
                                }
                                className='flex-shrink-0 rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-200 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-200'
                                aria-label={expanded ? '收起' : '展开'}
                              >
                                <ChevronDown
                                  className={`h-4 w-4 transition-transform duration-200 ${
                                    expanded ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>
                              <input
                                type='text'
                                value={row.path}
                                onChange={(e) => {
                                  const value = e.target.value;
                                  setPathMetaRows((rows) =>
                                    rows.map((r, i) =>
                                      i === index ? { ...r, path: value } : r
                                    )
                                  );
                                }}
                                placeholder='路径，如 /videos 或 115@/videos'
                                className='min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-900 focus:border-transparent focus:ring-2 focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                              />
                              <ApexButton
                                type='button'
                                tone='surface'
                                size='sm'
                                pull={false}
                                onClick={() =>
                                  confirmAdminDelete(showAlert, hideAlert, {
                                    target: '路径元信息设置',
                                    description:
                                      '仅移除此设置项，保存配置后生效。',
                                    onConfirm: () =>
                                      setPathMetaRows((rows) =>
                                        rows.filter((_, i) => i !== index)
                                      ),
                                  })
                                }
                                icon={
                                  <Trash2
                                    className='h-3.5 w-3.5 md:hidden'
                                    aria-hidden='true'
                                  />
                                }
                                iconPosition='start'
                                className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
                                aria-label='删除'
                              >
                                <span className='hidden md:inline'>删除</span>
                              </ApexButton>
                            </div>

                            {/* 展开配置区：分类、自动刷新、代理播放、代理缓存时长 */}
                            {expanded && (
                              <div className='ptv-content-in space-y-3 border-t border-gray-200 px-3 py-3 dark:border-gray-700'>
                                <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
                                  <div>
                                    <label className='mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400'>
                                      分类
                                    </label>
                                    <input
                                      type='text'
                                      value={row.category}
                                      onChange={(e) => {
                                        const value = e.target.value;
                                        setPathMetaRows((rows) =>
                                          rows.map((r, i) =>
                                            i === index
                                              ? { ...r, category: value }
                                              : r
                                          )
                                        );
                                      }}
                                      placeholder='分类，如 动漫'
                                      className='w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-transparent focus:ring-2 focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                                    />
                                  </div>

                                  <div>
                                    <label className='mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400'>
                                      代理缓存时长（分钟）
                                    </label>
                                    <input
                                      type='number'
                                      min={1}
                                      max={1440}
                                      value={row.proxyCacheMinutes}
                                      onChange={(e) => {
                                        const value = parseInt(
                                          e.target.value,
                                          10
                                        );
                                        setPathMetaRows((rows) =>
                                          rows.map((r, i) =>
                                            i === index
                                              ? {
                                                  ...r,
                                                  proxyCacheMinutes:
                                                    Number.isFinite(value)
                                                      ? value
                                                      : 60,
                                                }
                                              : r
                                          )
                                        );
                                      }}
                                      placeholder='60'
                                      className='w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-transparent focus:ring-2 focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                                    />
                                  </div>
                                </div>

                                <div className='divide-y divide-gray-100 rounded-lg border border-gray-100 dark:divide-gray-800 dark:border-gray-800'>
                                  <div className='flex items-center justify-between gap-3 px-3 py-2.5'>
                                    <span className='text-sm text-gray-700 dark:text-gray-300'>
                                      播放自动刷新
                                      <span className='block text-xs text-apex-muted'>
                                        播放时约 14 分钟自动刷新链接
                                      </span>
                                    </span>
                                    <AdminSwitch
                                      label='播放自动刷新'
                                      checked={Boolean(row.refresh14m)}
                                      onChange={(checked) =>
                                        setPathMetaRows((rows) =>
                                          rows.map((r, i) =>
                                            i === index
                                              ? { ...r, refresh14m: checked }
                                              : r
                                          )
                                        )
                                      }
                                    />
                                  </div>

                                  <div className='flex items-center justify-between gap-3 px-3 py-2.5'>
                                    <span className='text-sm text-gray-700 dark:text-gray-300'>
                                      代理播放
                                      <span className='block text-xs text-apex-muted'>
                                        播放链接通过服务器代理
                                      </span>
                                    </span>
                                    <AdminSwitch
                                      label='代理播放'
                                      checked={Boolean(row.proxyPlay)}
                                      onChange={(checked) =>
                                        setPathMetaRows((rows) =>
                                          rows.map((r, i) =>
                                            i === index
                                              ? { ...r, proxyPlay: checked }
                                              : r
                                          )
                                        )
                                      }
                                    />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className='shrink-0 flex items-center justify-end gap-3 px-5 py-4 border-t border-gray-200 dark:border-gray-700'>
                    <ApexButton
                      type='button'
                      tone='primary'
                      size='md'
                      pull={false}
                      onClick={() => {
                        if (
                          pathMetaRows.some((row) => !(row.path || '').trim())
                        ) {
                          showError('路径不能为空', showAlert);
                          return;
                        }
                        setPathMetaDialogOpen(false);
                      }}
                    >
                      完成
                    </ApexButton>
                  </div>
                </div>
              </div>,
              document.body
            )}
        </div>
        <div className='apex-admin-action-bar'>
          <p className='mr-auto text-xs text-apex-muted'>
            一次保存连接、扫描和路径规则的修改。
          </p>
          {panel === 'connections' && (
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              icon={
                isLoading('checkOpenList') ? (
                  <Loader2
                    className='h-4 w-4 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={() => {
                void Promise.resolve(handleCheckConnectivity()).catch(() => {});
              }}
              disabled={
                !enabled ||
                !url ||
                !username ||
                !password ||
                isLoading('checkOpenList')
              }
            >
              {isLoading('checkOpenList') ? '测试中…' : '测试主源连接'}
            </ApexButton>
          )}
          <ApexButton
            type='button'
            tone='primary'
            size='md'
            pull={false}
            icon={
              isLoading('saveOpenList') ? (
                <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
              ) : undefined
            }
            iconPosition='start'
            onClick={() => handleSave().catch(() => {})}
            disabled={isLoading('saveOpenList')}
          >
            {isLoading('saveOpenList') ? '保存中...' : '保存修改'}
          </ApexButton>
        </div>
      </section>

      <div
        data-admin-tab='videos'
        hidden={panel !== 'videos'}
        className='space-y-4'
      >
        {savedOpenList?.Enabled &&
        savedOpenList.URL &&
        savedOpenList.Username &&
        savedOpenList.Password ? (
          <div className='space-y-4'>
            <p className='text-xs text-apex-muted'>
              视频管理使用已保存的连接和扫描设置。
            </p>
            <div className='apex-openlist-video-toolbar'>
              <div className='apex-openlist-video-heading'>
                <h3 className='text-lg font-medium text-gray-900 dark:text-gray-100'>
                  视频列表
                </h3>
                <div className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                  <NumberFlowGroup>
                    <span>
                      资源数:{' '}
                      <AnimatedNumber
                        value={config?.OpenListConfig?.ResourceCount || 0}
                      />
                    </span>
                    {videoSearchQuery && (
                      <>
                        <span className='mx-2'>|</span>
                        <span>
                          匹配: <AnimatedNumber value={videoTotal} /> 条
                        </span>
                      </>
                    )}
                  </NumberFlowGroup>
                  <span className='mx-2'>|</span>
                  <span>
                    上次更新:{' '}
                    {formatDate(config?.OpenListConfig?.LastRefreshTime || 0)}
                  </span>
                </div>
              </div>

              <div className='apex-openlist-video-controls'>
                <form
                  onSubmit={handleVideoSearchSubmit}
                  className='apex-openlist-video-search-form'
                >
                  <div data-glass-host className='apex-admin-glass-search'>
                    <GlassLayer material='tinted' swell={false} pull={false} />
                    <Search
                      className='relative z-[1] h-4 w-4 shrink-0 text-apex-muted'
                      aria-hidden='true'
                    />
                    <input
                      type='text'
                      value={videoSearchInput}
                      onChange={(e) => setVideoSearchInput(e.target.value)}
                      placeholder='搜索片名或网盘目录路径...'
                      aria-label='搜索 OpenList 视频列表'
                      disabled={refreshing}
                      className='apex-admin-glass-search-input'
                    />
                    {videoSearchInput && (
                      <button
                        type='button'
                        onClick={handleClearVideoSearch}
                        disabled={refreshing}
                        aria-label='清空搜索'
                        title='清空'
                        className="relative z-[1] inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-apex-muted hover:bg-black/5 dark:hover:bg-white/10 hover:text-apex-text transition-colors after:content-[''] after:absolute after:-inset-2"
                      >
                        <X className='h-3.5 w-3.5' aria-hidden='true' />
                      </button>
                    )}
                  </div>
                  <ApexButton
                    type='submit'
                    tone='surface'
                    size='md'
                    iconOnly
                    pull={false}
                    disabled={refreshing || videosLoading}
                    aria-label='搜索视频列表'
                    title='搜索'
                    icon={<Search className='h-4 w-4' aria-hidden='true' />}
                  />
                </form>

                <div className='apex-openlist-video-actions'>
                  {failedVideoIds.length > 0 && (
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='md'
                      pull={false}
                      onClick={handleSelectFailedVideos}
                      disabled={refreshing || videosLoading || batchDeleting}
                      className={adminBtnTone.warning}
                    >
                      选中失败项 ({failedVideoIds.length})
                    </ApexButton>
                  )}
                  {selectedVideoIds.size > 0 && (
                    <>
                      <ApexButton
                        type='button'
                        tone='surface'
                        size='md'
                        pull={false}
                        onClick={() => setSelectedVideoIds(new Set())}
                        disabled={batchDeleting}
                      >
                        取消选择
                      </ApexButton>
                      <ApexButton
                        type='button'
                        tone='surface'
                        size='md'
                        pull={false}
                        onClick={handleBatchDeleteVideos}
                        disabled={refreshing || videosLoading || batchDeleting}
                        className={adminBtnTone.danger}
                      >
                        {batchDeleting
                          ? '删除中...'
                          : `批量删除 (${selectedVideoIds.size})`}
                      </ApexButton>
                    </>
                  )}
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={() => {
                      void Promise.resolve(handleRefresh(true)).catch(() => {});
                    }}
                    disabled={refreshing || videosLoading || batchDeleting}
                    className={adminBtnTone.warning}
                  >
                    {refreshing ? '扫描中...' : '重新扫描'}
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='primary'
                    size='md'
                    pull={false}
                    onClick={() => {
                      void Promise.resolve(handleRefresh(false)).catch(
                        () => {}
                      );
                    }}
                    disabled={refreshing || videosLoading || batchDeleting}
                  >
                    {refreshing ? '扫描中...' : '立即扫描'}
                  </ApexButton>
                </div>
              </div>
            </div>

            {refreshing && scanProgress && (
              <div className='bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4 mb-4'>
                <NumberFlowGroup>
                  <div className='flex flex-wrap items-center justify-between gap-2 mb-2'>
                    <span className='text-sm font-medium text-blue-900 dark:text-blue-100 tabular-nums'>
                      {scanProgress.phase === 'preparing' ? (
                        '准备扫描目录中...'
                      ) : scanProgress.phase === 'finalizing' ? (
                        '正在保存扫描结果...'
                      ) : (
                        <>
                          扫描进度:{' '}
                          <AnimatedNumber value={scanProgress.current} /> /{' '}
                          <AnimatedNumber value={scanProgress.total} />
                        </>
                      )}
                    </span>
                    <div className='flex items-center gap-3'>
                      {scanProgress.total > 0 && (
                        <span className='text-sm font-medium text-blue-700 dark:text-blue-300 tabular-nums'>
                          <AnimatedNumber
                            value={Math.round(
                              (scanProgress.current / scanProgress.total) * 100
                            )}
                            suffix='%'
                          />
                        </span>
                      )}
                      <ApexButton
                        type='button'
                        tone='surface'
                        size='sm'
                        pull={false}
                        onClick={handleStopRefresh}
                        disabled={
                          scanStopping || scanProgress.phase === 'finalizing'
                        }
                        className={adminBtnTone.danger}
                      >
                        {scanStopping ? '正在停止...' : '停止扫描'}
                      </ApexButton>
                    </div>
                  </div>
                </NumberFlowGroup>
                <div className='w-full bg-blue-200 dark:bg-blue-800 rounded-full h-2 mb-2 overflow-hidden'>
                  <div
                    className={`bg-blue-600 dark:bg-blue-500 h-2 rounded-full transition-[width] duration-300 ${
                      scanProgress.phase === 'preparing'
                        ? 'animate-pulse w-1/3'
                        : ''
                    }`}
                    style={
                      scanProgress.phase === 'preparing'
                        ? undefined
                        : {
                            width: `${
                              scanProgress.total > 0
                                ? Math.min(
                                    100,
                                    (scanProgress.current /
                                      scanProgress.total) *
                                      100
                                  )
                                : 100
                            }%`,
                          }
                    }
                  />
                </div>
                <div className='flex flex-wrap items-center justify-between gap-2 text-xs text-blue-700 dark:text-blue-300'>
                  {scanProgress.currentFolder && (
                    <p className='truncate min-w-0 flex-1'>
                      正在处理: {scanProgress.currentFolder}
                    </p>
                  )}
                  {scanProgress.phase === 'scanning' && (
                    <NumberFlowGroup>
                      <span className='shrink-0 tabular-nums opacity-85'>
                        新增{' '}
                        <AnimatedNumber value={scanProgress.newCount || 0} /> ·
                        更新{' '}
                        <AnimatedNumber
                          value={scanProgress.updatedCount || 0}
                        />{' '}
                        · 失败{' '}
                        <AnimatedNumber value={scanProgress.errorCount || 0} />
                      </span>
                    </NumberFlowGroup>
                  )}
                </div>
              </div>
            )}

            {refreshing || videosLoading ? (
              <div className='text-center py-8 text-gray-500 dark:text-gray-400'>
                加载中...
              </div>
            ) : videos.length > 0 ? (
              <div className='apex-admin-table-scroll border border-gray-200 dark:border-gray-700 rounded-lg max-h-[28rem] overflow-y-auto overflow-x-auto relative'>
                <table className='min-w-full divide-y divide-gray-200 dark:divide-gray-700'>
                  <thead className='bg-gray-50 dark:bg-gray-800 sticky top-0 z-10'>
                    <tr>
                      <th className='w-12 pl-4 pr-2 py-3 text-center'>
                        <input
                          ref={selectAllCheckboxRef}
                          type='checkbox'
                          checked={allCurrentPageSelected}
                          onChange={toggleSelectAllCurrentPage}
                          disabled={batchDeleting}
                          aria-label='全选当前页视频'
                          className='h-4 w-4 rounded border-gray-300 dark:border-gray-600 cursor-pointer align-middle'
                        />
                      </th>
                      <th className='px-4 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                        标题
                      </th>
                      <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                        状态
                      </th>
                      <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                        类型
                      </th>
                      <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                        季度
                      </th>
                      <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                        年份
                      </th>
                      <th className='px-6 py-3 text-left text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                        评分
                      </th>
                      <th className='px-6 py-3 text-right text-xs font-medium text-gray-500 dark:text-gray-400 uppercase tracking-wider'>
                        操作
                      </th>
                    </tr>
                  </thead>
                  <tbody className='divide-y divide-gray-200 dark:divide-gray-700'>
                    {videos.map((video) => {
                      const videoKey = String(video.id);
                      const isSelected = selectedVideoIds.has(videoKey);
                      return (
                        <tr
                          key={video.id}
                          className={
                            isSelected
                              ? 'bg-blue-50/70 dark:bg-blue-900/20'
                              : video.failed
                                ? 'bg-red-50 dark:bg-red-900/10'
                                : ''
                          }
                        >
                          <td className='w-12 pl-4 pr-2 py-4 text-center'>
                            <input
                              type='checkbox'
                              checked={isSelected}
                              onChange={() => toggleSelectVideo(videoKey)}
                              disabled={batchDeleting}
                              aria-label={`选择 ${video.title}`}
                              className='h-4 w-4 rounded border-gray-300 dark:border-gray-600 cursor-pointer align-middle'
                            />
                          </td>
                          <td className='px-4 py-4 text-sm text-gray-900 dark:text-gray-100'>
                            <div
                              className='apex-admin-url-cell'
                              title={video.title}
                            >
                              {video.title}
                            </div>
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap text-sm'>
                            {video.failed ? (
                              <span className='inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-200'>
                                匹配失败
                              </span>
                            ) : (
                              <span className='inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'>
                                正常
                              </span>
                            )}
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400'>
                            {video.mediaType === 'movie' ? '电影' : '剧集'}
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400'>
                            {video.seasonNumber ? (
                              <span
                                className='inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200'
                                title={
                                  video.seasonName ||
                                  `第${video.seasonNumber}季`
                                }
                              >
                                S{video.seasonNumber}
                              </span>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400'>
                            {video.releaseDate
                              ? video.releaseDate.split('-')[0]
                              : '-'}
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap text-sm text-gray-500 dark:text-gray-400'>
                            {video.voteAverage > 0
                              ? video.voteAverage.toFixed(1)
                              : '-'}
                          </td>
                          <td className='px-6 py-4 whitespace-nowrap text-right text-sm'>
                            <div className='flex gap-2 justify-end'>
                              {!video.failed && (
                                <ApexButton
                                  type='button'
                                  tone='surface'
                                  size='sm'
                                  pull={false}
                                  onClick={() =>
                                    handleRefreshVideo(video.folder)
                                  }
                                  className={adminBtnTone.compact}
                                >
                                  刷新
                                </ApexButton>
                              )}
                              <ApexButton
                                type='button'
                                tone='surface'
                                size='sm'
                                pull={false}
                                onClick={() => {
                                  console.log('Video object:', video);
                                  console.log(
                                    'Video poster field:',
                                    video.poster
                                  );
                                  setSelectedVideo(video);
                                  setCorrectDialogOpen(true);
                                }}
                                className={`${adminBtnTone.compact} ${
                                  video.failed
                                    ? adminBtnTone.warning
                                    : adminBtnTone.success
                                }`}
                              >
                                {video.failed ? '立即纠错' : '纠错'}
                              </ApexButton>
                              <ApexButton
                                type='button'
                                tone='surface'
                                size='sm'
                                pull={false}
                                onClick={() =>
                                  handleDeleteVideo(video.id, video.title)
                                }
                                className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
                              >
                                删除
                              </ApexButton>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className='text-center py-8 text-gray-500 dark:text-gray-400 space-y-3'>
                <p>
                  {videoSearchQuery
                    ? `未找到匹配「${videoSearchQuery}」的视频`
                    : '暂无视频，请点击"立即扫描"扫描视频库'}
                </p>
                {videoSearchQuery && (
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={handleClearVideoSearch}
                  >
                    清空搜索
                  </ApexButton>
                )}
              </div>
            )}
            {videoTotal > 0 && (
              <div className='flex flex-wrap items-center justify-between gap-3 text-sm text-gray-500 dark:text-gray-400'>
                <NumberFlowGroup>
                  <span>
                    共 <AnimatedNumber value={videoTotal} /> 条，每页{' '}
                    {videoPageSize} 条，第 <AnimatedNumber value={videoPage} />{' '}
                    / <AnimatedNumber value={videoTotalPages} /> 页
                  </span>
                </NumberFlowGroup>
                <div className='flex gap-2'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => fetchVideos(true, videoPage - 1)}
                    disabled={refreshing || videosLoading || videoPage <= 1}
                    className={adminBtnTone.compact}
                  >
                    上一页
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => fetchVideos(true, videoPage + 1)}
                    disabled={
                      refreshing ||
                      videosLoading ||
                      videoPage >= videoTotalPages
                    }
                    className={adminBtnTone.compact}
                  >
                    下一页
                  </ApexButton>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className='apex-admin-config-group text-sm text-apex-muted'>
            请先启用私人影库，填写主源连接信息并保存修改。
          </p>
        )}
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

      {/* 纠错对话框 */}
      {selectedVideo && (
        <CorrectDialog
          isOpen={correctDialogOpen}
          onClose={() => setCorrectDialogOpen(false)}
          videoKey={selectedVideo.id}
          currentTitle={selectedVideo.title}
          currentVideo={{
            tmdbId: selectedVideo.tmdbId,
            doubanId: selectedVideo.doubanId,
            poster: selectedVideo.poster,
            releaseDate: selectedVideo.releaseDate,
            overview: selectedVideo.overview,
            voteAverage: selectedVideo.voteAverage,
            mediaType: selectedVideo.mediaType,
            seasonNumber: selectedVideo.seasonNumber,
            seasonName: selectedVideo.seasonName,
          }}
          onCorrect={handleCorrectSuccess}
        />
      )}
    </div>
  );
};

const diskLabels = {
  Quark: '夸克网盘',
  Mobile: '移动云盘',
  Baidu: '百度网盘',
  Tianyi: '天翼云盘',
  Pan123: '123网盘',
  UC: 'UC网盘',
  Pan115: '115网盘',
};
type DiskKey = keyof typeof diskLabels;
const diskKeys = Object.keys(diskLabels) as DiskKey[];
type DiskDraft = {
  Enabled: boolean;
  Cookie?: string;
  Account?: string;
  Authorization?: string;
  Password?: string;
  Token?: string;
  SavePath?: string;
  PlayMode?: 'direct_first' | 'transcode_first';
  MultiThreadPlayback?: boolean;
};

function diskDraft(key: DiskKey, source?: DiskDraft): DiskDraft {
  const Enabled = Boolean(source?.Enabled);
  switch (key) {
    case 'Mobile':
      return { Enabled, Authorization: source?.Authorization || '' };
    case 'Tianyi':
    case 'Pan123':
      return {
        Enabled,
        Account: source?.Account || '',
        Password: source?.Password || '',
      };
    case 'Quark':
      return {
        Enabled,
        Cookie: source?.Cookie || '',
        SavePath: source?.SavePath || '/',
        PlayMode:
          source?.PlayMode === 'direct_first'
            ? 'direct_first'
            : 'transcode_first',
        MultiThreadPlayback: Boolean(source?.MultiThreadPlayback),
      };
    case 'UC':
      return {
        Enabled,
        Cookie: source?.Cookie || '',
        Token: source?.Token || '',
        SavePath: source?.SavePath || '/',
      };
    default:
      return { Enabled, Cookie: source?.Cookie || '' };
  }
}

export const NetDiskConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  // 每个网盘仅提交自身的配置，刷新后其他网盘仍使用各自的待保存草稿。
  const [changes, setChanges] = useState<Partial<Record<DiskKey, DiskDraft>>>(
    {}
  );
  const [pending, setPending] = useState<DiskKey | null>(null);
  const [checking, setChecking] = useState<DiskKey | null>(null);

  const submit = async (
    key: DiskKey,
    draft: DiskDraft,
    action: 'save' | 'validate'
  ) => {
    const saving = action === 'save';
    const busy = saving ? setPending : setChecking;
    busy(key);
    try {
      if (!config) throw new Error('配置未加载');
      const response = await fetch('/api/admin/netdisk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(saving ? { 'If-Match': getAdminConfigVersion(config) } : {}),
        },
        body: JSON.stringify({
          action,
          provider: key.toLowerCase(),
          [key]: draft,
        }),
      });
      const data = await readJsonResponse<{ message?: string; error?: string }>(
        response,
        '网盘与转存'
      );
      if (!response.ok)
        throw adminConfigSaveError(response.status, data.error || '操作失败');
      if (saving) {
        await refreshConfig();
        setChanges((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        showSuccess(`${diskLabels[key]}设置已保存`, showAlert);
      } else {
        showSuccess(data.message || '验证完成', showAlert);
      }
    } catch (error) {
      showError(error instanceof Error ? error.message : '操作失败', showAlert);
    } finally {
      busy(null);
    }
  };

  return (
    <div className='apex-admin-fields space-y-4'>
      <p className='text-sm text-apex-muted'>
        各网盘独立保存，其他网盘未提交的修改会保留在本页。网盘搜索结果中的播放与转存还受用户组权限限制。
      </p>
      {diskKeys.map((key) => {
        const label = diskLabels[key];
        const saved = diskDraft(key, config?.NetDiskConfig?.[key]);
        const draft = changes[key] ?? saved;
        const dirty = Boolean(changes[key]);
        const update = (patch: Partial<DiskDraft>) => {
          const next = { ...draft, ...patch };
          setChanges((prev) => ({
            ...prev,
            [key]:
              JSON.stringify(next) === JSON.stringify(saved) ? undefined : next,
          }));
        };
        const ready =
          'Account' in draft
            ? draft.Account && draft.Password
            : 'Authorization' in draft
              ? draft.Authorization
              : draft.Cookie;
        const editable = draft.Enabled && pending !== key;
        const field = (
          name: Exclude<
            keyof DiskDraft,
            'Enabled' | 'MultiThreadPlayback' | 'PlayMode'
          >,
          title: string,
          placeholder: string,
          secret = false
        ) => {
          const Input = secret ? AdminSecretInput : 'input';
          return (
            <div className='apex-admin-field-row'>
              <label className='block font-medium' htmlFor={key + name}>
                {title}
              </label>
              <Input
                id={key + name}
                autoComplete='off'
                value={draft[name] ?? ''}
                onChange={(event) => update({ [name]: event.target.value })}
                disabled={!editable}
                placeholder={placeholder}
                className='w-full border px-3 py-2'
              />
            </div>
          );
        };
        return (
          <details
            key={key}
            data-admin-dirty={dirty}
            className='apex-admin-config-group'
          >
            <summary className='cursor-pointer font-semibold'>
              <span>{label}</span>
              <span className='text-xs font-normal text-apex-muted'>
                {dirty
                  ? '未保存'
                  : draft.Enabled
                    ? ready
                      ? '已启用'
                      : '待补全'
                    : '未启用'}
              </span>
            </summary>
            <div className='space-y-4 pt-3'>
              <div className='flex items-center justify-between gap-3'>
                <div>
                  <h3 className='text-sm font-medium'>启用{label}</h3>
                  <p className='text-xs text-apex-muted'>
                    开启后，网盘搜索中的{label}资源可立即播放
                    {key === 'Quark' && '或转存'}。
                  </p>
                </div>
                <AdminSwitch
                  label={`启用${label}`}
                  checked={draft.Enabled}
                  disabled={pending === key}
                  onChange={(Enabled) => update({ Enabled })}
                />
              </div>
              {key === 'Tianyi' && (
                <p className='text-sm text-apex-muted'>
                  设备锁可能影响天翼云盘登录，请检查账号验证状态。
                </p>
              )}
              {'Account' in draft ? (
                <>
                  {field(
                    'Account',
                    '账号',
                    key === 'Tianyi'
                      ? '手机号 / 邮箱 / 天翼账号'
                      : '输入网盘账号'
                  )}
                  {field('Password', '密码', '输入网盘密码', true)}
                </>
              ) : key === 'Mobile' ? (
                field(
                  'Authorization',
                  '验证头',
                  '粘贴移动云盘 Authorization',
                  true
                )
              ) : (
                field('Cookie', 'Cookie', `粘贴${label} Cookie`, true)
              )}
              {key === 'UC' &&
                field(
                  'Token',
                  'Open API Token（可选）',
                  '填写后优先尝试原画地址',
                  true
                )}
              {'SavePath' in draft &&
                field(
                  'SavePath',
                  key === 'UC' ? '临时转存位置' : '转存位置',
                  '/影视'
                )}
              {key === 'Quark' && (
                <>
                  <div className='apex-admin-field-row'>
                    <label htmlFor='quark-mode' className='block font-medium'>
                      播放方式
                    </label>
                    <select
                      id='quark-mode'
                      value={draft.PlayMode}
                      disabled={!editable}
                      className='w-full border px-3 py-2'
                      onChange={(event) =>
                        update({
                          PlayMode:
                            event.target.value === 'direct_first'
                              ? 'direct_first'
                              : 'transcode_first',
                        })
                      }
                    >
                      <option value='direct_first'>直链优先</option>
                      <option value='transcode_first'>转码优先</option>
                    </select>
                    <p className='text-xs text-apex-muted'>
                      直链优先使用原画下载地址，转码优先使用夸克转码播放地址。
                    </p>
                  </div>
                  <div className='flex items-center justify-between gap-3'>
                    <div>
                      <h3 className='text-sm font-medium'>多线程播放</h3>
                      <p className='text-xs text-apex-muted'>
                        开启后，代理会把播放器请求的 Range 拆分并发拉取。
                      </p>
                    </div>
                    <AdminSwitch
                      label='多线程播放'
                      checked={Boolean(draft.MultiThreadPlayback)}
                      onChange={(MultiThreadPlayback) =>
                        update({ MultiThreadPlayback })
                      }
                      disabled={!editable}
                    />
                  </div>
                </>
              )}
              <div className='apex-admin-action-bar'>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  disabled={!editable || !ready || checking !== null}
                  onClick={() => void submit(key, draft, 'validate')}
                >
                  {checking === key
                    ? '验证中…'
                    : key === 'Mobile' || key === 'Baidu'
                      ? '校验格式'
                      : '验证凭据'}
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  disabled={pending !== null || checking === key || !dirty}
                  onClick={() => void submit(key, draft, 'save')}
                >
                  {pending === key ? '保存中…' : `保存${label}`}
                </ApexButton>
              </div>
            </div>
          </details>
        );
      })}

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

// Emby 媒体库配置组件 - 多源管理版本
export const EmbyConfigComponent = ({
  role,
  config,
  refreshConfig,
}: {
  role: 'owner' | 'admin' | null;
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();

  // 源列表状态
  const [sources, setSources] = useState<any[]>([]);
  const [editingSource, setEditingSource] = useState<any | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [selectedSources, setSelectedSources] = useState<Set<string>>(
    new Set()
  );

  // 表单状态
  const [formData, setFormData] = useState({
    key: '',
    name: '',
    enabled: true,
    ServerURL: '',
    ApiKey: '',
    Username: '',
    Password: '',
    UserId: '',
    isDefault: false,
    // 高级选项
    removeEmbyPrefix: false,
    appendMediaSourceId: false,
    transcodeMp4: false,
    proxyPlay: false,
    customUserAgent: '',
    embyAuthorizationHeader: '',
  });
  const [authMode, setAuthMode] = useState<'apikey' | 'password'>('apikey');

  // 从配置加载源列表
  useEffect(() => {
    if (config?.EmbyConfig?.Sources) {
      setSources(config.EmbyConfig.Sources);
    } else if (config?.EmbyConfig?.ServerURL) {
      // 兼容旧格式
      setSources([
        {
          key: 'default',
          name: 'Emby',
          enabled: config.EmbyConfig.Enabled || false,
          ServerURL: config.EmbyConfig.ServerURL,
          ApiKey: config.EmbyConfig.ApiKey,
          Username: config.EmbyConfig.Username,
          Password: config.EmbyConfig.Password,
          UserId: config.EmbyConfig.UserId,
          embyAuthorizationHeader: config.EmbyConfig.embyAuthorizationHeader,
          isDefault: true,
        },
      ]);
    }
  }, [config]);

  // 重置表单
  const resetForm = () => {
    setFormData({
      key: '',
      name: '',
      enabled: true,
      ServerURL: '',
      ApiKey: '',
      Username: '',
      Password: '',
      UserId: '',
      isDefault: false,
      // 高级选项
      removeEmbyPrefix: false,
      appendMediaSourceId: false,
      transcodeMp4: false,
      proxyPlay: false,
      customUserAgent: '',
      embyAuthorizationHeader: '',
    });
    setAuthMode('apikey');
    setEditingSource(null);
    setShowAddForm(false);
  };

  // 开始编辑
  const handleEdit = (source: any) => {
    setFormData({ ...source });
    // 根据现有配置判断认证方式
    if (source.ApiKey) {
      setAuthMode('apikey');
    } else if (source.Username) {
      setAuthMode('password');
    } else {
      setAuthMode('apikey');
    }
    setEditingSource(source);
    setShowAddForm(false);
  };

  // 开始添加
  const handleAdd = () => {
    resetForm();
    setShowAddForm(true);
  };

  // 保存源（添加或更新）
  const handleSave = async () => {
    // 验证必填字段
    if (!formData.key || !formData.name || !formData.ServerURL) {
      showError('请填写必填字段：标识符、名称、服务器地址', showAlert);
      return;
    }

    // 根据认证方式验证必填字段
    if (authMode === 'apikey') {
      if (!formData.ApiKey || !formData.UserId) {
        showError('使用密钥认证时，API Key 和用户 ID 为必填项', showAlert);
        return;
      }
    } else if (authMode === 'password') {
      if (!formData.Username) {
        showError('使用账号认证时，用户名为必填项', showAlert);
        return;
      }
    }

    // 验证key唯一性
    if (!editingSource && sources.some((s) => s.key === formData.key)) {
      showError('标识符已存在，请使用其他标识符', showAlert);
      return;
    }

    await withLoading('saveEmbySource', async () => {
      try {
        let newSources;
        if (editingSource) {
          // 更新现有源
          newSources = sources.map((s) =>
            s.key === editingSource.key ? formData : s
          );
        } else {
          // 添加新源
          newSources = [...sources, formData];
        }

        // 保存到配置
        const response = await fetch('/api/admin/config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': getAdminConfigVersion(config),
          },
          body: JSON.stringify({
            ...config,
            EmbyConfig: {
              Sources: newSources,
            },
          }),
        });

        if (!response.ok) {
          throw adminConfigSaveError(response.status, '保存失败');
        }

        await refreshConfig();
        resetForm();
        showSuccess(editingSource ? '更新成功' : '添加成功', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '保存失败',
          showAlert
        );
      }
    });
  };

  // 删除源
  const handleDelete = async (source: any) => {
    confirmAdminDelete(showAlert, hideAlert, {
      target: source.name || 'Emby 源',
      description: '仅删除此媒体源配置，不会删除服务器中的媒体文件。',
      onConfirm: async () => {
        await withLoading('deleteEmbySource', async () => {
          try {
            const newSources = sources.filter((s) => s.key !== source.key);

            const response = await fetch('/api/admin/config', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'If-Match': getAdminConfigVersion(config),
              },
              body: JSON.stringify({
                ...config,
                EmbyConfig: {
                  Sources: newSources,
                },
              }),
            });

            if (!response.ok) {
              throw adminConfigSaveError(response.status, '删除失败');
            }

            await refreshConfig();
            showSuccess('删除成功', showAlert);
          } catch (error) {
            showError(
              error instanceof Error ? error.message : '删除失败',
              showAlert
            );
          }
        });
      },
    });
  };

  // 切换启用状态
  const handleToggleEnabled = async (source: any) => {
    await withLoading('toggleEmbySource', async () => {
      try {
        const newSources = sources.map((s) =>
          s.key === source.key ? { ...s, enabled: !s.enabled } : s
        );

        const response = await fetch('/api/admin/config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': getAdminConfigVersion(config),
          },
          body: JSON.stringify({
            ...config,
            EmbyConfig: {
              Sources: newSources,
            },
          }),
        });

        if (!response.ok) {
          throw adminConfigSaveError(response.status, '更新失败');
        }

        await refreshConfig();
        showSuccess(source.enabled ? '已禁用' : '已启用', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '更新失败',
          showAlert
        );
      }
    });
  };

  // 测试连接
  const handleTest = async (source: any) => {
    await withLoading('testEmbySource', async () => {
      try {
        const response = await fetch('/api/admin/emby', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'test',
            ServerURL: source.ServerURL,
            ApiKey: source.ApiKey,
            Username: source.Username,
            Password: source.Password,
            embyAuthorizationHeader: source.embyAuthorizationHeader,
          }),
        });

        const data = await readJsonResponse<any>(response, '管理设置');

        if (data.success) {
          showSuccess(data.message || 'Emby 连接测试成功', showAlert);
        } else {
          showError(data.message || 'Emby 连接测试失败', showAlert);
        }
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '测试失败',
          showAlert
        );
      }
    });
  };

  // 清除缓存
  const handleClearCache = async () => {
    await withLoading('clearEmbyCache', async () => {
      try {
        const response = await fetch('/api/admin/emby', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'clearCache',
          }),
        });

        const data = await readJsonResponse<any>(response, '管理设置');

        if (data.success) {
          showSuccess(data.message || '缓存清除成功', showAlert);
        } else {
          showError(data.message || '缓存清除失败', showAlert);
        }
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '缓存清除失败',
          showAlert
        );
      }
    });
  };

  // 导出配置
  const handleExport = async () => {
    await withLoading('exportEmby', async () => {
      try {
        const response = await fetch('/api/admin/emby/export');
        if (!response.ok) {
          const data = await readJsonResponse<any>(response, '管理设置');
          showError(data.error || '导出失败', showAlert);
          return;
        }
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `emby-config-${Date.now()}.json`;
        a.click();
        window.URL.revokeObjectURL(url);
        showSuccess('导出成功', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '导出失败',
          showAlert
        );
      }
    });
  };

  // 导入配置
  const handleImport = async () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = async (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;

      await withLoading('importEmby', async () => {
        try {
          const text = await file.text();
          const data = JSON.parse(text);

          const response = await fetch('/api/admin/emby/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data }),
          });

          const result = await readJsonResponse<any>(response, '管理设置');

          if (result.success) {
            await refreshConfig();
            showSuccess('导入成功', showAlert);
          } else {
            showError(result.error || '导入失败', showAlert);
          }
        } catch (error) {
          showError(
            error instanceof Error ? error.message : '导入失败',
            showAlert
          );
        }
      });
    };
    input.click();
  };

  // 批量启用
  const handleBatchEnable = async () => {
    if (selectedSources.size === 0) return;
    await withLoading('batchEnableEmby', async () => {
      try {
        const newSources = sources.map((s) =>
          selectedSources.has(s.key) ? { ...s, enabled: true } : s
        );
        const response = await fetch('/api/admin/config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': getAdminConfigVersion(config),
          },
          body: JSON.stringify({
            ...config,
            EmbyConfig: { Sources: newSources },
          }),
        });
        if (!response.ok)
          throw adminConfigSaveError(response.status, '批量启用失败');
        await refreshConfig();
        setSelectedSources(new Set());
        showSuccess(`已启用 ${selectedSources.size} 个源`, showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '批量启用失败',
          showAlert
        );
      }
    });
  };

  // 批量禁用
  const handleBatchDisable = async () => {
    if (selectedSources.size === 0) return;
    await withLoading('batchDisableEmby', async () => {
      try {
        const newSources = sources.map((s) =>
          selectedSources.has(s.key) ? { ...s, enabled: false } : s
        );
        const response = await fetch('/api/admin/config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': getAdminConfigVersion(config),
          },
          body: JSON.stringify({
            ...config,
            EmbyConfig: { Sources: newSources },
          }),
        });
        if (!response.ok)
          throw adminConfigSaveError(response.status, '批量禁用失败');
        await refreshConfig();
        setSelectedSources(new Set());
        showSuccess(`已禁用 ${selectedSources.size} 个源`, showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '批量禁用失败',
          showAlert
        );
      }
    });
  };

  // 批量删除
  const handleBatchDelete = async () => {
    if (selectedSources.size === 0) return;
    showAlert({
      type: 'warning',
      title: '确认批量删除',
      message: `确定要删除选中的 ${selectedSources.size} 个源吗？此操作不可恢复。`,
      showConfirm: true,
      onConfirm: async () => {
        await withLoading('batchDeleteEmby', async () => {
          try {
            const newSources = sources.filter(
              (s) => !selectedSources.has(s.key)
            );
            const response = await fetch('/api/admin/config', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'If-Match': getAdminConfigVersion(config),
              },
              body: JSON.stringify({
                ...config,
                EmbyConfig: { Sources: newSources },
              }),
            });
            if (!response.ok)
              throw adminConfigSaveError(response.status, '批量删除失败');
            await refreshConfig();
            setSelectedSources(new Set());
            showSuccess(`已删除 ${selectedSources.size} 个源`, showAlert);
          } catch (error) {
            showError(
              error instanceof Error ? error.message : '批量删除失败',
              showAlert
            );
          }
        });
      },
    });
  };

  return (
    <div
      className='apex-admin-fields apex-admin-emby space-y-6'
      data-editing={Boolean(showAddForm || editingSource)}
    >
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

      {/* 源列表 */}
      <div className='space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h3 className='text-lg font-medium text-gray-900 dark:text-gray-100'>
            Emby 源列表 ({sources.length})
          </h3>
          <div className='flex gap-2'>
            <ApexButton
              type='button'
              tone='primary'
              size='sm'
              pull={false}
              onClick={handleAdd}
            >
              添加新源
            </ApexButton>
          </div>
        </div>

        {selectedSources.size > 0 && (
          <div className='flex flex-wrap items-center gap-2 p-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg'>
            <span className='text-sm text-gray-700 dark:text-gray-300'>
              已选择 <AnimatedNumber value={selectedSources.size} /> 项
            </span>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() => {
                void Promise.resolve(handleBatchEnable()).catch(() => {});
              }}
              disabled={isLoading('batchEnableEmby')}
              className={`${adminBtnTone.compact} ${adminBtnTone.success}`}
            >
              批量启用
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() => {
                void Promise.resolve(handleBatchDisable()).catch(() => {});
              }}
              disabled={isLoading('batchDisableEmby')}
              className={`${adminBtnTone.compact} ${adminBtnTone.warning}`}
            >
              批量禁用
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() => {
                void Promise.resolve(handleBatchDelete()).catch(() => {});
              }}
              disabled={isLoading('batchDeleteEmby')}
              className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
            >
              批量删除
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() => setSelectedSources(new Set())}
              className={adminBtnTone.compact}
            >
              取消选择
            </ApexButton>
          </div>
        )}

        {sources.length === 0 ? (
          <div className='text-center py-8 text-gray-500 dark:text-gray-400'>
            暂无Emby源，点击"添加新源"开始配置
          </div>
        ) : (
          sources.map((source) => (
            <div
              key={source.key}
              className='border border-gray-200 dark:border-gray-700 rounded-lg p-4 bg-white dark:bg-gray-800'
            >
              <div className='flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3'>
                <div className='flex items-center gap-3 flex-1'>
                  <input
                    type='checkbox'
                    aria-label={`选择 ${source.name}`}
                    checked={selectedSources.has(source.key)}
                    onChange={(e) => {
                      const newSelected = new Set(selectedSources);
                      if (e.target.checked) {
                        newSelected.add(source.key);
                      } else {
                        newSelected.delete(source.key);
                      }
                      setSelectedSources(newSelected);
                    }}
                    className='w-4 h-4 text-blue-600 rounded border-gray-300 dark:border-gray-600'
                  />
                  <div className='flex-1'>
                    <div className='flex items-center gap-3 flex-wrap'>
                      <h4 className='text-base font-medium text-gray-900 dark:text-gray-100'>
                        {source.name}
                      </h4>
                      {source.isDefault && (
                        <span className='px-2 py-0.5 text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200 rounded'>
                          默认
                        </span>
                      )}
                      <span
                        className={`px-2 py-0.5 text-xs font-medium rounded ${
                          source.enabled
                            ? 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200'
                            : 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300'
                        }`}
                      >
                        {source.enabled ? '已启用' : '已禁用'}
                      </span>
                    </div>
                    <p className='mt-1 text-sm text-gray-600 dark:text-gray-400'>
                      标识符: {source.key}
                    </p>
                    <p className='mt-1 text-sm text-gray-600 dark:text-gray-400'>
                      服务器: {source.ServerURL}
                    </p>
                    {source.UserId && (
                      <p className='mt-1 text-sm text-gray-600 dark:text-gray-400'>
                        用户ID: {source.UserId}
                      </p>
                    )}
                  </div>
                </div>
                <div className='flex gap-2 flex-wrap sm:flex-nowrap'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => {
                      void Promise.resolve(handleToggleEnabled(source)).catch(
                        () => {}
                      );
                    }}
                    disabled={isLoading('toggleEmbySource')}
                    className={`${adminBtnTone.compact} ${
                      source.enabled
                        ? adminBtnTone.warning
                        : adminBtnTone.success
                    }`}
                  >
                    {source.enabled ? '禁用' : '启用'}
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => {
                      void Promise.resolve(handleTest(source)).catch(() => {});
                    }}
                    disabled={isLoading('testEmbySource')}
                    className={adminBtnTone.compact}
                  >
                    测试
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => handleEdit(source)}
                    className={adminBtnTone.compact}
                  >
                    编辑
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    onClick={() => handleDelete(source)}
                    disabled={isLoading('deleteEmbySource')}
                    className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
                  >
                    删除
                  </ApexButton>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* 添加/编辑表单 */}
      {(showAddForm || editingSource) && (
        <div
          data-admin-editor=''
          className='border border-gray-200 dark:border-gray-700 rounded-lg p-6 bg-gray-50 dark:bg-gray-800/50'
        >
          <h3 className='text-lg font-medium text-gray-900 dark:text-gray-100 mb-4'>
            {editingSource ? '编辑 Emby 源' : '添加新的 Emby 源'}
          </h3>

          <div className='space-y-4'>
            {/* 标识符 */}
            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                标识符 *
              </label>
              <input
                type='text'
                value={formData.key}
                onChange={(e) =>
                  setFormData({ ...formData, key: e.target.value })
                }
                disabled={!!editingSource}
                placeholder='home, office, etc.'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 disabled:bg-gray-100 dark:disabled:bg-gray-700'
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                唯一标识符，只能包含字母、数字、下划线，创建后不可修改
              </p>
            </div>

            {/* 名称 */}
            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                显示名称 *
              </label>
              <input
                type='text'
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                placeholder='家庭Emby, 公司Emby, etc.'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>

            {/* 服务器地址 */}
            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                Emby 服务器地址 *
              </label>
              <input
                type='text'
                value={formData.ServerURL}
                onChange={(e) =>
                  setFormData({ ...formData, ServerURL: e.target.value })
                }
                placeholder='http://192.168.1.100:8096'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>

            {/* 认证方式切换卡 */}
            <div>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                认证方式 *
              </label>
              <div className='flex gap-2 mb-4'>
                <ApexButton
                  type='button'
                  tone={authMode === 'apikey' ? 'primary' : 'surface'}
                  size='sm'
                  pull={false}
                  onClick={() => {
                    setAuthMode('apikey');
                    // 切换到密钥认证时，清空用户名密码
                    setFormData({ ...formData, Username: '', Password: '' });
                  }}
                  className='flex-1'
                >
                  密钥认证
                </ApexButton>
                <ApexButton
                  type='button'
                  tone={authMode === 'password' ? 'primary' : 'surface'}
                  size='sm'
                  pull={false}
                  onClick={() => {
                    setAuthMode('password');
                    // 切换到账号认证时，清空 API Key 和 UserId
                    setFormData({ ...formData, ApiKey: '', UserId: '' });
                  }}
                  className='flex-1'
                >
                  账号认证
                </ApexButton>
              </div>
            </div>

            {/* 密钥认证模式 */}
            {authMode === 'apikey' && (
              <>
                {/* API Key */}
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    API Key *
                  </label>
                  <AdminSecretInput
                    autoComplete='off'
                    value={formData.ApiKey}
                    onChange={(e) =>
                      setFormData({ ...formData, ApiKey: e.target.value })
                    }
                    placeholder='输入 Emby API Key'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
                  />
                  <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                    在 Emby 控制台的 API 密钥页面生成
                  </p>
                </div>

                {/* 用户 ID */}
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    用户 ID *
                  </label>
                  <input
                    type='text'
                    value={formData.UserId}
                    onChange={(e) =>
                      setFormData({ ...formData, UserId: e.target.value })
                    }
                    placeholder='aab507c58e874de6a9bd12388d72f4d2'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
                  />
                  <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                    从你的 Emby 抓包数据中获取用户 ID，通常在 URL 中如
                    /Users/[userId]/...
                  </p>
                </div>
              </>
            )}

            {/* 账号认证模式 */}
            {authMode === 'password' && (
              <>
                {/* 用户名 */}
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    用户名 *
                  </label>
                  <input
                    type='text'
                    value={formData.Username}
                    onChange={(e) =>
                      setFormData({ ...formData, Username: e.target.value })
                    }
                    placeholder='Emby 用户名'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
                  />
                </div>

                {/* 密码 */}
                <div>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    密码（可选）
                  </label>
                  <AdminSecretInput
                    autoComplete='new-password'
                    value={formData.Password}
                    onChange={(e) =>
                      setFormData({ ...formData, Password: e.target.value })
                    }
                    placeholder='Emby 密码（如果账号没有密码可留空）'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
                  />
                  <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                    如果 Emby 账号没有设置密码，可以留空
                  </p>
                </div>
              </>
            )}

            {/* 启用开关 */}
            <div className='flex flex-wrap items-center justify-between gap-3'>
              <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                启用此源
              </label>
              <AdminSwitch
                label='启用此源'
                checked={formData.enabled}
                onChange={(enabled) => setFormData({ ...formData, enabled })}
              />
            </div>

            {/* 高级选项 */}
            <details className='border-t border-apex-line pt-3'>
              <summary className='mb-3 cursor-pointer text-sm font-semibold'>
                高级选项
              </summary>

              {/* 选项1: 播放链接移除/emby前缀 */}
              <div className='flex items-center justify-between mb-3'>
                <div className='flex-1'>
                  <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                    播放链接移除/emby前缀
                  </label>
                  <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                    启用后将从播放链接中移除 /emby 前缀
                  </p>
                </div>
                <AdminSwitch
                  label='播放链接移除 /emby 前缀'
                  checked={Boolean(formData.removeEmbyPrefix)}
                  onChange={(removeEmbyPrefix) =>
                    setFormData({ ...formData, removeEmbyPrefix })
                  }
                />
              </div>

              {/* 选项2: 拼接MediaSourceId参数 */}
              <div className='flex items-center justify-between mb-3'>
                <div className='flex-1'>
                  <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                    拼接MediaSourceId参数
                  </label>
                  <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                    启用后将调用 PlaybackInfo API 获取 MediaSourceId
                    并添加到播放链接
                  </p>
                </div>
                <AdminSwitch
                  label='拼接 MediaSourceId 参数'
                  checked={Boolean(formData.appendMediaSourceId)}
                  onChange={(appendMediaSourceId) =>
                    setFormData({ ...formData, appendMediaSourceId })
                  }
                />
              </div>

              {/* 选项3: 转码mp4 */}
              <div className='flex items-center justify-between mb-3'>
                <div className='flex-1'>
                  <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                    转码mp4
                  </label>
                  <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                    启用后将使用 stream.mp4 格式并移除 Static 参数
                  </p>
                </div>
                <AdminSwitch
                  label='转码 MP4'
                  checked={Boolean(formData.transcodeMp4)}
                  onChange={(transcodeMp4) =>
                    setFormData({ ...formData, transcodeMp4 })
                  }
                />
              </div>

              {/* 视频播放代理开关 */}
              <div className='flex items-center justify-between mb-3'>
                <div className='flex-1'>
                  <h4 className='text-sm font-medium text-gray-900 dark:text-white'>
                    视频播放代理
                  </h4>
                  <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                    启用后视频播放将通过服务器代理
                  </p>
                </div>
                <AdminSwitch
                  label='视频播放代理'
                  checked={Boolean(formData.proxyPlay)}
                  onChange={(proxyPlay) =>
                    setFormData({ ...formData, proxyPlay })
                  }
                />
              </div>

              {/* 自定义User-Agent */}
              <div className='mb-3'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  自定义User-Agent
                </label>
                <input
                  type='text'
                  value={formData.customUserAgent || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      customUserAgent: e.target.value,
                    })
                  }
                  placeholder='留空使用默认浏览器UA'
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-apex-accent focus:border-apex-accent dark:bg-gray-700 dark:text-white text-sm'
                />
                <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                  用于登录、获取影片和代理视频时的User-Agent，留空则使用默认浏览器UA
                </p>
              </div>

              {/* 自定义 X-Emby-Authorization */}
              <div className='mb-3'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  自定义 X-Emby-Authorization
                </label>
                <AdminSecretInput
                  autoComplete='off'
                  value={formData.embyAuthorizationHeader || ''}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      embyAuthorizationHeader: e.target.value,
                    })
                  }
                  placeholder='留空使用默认 apextv 认证头'
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm focus:outline-none focus:ring-apex-accent focus:border-apex-accent dark:bg-gray-700 dark:text-white text-sm'
                />
                <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                  仅用于账号认证登录请求，示例：MediaBrowser
                  Client=&quot;apextv&quot;, Device=&quot;Web&quot;,
                  DeviceId=&quot;apextv-web&quot;, Version=&quot;1.0.0&quot;
                </p>
              </div>
            </details>

            {/* 操作按钮 */}
            <div className='apex-admin-action-bar pt-4'>
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={() => void handleTest(formData)}
                disabled={!formData.ServerURL || isLoading('testEmbySource')}
              >
                {isLoading('testEmbySource') ? '测试中…' : '测试连接'}
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={resetForm}
              >
                取消
              </ApexButton>
              <ApexButton
                type='button'
                tone='primary'
                size='md'
                pull={false}
                icon={
                  isLoading('saveEmbySource') ? (
                    <Loader2
                      className='h-4 w-4 animate-spin'
                      aria-hidden='true'
                    />
                  ) : undefined
                }
                iconPosition='start'
                onClick={() => {
                  void Promise.resolve(handleSave()).catch(() => {});
                }}
                disabled={isLoading('saveEmbySource')}
              >
                {isLoading('saveEmbySource') ? '保存中...' : '保存修改'}
              </ApexButton>
            </div>
          </div>
        </div>
      )}

      <section className='apex-admin-config-group space-y-4'>
        <h3 className='apex-admin-group-title'>Emby 维护</h3>
        <div className='flex flex-wrap gap-3'>
          <ApexButton
            type='button'
            tone='surface'
            size='md'
            pull={false}
            onClick={() => {
              void Promise.resolve(handleClearCache()).catch(() => {});
            }}
            disabled={isLoading('clearEmbyCache')}
            className={adminBtnTone.warning}
          >
            {isLoading('clearEmbyCache') ? '清除中...' : '清除所有缓存'}
          </ApexButton>
          {role === 'owner' && (
            <>
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={() => {
                  void Promise.resolve(handleExport()).catch(() => {});
                }}
                disabled={isLoading('exportEmby')}
              >
                {isLoading('exportEmby') ? '导出中...' : '导出配置'}
              </ApexButton>
              <ApexButton
                type='button'
                tone='surface'
                size='md'
                pull={false}
                onClick={() => {
                  void Promise.resolve(handleImport()).catch(() => {});
                }}
                disabled={isLoading('importEmby')}
              >
                {isLoading('importEmby') ? '导入中...' : '导入配置'}
              </ApexButton>
            </>
          )}
        </div>
      </section>
    </div>
  );
};
