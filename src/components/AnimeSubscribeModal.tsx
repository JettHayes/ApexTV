'use client';

import { Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { formatAppError, readJsonResponse } from '@/lib/app-error';
import { MAIN_SOURCE_NAME } from '@/lib/openlist-sources';

import {
  AnimeSubscriptionFormFields,
  checkEpisodeRegex,
  createInitialAnimeSubscriptionForm,
} from '@/components/AnimeSubscriptionFormFields';
import { ApexButton } from '@/components/ui/ApexButton';
import { useEscapeKey } from '@/hooks/useDialogEffects';

export interface AnimeSubscribeModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** 预填番剧名（搜索词） */
  initialTitle: string;
  /** 继续观看时可预填已看集数 */
  initialLastEpisode?: number;
  onSuccess?: () => void;
}

/**
 * VideoCard / 管理入口共用的「添加追番订阅」轻量弹层（仅 admin API）
 */
export default function AnimeSubscribeModal({
  isOpen,
  onClose,
  initialTitle,
  initialLastEpisode = 0,
  onSuccess,
}: AnimeSubscribeModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resetCount, setResetCount] = useState(0);
  const [form, setForm] = useState(() => createInitialAnimeSubscriptionForm());
  /** 可选的 OpenList 源名（主源在前），供「覆盖路径」选源 */
  const [sourceNames, setSourceNames] = useState<string[]>([MAIN_SOURCE_NAME]);
  const [sourcesLoaded, setSourcesLoaded] = useState(false);

  // 只在打开时拉一次（VideoCard 会为每张卡片实例化本组件，别在挂载时就请求）
  useEffect(() => {
    if (!isOpen || sourcesLoaded) return;
    let cancelled = false;
    fetch('/api/openlist/sources')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .then((res) => (res.ok ? readJsonResponse<any>(res, '内容操作') : null))
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data?.sources) && data.sources.length) {
          setSourceNames(data.sources);
          setSourcesLoaded(true);
        }
      })
      .catch(() => {
        // 拉取失败时只保留主源，路径仍可手填
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, sourcesLoaded]);

  useEffect(() => {
    if (isOpen) {
      setError('');
      setResetCount((prev) => prev + 1);
      setForm(
        createInitialAnimeSubscriptionForm({
          title: initialTitle || '',
          lastEpisode:
            typeof initialLastEpisode === 'number' && initialLastEpisode > 0
              ? initialLastEpisode
              : 0,
        })
      );
    }
  }, [isOpen, initialTitle, initialLastEpisode]);

  useEscapeKey(isOpen, onClose);

  if (!isOpen) return null;

  const handleSubmit = async () => {
    if (!form.title.trim() || !form.filterText.trim()) {
      setError('番剧名称和过滤关键词不能为空');
      return;
    }
    const regexError = checkEpisodeRegex(form.episodeRegex);
    if (regexError) {
      setError(`集数正则无效: ${regexError}`);
      return;
    }
    try {
      setLoading(true);
      setError('');
      const res = await fetch('/api/admin/anime-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: form.title.trim(),
          filterText: form.filterText.trim(),
          excludeText: form.excludeText.trim(),
          source: form.source,
          enabled: form.enabled,
          lastEpisode: form.lastEpisode,
          onePerEpisode: form.onePerEpisode,
          refillMissingEpisodes: form.refillMissingEpisodes,
          episodeRegex: form.episodeRegex.trim(),
          downloadPath: form.downloadPath.trim(),
        }),
      });
      if (res.status === 403) {
        setError('无权限：仅站长可添加追番订阅');
        return;
      }
      if (!res.ok) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const data = await readJsonResponse<any>(res, '内容操作');
        setError(formatAppError(data.error || '创建订阅失败', '内容操作'));
        return;
      }
      onSuccess?.();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : '创建订阅失败');
    } finally {
      setLoading(false);
    }
  };

  return createPortal(
    <div className='fixed inset-0 z-[10000] flex items-center justify-center p-4'>
      <div
        className='absolute inset-0 ptv-modal-scrim ptv-scrim-in'
        onClick={onClose}
      />
      <div
        role='dialog'
        aria-modal='true'
        aria-label='添加追番订阅'
        className='ptv-modal-surface relative flex w-full max-w-lg max-h-[90dvh] flex-col overflow-hidden rounded-xl ptv-modal-in'
      >
        <div className='shrink-0 flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700'>
          <h3 className='text-base font-semibold text-gray-900 dark:text-white'>
            添加追番订阅
          </h3>
          <button
            type='button'
            onClick={onClose}
            aria-label='关闭'
            className='flex h-10 w-10 items-center justify-center rounded-full text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-800 dark:hover:text-gray-200 transition-colors'
          >
            <X size={18} aria-hidden='true' />
          </button>
        </div>

        <div className='min-h-0 flex-1 overflow-y-auto p-4 space-y-3'>
          <p className='text-xs text-gray-500 dark:text-gray-400'>
            将按番剧名在 ACG 源搜索，过滤后自动离线下载（仅管理员）。
          </p>

          <AnimeSubscriptionFormFields
            variant='modal'
            form={form}
            setForm={setForm}
            sourceNames={sourceNames}
            resetKey={resetCount}
            optionsSlot={
              <>
                <label className='flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300'>
                  <input
                    type='checkbox'
                    checked={form.onePerEpisode}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        onePerEpisode: e.target.checked,
                      }))
                    }
                    className='rounded border-gray-300'
                  />
                  单集只下载一次（同集多种子时只入队一条）
                </label>
                <label className='flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300'>
                  <input
                    type='checkbox'
                    checked={form.refillMissingEpisodes}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        refillMissingEpisodes: e.target.checked,
                      }))
                    }
                    className='rounded border-gray-300'
                  />
                  缺集重新检索（跳集时按「番名+集数」补搜）
                </label>
              </>
            }
          />

          {error ? (
            <p className='text-sm text-red-600 dark:text-red-400'>{error}</p>
          ) : null}
        </div>

        <div className='shrink-0 flex justify-end gap-2 border-t border-gray-200 px-4 py-3 dark:border-gray-700'>
          <ApexButton
            tone='surface'
            size='md'
            pull={false}
            onClick={onClose}
            disabled={loading}
          >
            取消
          </ApexButton>
          <ApexButton
            tone='primary'
            size='md'
            pull={false}
            onClick={handleSubmit}
            disabled={loading}
            icon={
              loading ? (
                <Loader2 size={16} className='animate-spin' aria-hidden='true' />
              ) : undefined
            }
            iconPosition='start'
          >
            添加订阅
          </ApexButton>
        </div>
      </div>
    </div>,
    document.body
  );
}
