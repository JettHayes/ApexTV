'use client';

import { FlaskConical, Loader2, Sparkles, X } from 'lucide-react';
import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useState } from 'react';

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
import { readJsonResponse } from '@/lib/app-error';
import type { EpisodeTestResult } from '@/types/anime-subscription';

import OpenListPathInput from '@/components/OpenListPathInput';
import { ApexButton } from '@/components/ui/ApexButton';

export type AnimeSubscriptionSourceType = 'acgrip' | 'mikan' | 'dmhy' | 'nyaa';

export interface AnimeSubscriptionFormState {
  title: string;
  filterText: string;
  excludeText: string;
  source: AnimeSubscriptionSourceType;
  lastEpisode: number;
  enabled: boolean;
  onePerEpisode: boolean;
  refillMissingEpisodes: boolean;
  episodeRegex: string;
  downloadPath: string;
}

export function createInitialAnimeSubscriptionForm(
  overrides: Partial<AnimeSubscriptionFormState> = {}
): AnimeSubscriptionFormState {
  return {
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
    ...overrides,
  };
}

/** 校验自定义集数正则（客户端快速反馈） */
export function checkEpisodeRegex(regex: string): string | null {
  const trimmed = regex.trim();
  if (!trimmed) return null;
  try {
    // eslint-disable-next-line no-new
    new RegExp(trimmed);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : '正则无效';
  }
}

interface AnimeSubscriptionFormFieldsProps {
  variant: 'modal' | 'admin';
  form: AnimeSubscriptionFormState;
  setForm: Dispatch<SetStateAction<AnimeSubscriptionFormState>>;
  sourceNames: string[];
  resetKey?: string | number;
  optionsSlot?: ReactNode;
}

export function AnimeSubscriptionFormFields({
  variant,
  form,
  setForm,
  sourceNames,
  resetKey,
  optionsSlot,
}: AnimeSubscriptionFormFieldsProps) {
  const [recognizing, setRecognizing] = useState(false);
  const [recognizeError, setRecognizeError] = useState('');
  const [recognition, setRecognition] = useState<FansubRecognizeResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState('');
  const [testResult, setTestResult] = useState<EpisodeTestResult | null>(null);

  useEffect(() => {
    setRecognizeError('');
    setRecognition(null);
    setTestError('');
    setTestResult(null);
  }, [resetKey]);

  const isModal = variant === 'modal';

  const fieldBaseClass = isModal
    ? 'px-3 py-2 rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-sm'
    : 'px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-2 focus:ring-apex-accent';
  const inputClass = `w-full ${fieldBaseClass}`;
  const iconSize = isModal ? 13 : 14;

  const chipClass = (active: boolean) =>
    `px-2 py-0.5 text-xs rounded-full border transition-colors ${
      isModal
        ? active
          ? 'bg-green-600 text-white border-green-600'
          : 'bg-gray-50 dark:bg-gray-700/60 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-600'
        : active
          ? 'bg-apex-action text-apex-action-ink border-transparent'
          : 'bg-gray-50 dark:bg-gray-700/50 text-gray-700 dark:text-gray-200 border-gray-200 dark:border-gray-600 hover:border-apex-accent hover:text-apex-accent'
    }`;

  const parseJson = async <T,>(res: Response, fallbackOnError: boolean): Promise<T> => {
    if (isModal) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return readJsonResponse<any>(res, '内容操作');
    }
    if (fallbackOnError) {
      return (await res.json().catch(() => ({}))) as T;
    }
    return (await res.json()) as T;
  };

  const handleFansubSelect = (preset: AnimeFansubPreset) => {
    setForm((prev) => ({
      ...prev,
      filterText: applyFansubSingleSelect(prev.filterText, preset),
    }));
  };

  const handleExcludeSelect = (preset: AnimeExcludePreset) => {
    setForm((prev) => ({
      ...prev,
      excludeText: applyExcludeSingleSelect(prev.excludeText, preset),
    }));
  };

  /** 智能识别：按番剧名在当前源搜一次，对结果做字幕组 × 字幕形态分组 */
  const handleRecognize = async () => {
    const keyword = form.title.trim();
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
        body: JSON.stringify({ title: keyword, source: form.source }),
      });
      if (!res.ok) {
        const data = await parseJson<{ error?: string }>(res, true);
        throw new Error(data.error || '智能识别失败');
      }
      const data = await parseJson<FansubRecognizeResult>(res, false);
      setRecognition(data);
    } catch (e) {
      setRecognition(null);
      setRecognizeError(e instanceof Error ? e.message : '智能识别失败');
    } finally {
      setRecognizing(false);
    }
  };

  /** 点击识别结果：将「字幕组&字幕形态」写入过滤关键词（替换） */
  const applyRecognition = (fansub: FansubRecognition, variantItem: FansubVariant) => {
    setForm((prev) => ({
      ...prev,
      filterText: buildFilterTextFromRecognition(
        fansub.fansubFilter,
        variantItem.filter
      ),
    }));
  };

  /** 测试：按当前表单实际搜索一次，展示关键词命中与集数提取结果 */
  const handleTest = async () => {
    const keyword = form.title.trim();
    if (!keyword) {
      setTestError('请先填写番剧名称');
      return;
    }
    if (!form.filterText.trim()) {
      setTestError('请先填写过滤关键词');
      return;
    }
    const regexError = checkEpisodeRegex(form.episodeRegex);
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
          filterText: form.filterText.trim(),
          excludeText: form.excludeText.trim(),
          source: form.source,
          episodeRegex: form.episodeRegex.trim(),
          lastEpisode: form.lastEpisode,
        }),
      });
      if (!res.ok) {
        const data = await parseJson<{ error?: string }>(res, true);
        throw new Error(data.error || '测试失败');
      }
      const data = await parseJson<EpisodeTestResult>(res, false);
      setTestResult(data);
    } catch (e) {
      setTestResult(null);
      setTestError(e instanceof Error ? e.message : '测试失败');
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      <div>
        <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
          番剧名称 *
        </label>
        <input
          type={isModal ? undefined : 'text'}
          value={form.title}
          onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
          className={inputClass}
          placeholder={isModal ? '搜索用的番剧名' : '葬送的芙莉莲'}
        />
        {!isModal && (
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            用作 ACG 源搜索词
          </p>
        )}
      </div>

      <div>
        <div
          className={
            isModal
              ? 'flex items-center justify-between mb-1'
              : 'flex flex-wrap items-center justify-between gap-2 mb-1'
          }
        >
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
            过滤关键词 *
          </label>
          <ApexButton
            type={isModal ? undefined : 'button'}
            tone='surface'
            size='sm'
            pull={false}
            onClick={handleRecognize}
            disabled={recognizing}
            title='按番剧名搜索一次，识别字幕组与字幕形态'
            icon={
              recognizing ? (
                <Loader2 size={iconSize} className='animate-spin' aria-hidden='true' />
              ) : (
                <Sparkles size={iconSize} aria-hidden='true' />
              )
            }
            iconPosition='start'
          >
            智能识别
          </ApexButton>
        </div>
        <input
          type={isModal ? undefined : 'text'}
          value={form.filterText}
          onChange={(e) => setForm((prev) => ({ ...prev, filterText: e.target.value }))}
          className={inputClass}
          placeholder={isModal ? '喵萌奶茶屋&简日双语' : '喵萌奶茶屋&(简日双语|简日内嵌)'}
        />
        {!isModal && (
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            支持 &amp; | ()
          </p>
        )}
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
                    {fansub.variants.map((variantItem) => (
                      <button
                        key={variantItem.id}
                        type='button'
                        title={variantItem.sampleTitle}
                        onClick={() => applyRecognition(fansub, variantItem)}
                        className={chipClass(
                          form.filterText ===
                            buildFilterTextFromRecognition(
                              fansub.fansubFilter,
                              variantItem.filter
                            )
                        )}
                      >
                        {variantItem.label} ×{variantItem.count}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : null}
        {isModal ? (
          <>
            <p className='mt-1 text-[11px] text-gray-400'>字幕组</p>
            <div className='mt-1.5 flex flex-wrap gap-1.5'>
              {ANIME_FANSUB_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type='button'
                  title={p.hint ? `${p.insert}\n${p.hint}` : p.insert}
                  onClick={() => handleFansubSelect(p)}
                  className={chipClass(isFansubPresetActive(form.filterText, p))}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </>
        ) : (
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
                  className={chipClass(isFansubPresetActive(form.filterText, p))}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div>
        <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
          排除关键词
        </label>
        <input
          type={isModal ? undefined : 'text'}
          value={form.excludeText}
          onChange={(e) => setForm((prev) => ({ ...prev, excludeText: e.target.value }))}
          className={inputClass}
          placeholder='先行|预告|PV'
        />
        {!isModal && (
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            可选；支持 &amp; | ()
          </p>
        )}
        <div className='mt-2 flex flex-wrap gap-1.5'>
          {ANIME_EXCLUDE_PRESETS.map((p) => (
            <button
              key={p.id}
              type='button'
              title={p.insert}
              onClick={() => handleExcludeSelect(p)}
              className={chipClass(isExcludePresetActive(form.excludeText, p))}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <div
          className={
            isModal
              ? 'flex items-center justify-between mb-1'
              : 'flex flex-wrap items-center justify-between gap-2 mb-1'
          }
        >
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300'>
            集数提取正则
          </label>
          <ApexButton
            type={isModal ? undefined : 'button'}
            tone='surface'
            size='sm'
            pull={false}
            onClick={handleTest}
            disabled={testing}
            title='按当前表单实际搜索一次，查看能过滤到哪些集数'
            icon={
              testing ? (
                <Loader2 size={iconSize} className='animate-spin' aria-hidden='true' />
              ) : (
                <FlaskConical size={iconSize} aria-hidden='true' />
              )
            }
            iconPosition='start'
          >
            测试
          </ApexButton>
        </div>
        <input
          type={isModal ? undefined : 'text'}
          value={form.episodeRegex}
          onChange={(e) => setForm((prev) => ({ ...prev, episodeRegex: e.target.value }))}
          className={inputClass}
          placeholder='第(\d{1,3})[话話集]'
        />
        <p
          className={
            isModal
              ? 'mt-1 text-[11px] text-gray-400'
              : 'mt-1 text-xs text-gray-500 dark:text-gray-400'
          }
        >
          {isModal
            ? '可选；首个捕获组将作为集数，留空使用内置规则'
            : '可选；首个捕获组将作为集数（无捕获组时取整个匹配），留空使用内置规则'}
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
                          isModal
                            ? isNew
                              ? 'bg-green-600 text-white border-green-600'
                              : 'bg-gray-50 dark:bg-gray-700/60 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-gray-600'
                            : isNew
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

      <div className={isModal ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-1 md:grid-cols-2 gap-4'}>
        <div>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
            搜索源
          </label>
          <select
            value={form.source}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                source: e.target.value as AnimeSubscriptionSourceType,
              }))
            }
            className={inputClass}
          >
            <option value='mikan'>{isModal ? '蜜柑' : '蜜柑 (Mikan)'}</option>
            <option value='acgrip'>ACG.RIP</option>
            <option value='dmhy'>{isModal ? '动漫花园' : '动漫花园 (DMHY)'}</option>
            <option value='nyaa'>Nyaa</option>
          </select>
        </div>
        <div>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
            当前集数
          </label>
          <input
            type='number'
            min={0}
            value={form.lastEpisode}
            onChange={(e) =>
              setForm((prev) => ({
                ...prev,
                lastEpisode: parseInt(e.target.value, 10) || 0,
              }))
            }
            className={inputClass}
          />
          {!isModal && (
            <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
              已看到第几集
            </p>
          )}
        </div>
      </div>

      <div>
        <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
          覆盖路径
        </label>
        <OpenListPathInput
          value={form.downloadPath}
          onChange={(value) => setForm((prev) => ({ ...prev, downloadPath: value }))}
          sourceNames={sourceNames}
          placeholder='/anime'
          fieldClass={fieldBaseClass}
        />
        <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
          {isModal
            ? '可选；留空用「离线下载目录/番剧名称」'
            : '可选；留空用「离线下载目录/番剧名称」，填写后为「该路径/番剧名称」（源按左侧选择，默认主源）'}
        </p>
      </div>

      {optionsSlot}
    </>
  );
}
