/* eslint-disable @typescript-eslint/no-explicit-any */
'use client';

import { AlertCircle, AlertTriangle, CheckCircle, Download, FileCheck, Loader2, Lock, Upload } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { ApexButton } from '@/components/ui/ApexButton';

interface DataMigrationProps {
  onRefreshConfig?: () => Promise<void>;
}

interface AlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  type: 'success' | 'error' | 'warning';
  title: string;
  message?: string;
  content?: ReactNode;
  confirmText?: string;
  onConfirm?: () => void;
  showConfirm?: boolean;
  timer?: number;
}

const AlertModal = ({
  isOpen,
  onClose,
  type,
  title,
  message,
  content,
  confirmText = '确定',
  onConfirm,
  showConfirm = false,
  timer
}: AlertModalProps) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // 自动关闭定时器
  useEffect(() => {
    if (!isOpen || !timer) return;
    const handle = window.setTimeout(() => {
      onCloseRef.current();
    }, timer);
    return () => window.clearTimeout(handle);
  }, [isOpen, timer]);

  useEffect(() => {
    if (!isOpen) return;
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
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const getIcon = () => {
    switch (type) {
      case 'success':
        return <CheckCircle className="w-12 h-12 text-green-500" />;
      case 'error':
        return <AlertCircle className="w-12 h-12 text-red-500" />;
      case 'warning':
        return <AlertTriangle className="w-12 h-12 text-yellow-500" />;
      default:
        return null;
    }
  };

  const getBgColor = () => {
    switch (type) {
      case 'success':
        return 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800';
      case 'error':
        return 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800';
      case 'warning':
        return 'bg-yellow-50 dark:bg-yellow-900/20 border-yellow-200 dark:border-yellow-800';
      default:
        return 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800';
    }
  };

  return createPortal(
    <div className={`ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[400] flex items-center justify-center p-4 ptv-scrim-in`} onClick={onClose}>
      <div
        ref={dialogRef}
        role={showConfirm && onConfirm ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        className={`ptv-modal-surface apex-admin-feedback rounded-lg max-w-md w-full border ${getBgColor()} ptv-modal-in`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 text-center">
          <div className="flex justify-center mb-4">
            {getIcon()}
          </div>

          <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">
            {title}
          </h3>

          {message && (
            <p className="text-gray-600 dark:text-gray-400 mb-4">
              {message}
            </p>
          )}

          {content && (
            <div className="text-left text-gray-600 dark:text-gray-400 mb-4">
              {content}
            </div>
          )}

          <div className="flex justify-center gap-3">
            {showConfirm && onConfirm ? (
              <>
                <ApexButton
                  tone="surface"
                  size="md"
                  pull={false}
                  onClick={onClose}
                >
                  取消
                </ApexButton>
                <ApexButton
                  tone={type === 'warning' ? 'surface' : 'primary'}
                  size="md"
                  pull={false}
                  className={type === 'warning' ? 'apex-admin-danger-cta' : undefined}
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
                tone="primary"
                size="md"
                pull={false}
                onClick={onClose}
              >
                知道了
              </ApexButton>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};

const DataMigration = ({ onRefreshConfig }: DataMigrationProps) => {
  const [exportPassword, setExportPassword] = useState('');
  const [importPassword, setImportPassword] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [includeMangaExport, setIncludeMangaExport] = useState(true);
  const [includeBooksExport, setIncludeBooksExport] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{
    phase: string;
    current: number;
    total: number;
    message: string;
  } | null>(null);
  const [importProgress, setImportProgress] = useState<{
    phase: string;
    current: number;
    total: number;
    message: string;
  } | null>(null);
  const [alertModal, setAlertModal] = useState<{
    isOpen: boolean;
    type: 'success' | 'error' | 'warning';
    title: string;
    message?: string;
    content?: ReactNode;
    confirmText?: string;
    onConfirm?: () => void;
    showConfirm?: boolean;
    timer?: number;
  }>({
    isOpen: false,
    type: 'success',
    title: '',
  });
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showAlert = (config: Omit<typeof alertModal, 'isOpen'>) => {
    setAlertModal({ ...config, isOpen: true });
  };

  const hideAlert = () => {
    setAlertModal(prev => ({ ...prev, isOpen: false }));
  };

  // 导出数据
  const handleExport = async () => {
    if (!exportPassword.trim()) {
      showAlert({
        type: 'error',
        title: '错误',
        message: '请输入加密密码',
      });
      return;
    }

    let eventSource: EventSource | null = null;

    try {
      setIsExporting(true);
      setExportProgress(null);

      // 连接到进度 SSE 端点
      eventSource = new EventSource('/api/admin/data_migration/progress?operation=export');
      eventSource.onmessage = (event) => {
        try {
          const progress = JSON.parse(event.data);
          setExportProgress(progress);
        } catch (e) {
          console.error('Failed to parse progress:', e);
        }
      };

      const response = await fetch('/api/admin/data_migration/export', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          password: exportPassword,
          includeMangaData: includeMangaExport,
          includeBookData: includeBooksExport,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `导出失败: ${response.status}`);
      }

      // 获取文件名
      const contentDisposition = response.headers.get('content-disposition');
      const filenameMatch = contentDisposition?.match(/filename="(.+)"/);
      const filename = filenameMatch?.[1] || 'apextv-backup.dat';

      // 下载文件
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      a.style.position = 'fixed';
      a.style.top = '0';
      a.style.left = '0';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      showAlert({
        type: 'success',
        title: '导出成功',
        message: '数据已成功导出，请妥善保管备份文件和密码',
        timer: 3000,
      });

      setExportPassword('');
    } catch (error) {
      showAlert({
        type: 'error',
        title: '导出失败',
        message: error instanceof Error ? error.message : '导出过程中发生错误',
      });
    } finally {
      setIsExporting(false);
      setExportProgress(null);
      if (eventSource) {
        eventSource.close();
      }
    }
  };

  // 文件选择处理
  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file && (!file.name.toLowerCase().endsWith('.dat') || !file.size)) {
      setSelectedFile(null);
      event.target.value = '';
      showAlert({ type: 'error', title: '备份文件无效', message: '请选择非空的 .dat 备份文件。' });
      return;
    }
    setSelectedFile(file || null);
  };

  // 导入数据
  const handleImport = async () => {
    if (!selectedFile) {
      showAlert({
        type: 'error',
        title: '错误',
        message: '请选择备份文件',
      });
      return;
    }

    if (!importPassword.trim()) {
      showAlert({
        type: 'error',
        title: '错误',
        message: '请输入解密密码',
      });
      return;
    }

    let eventSource: EventSource | null = null;

    try {
      setIsImporting(true);
      setImportProgress(null);

      // 连接到进度 SSE 端点
      eventSource = new EventSource('/api/admin/data_migration/progress?operation=import');
      eventSource.onmessage = (event) => {
        try {
          const progress = JSON.parse(event.data);
          setImportProgress(progress);
        } catch (e) {
          console.error('Failed to parse progress:', e);
        }
      };

      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('password', importPassword);

      const response = await fetch('/api/admin/data_migration/import', {
        method: 'POST',
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || `导入失败: ${response.status}`);
      }

      showAlert({
        type: 'success',
        title: '导入成功',
        content: (
          <div className="text-left">
            <p><strong>导入完成！</strong></p>
            <p className="mt-2">导入的用户数量: {result.importedUsers}</p>
            <p>备份时间: {result.timestamp ? new Date(result.timestamp).toLocaleString('zh-CN') : '未知时间'}</p>
            <p>服务器版本: {result.serverVersion || '未知版本'}</p>
            <p>漫画数据: {result.importedMangaData ? '已导入' : '已保留同名用户的原记录'}</p>
            <p>电子书数据: {result.importedBookData ? '已导入' : '已保留同名用户的原记录'}</p>
            <p className="mt-3 text-orange-600">请刷新页面以查看最新数据。</p>
          </div>
        ),
        confirmText: '刷新页面',
        showConfirm: true,
        onConfirm: async () => {
          // 清理状态
          setSelectedFile(null);
          setImportPassword('');
          if (fileInputRef.current) {
            fileInputRef.current.value = '';
          }

          // 刷新配置
          if (onRefreshConfig) {
            await onRefreshConfig();
          }

          // 刷新页面
          window.location.reload();
        },
      });
    } catch (error) {
      showAlert({
        type: 'error',
        title: '导入失败',
        message: error instanceof Error ? error.message : '导入过程中发生错误',
      });
    } finally {
      setIsImporting(false);
      setImportProgress(null);
      if (eventSource) {
        eventSource.close();
      }
    }
  };

  return (
    <>
      <div className="apex-admin-fields max-w-6xl mx-auto space-y-5" data-admin-dirty={isImporting || isExporting}>
        {/* 简洁警告提示 */}
        <div className="flex items-start gap-3 px-5 py-4 border border-amber-200 dark:border-amber-700 rounded-xl bg-amber-50/30 dark:bg-amber-900/5">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0" />
          <p className="text-sm text-amber-800 dark:text-amber-200">
            恢复前会检查备份格式和用户凭据。检查通过后将覆盖现有数据，请先创建加密备份，恢复时请勿关闭页面。
          </p>
        </div>

        {/* 主要操作区域 - 响应式容器布局 */}
        <div className="apex-migration-grid">
          {/* 数据导出 */}
          <div className="min-w-0 border border-[var(--ptv-line)] rounded-xl p-5 sm:p-6 bg-[var(--ptv-panel)] flex flex-col">
            <div className="flex items-center gap-3 mb-6 pb-5 border-b border-[var(--ptv-line)]">
              <div className="w-10 h-10 rounded-lg bg-[var(--ptv-soft)] flex items-center justify-center">
                <Download className="w-5 h-5 text-[var(--ptv-accent)]" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-gray-100">数据导出</h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">创建加密备份文件</p>
              </div>
            </div>

            <div className="flex-1 flex flex-col">
              <div className="space-y-4">
                {/* 密码输入 */}
                <div>
                  <label htmlFor="data-migration-export-password" className="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    <Lock className="w-4 h-4" />
                    加密密码
                  </label>
                  <input
                    id="data-migration-export-password"
                    type="password"
                    autoComplete="new-password"
                    value={exportPassword}
                    onChange={(e) => setExportPassword(e.target.value)}
                    placeholder="设置强密码保护备份文件"
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-apex-accent transition-colors"
                    disabled={isExporting}
                  />
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    建议至少 8 位（含字母与数字），导入时需使用相同密码
                  </p>
                </div>

                <div className="space-y-3 rounded-lg border border-[var(--ptv-line)] bg-[var(--ptv-soft)] p-4">
                  <p className="text-sm font-medium text-gray-700 dark:text-gray-300">附加数据</p>
                  <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={includeMangaExport}
                      onChange={(e) => setIncludeMangaExport(e.target.checked)}
                      disabled={isExporting}
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-apex-accent"
                    />
                    漫画数据（书架 + 阅读记录）
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={includeBooksExport}
                      onChange={(e) => setIncludeBooksExport(e.target.checked)}
                      disabled={isExporting}
                      className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-apex-accent"
                    />
                    电子书数据（书架 + 阅读记录）
                  </label>
                </div>

                {/* 备份内容列表 */}
                <div className="text-xs text-gray-600 dark:text-gray-400 space-y-1">
                  <p className="font-medium text-gray-700 dark:text-gray-300 mb-2">备份内容：</p>
                  <div className="grid grid-cols-2 gap-1">
                    <div>• 管理配置</div>
                    <div>• 用户数据</div>
                    <div>• 播放记录</div>
                    <div>• 收藏夹</div>
                    <div>• 搜索历史</div>
                    <div>• 音乐数据</div>
                  </div>
                </div>
              </div>

              {/* 导出按钮 */}
              <div className="mt-8 space-y-3">
                <ApexButton
                  type="button"
                  tone="primary"
                  size="md"
                  pull={false}
                  icon={
                    isExporting ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="w-4 h-4" aria-hidden="true" />
                    )
                  }
                  iconPosition="start"
                  onClick={handleExport}
                  disabled={isImporting || isExporting || !exportPassword.trim()}
                  className="w-full"
                >
                  {isExporting ? '备份中…' : '创建加密备份'}
                </ApexButton>
                {isExporting && exportProgress && (
                  <div className="bg-gray-100 dark:bg-gray-700 rounded-lg p-3 space-y-2">
                    <div className="text-xs text-gray-900 dark:text-gray-100 font-medium">{exportProgress.message}</div>
                    {exportProgress.total > 0 && (
                      <div className="w-full bg-gray-300 dark:bg-gray-600 rounded-full h-3">
                        <div
                          className="bg-yellow-500 h-3 rounded-full transition-[width] duration-300"
                          style={{ width: `${(exportProgress.current / exportProgress.total) * 100}%` }}
                        ></div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 数据导入 */}
          <div className="min-w-0 border border-[var(--ptv-line)] rounded-xl p-5 sm:p-6 bg-[var(--ptv-panel)] flex flex-col">
            <div className="flex items-center gap-3 mb-6 pb-5 border-b border-[var(--ptv-line)]">
              <div className="w-8 h-8 rounded-lg bg-red-50 dark:bg-red-900/20 flex items-center justify-center">
                <Upload className="w-4 h-4 text-red-600 dark:text-red-400" />
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 dark:text-gray-100">数据导入</h3>
                <p className="text-sm text-red-600 dark:text-red-400">恢复备份将覆盖当前数据</p>
              </div>
            </div>

            <div className="flex-1 flex flex-col">
              <div className="space-y-4">
                {/* 文件选择 */}
                <div>
                  <label htmlFor="admin-restore-file" className="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    <FileCheck className="w-4 h-4" />
                    备份文件
                    {selectedFile && (
                      <span className="ml-auto min-w-0 break-all text-right text-xs text-green-600 dark:text-green-400 font-normal">
                        {selectedFile.name} ({(selectedFile.size / 1024).toFixed(1)} KB)
                      </span>
                    )}
                  </label>
                  <input
                    id="admin-restore-file"
                    ref={fileInputRef}
                    type="file"
                    accept=".dat"
                    onChange={handleFileSelect}
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-red-500 file:mr-3 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-sm file:font-medium file:bg-gray-50 dark:file:bg-gray-600 file:text-gray-700 dark:file:text-gray-300 hover:file:bg-gray-100 dark:hover:file:bg-gray-500 transition-colors"
                    disabled={isImporting}
                  />
                </div>

                {/* 密码输入 */}
                <div>
                  <label htmlFor="data-migration-import-password" className="flex flex-wrap items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    <Lock className="w-4 h-4" />
                    解密密码
                  </label>
                  <input
                    id="data-migration-import-password"
                    type="password"
                    autoComplete="off"
                    value={importPassword}
                    onChange={(e) => setImportPassword(e.target.value)}
                    placeholder="输入导出时的加密密码"
                    className="w-full px-3 py-2.5 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-red-500 focus:border-red-500 transition-colors"
                    disabled={isImporting}
                  />
                </div>

              </div>

              {/* 导入按钮 */}
              <div className="mt-8 space-y-3">
                <ApexButton
                  type="button"
                  tone="surface"
                  size="md"
                  pull={false}
                  icon={
                    isImporting ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="w-4 h-4" aria-hidden="true" />
                    )
                  }
                  iconPosition="start"
                  onClick={() => showAlert({
                    type: 'warning',
                    title: '确认覆盖当前数据？',
                    message: '检查通过后将清空现有配置、用户和个人记录，再写入备份。恢复中断无法自动回滚，请确认已另存完整备份。',
                    content: <p className="break-all text-sm">所选文件 · {selectedFile?.name}</p>,
                    confirmText: '覆盖并恢复',
                    showConfirm: true,
                    onConfirm: handleImport,
                  })}
                  disabled={isImporting || isExporting || !selectedFile || !importPassword.trim()}
                  className="apex-admin-danger-cta w-full"
                >
                  {isImporting ? '恢复中…' : '从备份恢复'}
                </ApexButton>
                {isImporting && importProgress && (
                  <div className="bg-gray-100 dark:bg-gray-700 rounded-lg p-3 space-y-2">
                    <div className="text-xs text-gray-900 dark:text-gray-100 font-medium">{importProgress.message}</div>
                    {importProgress.total > 0 && (
                      <div className="w-full bg-gray-300 dark:bg-gray-600 rounded-full h-3">
                        <div
                          className="bg-yellow-500 h-3 rounded-full transition-[width] duration-300"
                          style={{ width: `${(importProgress.current / importProgress.total) * 100}%` }}
                        ></div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 弹窗组件 */}
      <AlertModal
        isOpen={alertModal.isOpen}
        onClose={hideAlert}
        type={alertModal.type}
        title={alertModal.title}
        message={alertModal.message}
        content={alertModal.content}
        confirmText={alertModal.confirmText}
        onConfirm={alertModal.onConfirm}
        showConfirm={alertModal.showConfirm}
        timer={alertModal.timer}
      />
    </>
  );
};

export default DataMigration;
