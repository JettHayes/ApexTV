'use client';

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';

import OpenListSourceSelect from '@/components/OpenListSourceSelect';
import { ApexButton } from '@/components/ui/ApexButton';
import { useEscapeKey } from '@/hooks/useDialogEffects';

export type OfflineDownloadTool = 'aria2' | 'Transmission' | 'qBittorrent';

const DOWNLOAD_TOOL_OPTIONS: Array<{ value: OfflineDownloadTool; label: string }> = [
  { value: 'aria2', label: 'aria2' },
  { value: 'qBittorrent', label: 'qBittorrent' },
  { value: 'Transmission', label: 'Transmission' },
];

export interface OfflineDownloadDialogProps {
  isOpen: boolean;
  url: string;
  initialName: string;
  inputId: string;
  ariaLabel: string;
  onClose: () => void;
  onStart?: () => void;
  onFinish?: () => void;
  onResult: (result: { message: string; type: 'success' | 'error' }) => void;
}

export function OfflineDownloadDialog({
  isOpen,
  url,
  initialName,
  inputId,
  ariaLabel,
  onClose,
  onStart,
  onFinish,
  onResult,
}: OfflineDownloadDialogProps) {
  const [customName, setCustomName] = useState('');
  const [downloadTool, setDownloadTool] = useState<OfflineDownloadTool>('aria2');
  const [downloadSource, setDownloadSource] = useState('');
  const [downloadPath, setDownloadPath] = useState('');

  useEffect(() => {
    if (isOpen) {
      setCustomName(initialName);
      setDownloadTool('aria2');
      setDownloadSource('');
      setDownloadPath('');
    }
  }, [isOpen, initialName]);

  const handleClose = useCallback(() => {
    setCustomName('');
    setDownloadTool('aria2');
    setDownloadSource('');
    setDownloadPath('');
    onClose();
  }, [onClose]);

  useEscapeKey(isOpen, handleClose);

  const handleConfirm = async () => {
    const trimmedName = customName.trim();
    if (!url || !trimmedName) {
      return;
    }

    const payload = {
      url,
      name: trimmedName,
      tool: downloadTool,
      source: downloadSource || undefined,
      path: downloadPath.trim() || undefined,
    };

    onStart?.();
    handleClose();

    try {
      const response = await fetch('/api/acg/download', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await readJsonResponse<any>(response, '添加下载任务');

      onResult({
        message: data.path
          ? `${data.message || '已添加到离线下载队列'}：${data.path}`
          : data.message || '已添加到离线下载队列',
        type: 'success',
      });
    } catch (err) {
      reportAppError(err, '添加下载任务');
      onResult({
        message: formatAppError(err, '添加下载任务'),
        type: 'error',
      });
    } finally {
      onFinish?.();
    }
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div className='ptv-scrim-in fixed inset-0 z-[1000] flex items-center justify-center p-4 ptv-modal-scrim'>
      <div
        role='dialog'
        aria-modal='true'
        aria-label={ariaLabel}
        className='ptv-dialog f1-task-dialog ptv-modal-in rounded-lg p-6 max-w-md w-full max-h-[calc(100dvh-2rem)] overflow-y-auto'
      >
        <h3 className='text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4'>
          设置资源名称
        </h3>
        <input
          type='text'
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          placeholder='请输入资源名称'
          className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent'
          autoFocus
        />
        <label className='mt-4 block text-sm font-medium text-gray-700 dark:text-gray-300'>
          下载方式
        </label>
        <select
          value={downloadTool}
          onChange={(e) => setDownloadTool(e.target.value as OfflineDownloadTool)}
          className='mt-1 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent'
        >
          {DOWNLOAD_TOOL_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <OpenListSourceSelect
          value={downloadSource}
          onChange={setDownloadSource}
        />
        <label
          htmlFor={inputId}
          className='mt-4 block text-sm font-medium text-gray-700 dark:text-gray-300'
        >
          覆盖路径
        </label>
        <input
          id={inputId}
          type='text'
          value={downloadPath}
          onChange={(e) => setDownloadPath(e.target.value)}
          placeholder='留空使用离线下载目录'
          className='mt-1 w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent'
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
            onClick={handleClose}
          >
            取消
          </ApexButton>
          <ApexButton
            type='button'
            tone='primary'
            size='md'
            pull={false}
            onClick={handleConfirm}
            disabled={!customName.trim()}
          >
            开始下载
          </ApexButton>
        </div>
      </div>
    </div>,
    document.body
  );
}
