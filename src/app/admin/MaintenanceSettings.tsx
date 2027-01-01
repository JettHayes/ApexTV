'use client';

/* eslint-disable @typescript-eslint/no-explicit-any, no-console, @typescript-eslint/no-non-null-assertion,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

import { Loader2 } from 'lucide-react';

import { useEffect, useMemo, useState } from 'react';

import { AdminConfig } from '@/lib/admin.types';

import { ApexButton } from '@/components/ui/ApexButton';

import { AdminSwitch } from './AdminControls';
import {
  AlertModal,
  useAlertModal,
  showError,
  showSuccess,
  useLoadingState,
} from './AdminShared';

import { getAdminConfigVersion } from '@/lib/admin-config-client';
import {
  planSubscription,
  readDocument,
  labels,
  type LocalRules,
} from '@/lib/subscription-merge';

// 配置文件和远程订阅
export const ConfigFileComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [configContent, setConfigContent] = useState('');
  const [subscriptionUrl, setSubscriptionUrl] = useState('');
  const [autoUpdate, setAutoUpdate] = useState(false);
  const [lastCheckTime, setLastCheckTime] = useState<string>('');
  const [subscriptionProxy, setSubscriptionProxy] = useState('');
  const [choices, setChoices] = useState<LocalRules>({});
  const [filter, setFilter] = useState('');
  const [snapshot, setSnapshot] = useState<{
    config: AdminConfig;
    revision: string;
  } | null>(null);
  const preview = useMemo(() => {
    try {
      if (!config || !configContent.trim()) throw new Error('配置内容不能为空');
      return { ...planSubscription(config, configContent, choices), error: '' };
    } catch (error) {
      return {
        rows: [],
        changes: [],
        error:
          error instanceof SyntaxError
            ? 'JSON 语法错误，请检查引号、逗号和括号'
            : error instanceof Error
              ? error.message
              : '配置内容无效',
      };
    }
  }, [configContent, config, choices]);
  const busy =
    isLoading('saveConfig') ||
    isLoading('fetchConfig') ||
    isLoading('uploadConfig');
  const dirty =
    Object.keys(choices).length > 0 ||
    configContent !== (config?.ConfigFile || '') ||
    subscriptionUrl !== (config?.ConfigSubscribtion?.URL || '') ||
    subscriptionProxy !== (config?.ConfigSubscribtion?.Proxy || '') ||
    autoUpdate !== Boolean(config?.ConfigSubscribtion?.AutoUpdate) ||
    lastCheckTime !== (config?.ConfigSubscribtion?.LastCheck || '');

  useEffect(() => {
    setChoices({});
    setConfigContent(config?.ConfigFile || '');
    if (config?.ConfigSubscribtion) {
      setSubscriptionUrl(config.ConfigSubscribtion.URL);
      setAutoUpdate(config.ConfigSubscribtion.AutoUpdate);
      setLastCheckTime(config.ConfigSubscribtion.LastCheck || '');
      setSubscriptionProxy(config.ConfigSubscribtion.Proxy || '');
    }
  }, [config]);

  // 拉取订阅配置
  const handleFetchConfig = async () => {
    if (!subscriptionUrl.trim()) {
      showError('请输入订阅URL', showAlert);
      return;
    }

    if (
      configContent !== (config?.ConfigFile || '') &&
      !window.confirm('拉取订阅将替换当前编辑框中尚未保存的配置，是否继续？')
    )
      return;
    await withLoading('fetchConfig', async () => {
      try {
        const resp = await fetch('/api/admin/config_subscription/fetch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            url: subscriptionUrl,
            proxy: subscriptionProxy,
          }),
        });

        if (!resp.ok) {
          const data = await resp.json().catch(() => ({}));
          throw new Error(data.error || `拉取失败: ${resp.status}`);
        }

        const data = await resp.json();
        if (data.configContent) {
          readDocument(data.configContent);
          setConfigContent(data.configContent);
          // 更新本地配置的最后检查时间
          const currentTime = new Date().toISOString();
          setLastCheckTime(currentTime);
          showSuccess('已载入订阅草稿，请查看变更并保存', showAlert);
        } else {
          showError('拉取失败：未获取到配置内容', showAlert);
        }
      } catch (err) {
        showError(err instanceof Error ? err.message : '拉取失败', showAlert);
        throw err;
      }
    });
  };

  // 处理文件上传
  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // 检查文件类型
    if (!file.name.toLowerCase().endsWith('.json')) {
      showError('请上传JSON格式的文件', showAlert);
      return;
    }

    await withLoading('uploadConfig', async () => {
      try {
        const fileContent = await file.text();

        // 验证JSON格式
        let parsedConfig;
        try {
          parsedConfig = readDocument(fileContent);
        } catch (parseError) {
          showError(
            parseError instanceof Error && !(parseError instanceof SyntaxError)
              ? parseError.message
              : 'JSON 格式错误，请检查文件内容',
            showAlert
          );
          return;
        }

        // 检查是否包含api_site字段
        if (!parsedConfig.api_site) {
          showError('配置文件必须包含api_site字段', showAlert);
          return;
        }

        // 根据api字段进行去重
        const existingConfig = readDocument(configContent.trim() || '{}');
        const merged = new Map(Object.entries(existingConfig.api_site || {}));
        const existingApis = new Set(
          Array.from(merged.values(), (site) => site.api)
        );
        let duplicateCount = 0;
        for (const [key, site] of Object.entries(parsedConfig.api_site)) {
          if (existingApis.has(site.api)) {
            duplicateCount++;
            continue;
          }
          merged.set(key, site);
          existingApis.add(site.api);
        }
        const mergedConfig = {
          ...existingConfig,
          ...parsedConfig,
          api_site: Object.fromEntries(merged),
        };

        // 更新配置内容
        setConfigContent(JSON.stringify(mergedConfig, null, 2));

        const message =
          duplicateCount > 0
            ? `已合并到草稿，跳过了 ${duplicateCount} 个重复的API`
            : '已合并到草稿，请查看变更并保存';
        showSuccess(message, showAlert);
      } catch (err) {
        showError(
          err instanceof Error ? err.message : '文件上传失败',
          showAlert
        );
        throw err;
      }
    });

    // 清空文件输入
    event.target.value = '';
  };

  // 保存配置文件
  const handleSave = async () => {
    if (!config || preview.error || busy) return;
    await withLoading('saveConfig', async () => {
      try {
        const resp = await fetch('/api/admin/config_file', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': getAdminConfigVersion(config),
          },
          body: JSON.stringify({
            localRules: choices,
            configFile: configContent,
            subscriptionUrl,
            autoUpdate,
            lastCheckTime,
            proxy: subscriptionProxy,
          }),
        });

        if (!resp.ok) {
          const data = await resp.json().catch(() => ({}));
          throw new Error(data.error || `保存失败: ${resp.status}`);
        }

        const revision = resp.headers.get('X-Apex-Revision');
        if (revision) setSnapshot({ config, revision });
        await refreshConfig();
        showSuccess('配置文件保存成功', showAlert);
      } catch (err) {
        showError(err instanceof Error ? err.message : '保存失败', showAlert);
        throw err;
      }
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
    <div className='apex-admin-fields space-y-4' data-admin-dirty={dirty}>
      {/* 配置订阅区域 */}
      <div className='apex-admin-config-group'>
        <div className='flex flex-wrap items-center justify-between gap-3 mb-6'>
          <h3 className='text-sm font-semibold text-apex-text'>配置订阅</h3>
          <div className='text-sm text-gray-500 dark:text-gray-400 px-3 py-1.5 rounded-full'>
            最近拉取 ·
            {lastCheckTime
              ? new Date(lastCheckTime).toLocaleString('zh-CN')
              : '尚未拉取'}
          </div>
        </div>

        <div className='space-y-6'>
          {config.ConfigSubscribtion?.LastFailure && (
            <p role='status' className='text-amber-600'>
              上次自动更新失败 · {config.ConfigSubscribtion.LastFailure}
            </p>
          )}
          {/* 订阅URL输入 */}
          <div>
            <label
              htmlFor='subscription-url'
              className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3'
            >
              订阅 URL
            </label>
            <input
              type='url'
              id='subscription-url'
              value={subscriptionUrl}
              onChange={(e) => setSubscriptionUrl(e.target.value)}
              placeholder='https://example.com/config.json'
              disabled={busy}
              className='w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent transition-all duration-200 shadow-sm hover:border-gray-400 dark:hover:border-gray-500'
            />
            <p className='mt-2 text-xs text-gray-500 dark:text-gray-400'>
              输入配置文件的订阅地址，要求 JSON 格式，且使用 Base58 编码
            </p>
          </div>

          {/* 拉取配置代理 */}
          <div>
            <label
              htmlFor='subscription-proxy'
              className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-3'
            >
              拉取配置代理
            </label>
            <input
              type='text'
              id='subscription-proxy'
              disabled={busy}
              value={subscriptionProxy}
              onChange={(e) => setSubscriptionProxy(e.target.value)}
              placeholder='http://127.0.0.1:7890（可选）'
              className='w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 focus:ring-2 focus:ring-apex-accent focus:border-transparent transition-all duration-200 shadow-sm hover:border-gray-400 dark:hover:border-gray-500'
            />
          </div>

          {/* 拉取配置按钮 */}
          <div className='pt-2'>
            <ApexButton
              type='button'
              tone='primary'
              size='md'
              pull={false}
              icon={
                isLoading('fetchConfig') ? (
                  <Loader2
                    className='h-4 w-4 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={() => {
                void Promise.resolve(handleFetchConfig()).catch(() => {});
              }}
              disabled={busy || !subscriptionUrl.trim()}
              className='w-full'
            >
              {isLoading('fetchConfig') ? '拉取中…' : '拉取配置'}
            </ApexButton>
          </div>

          {/* 自动更新开关 */}
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div>
              <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                自动更新
              </label>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                启用后系统将定期自动拉取最新配置
              </p>
            </div>
            <AdminSwitch
              label='自动更新'
              checked={autoUpdate}
              onChange={setAutoUpdate}
              disabled={busy}
            />
          </div>
        </div>
      </div>

      {/* 配置文件编辑区域 */}
      <div className='apex-admin-config-group space-y-4'>
        <h3 className='apex-admin-group-title'>配置文件编辑</h3>
        <div className='relative'>
          <textarea
            aria-label='配置文件 JSON'
            aria-invalid={!!preview.error}
            value={configContent}
            onChange={(e) => setConfigContent(e.target.value)}
            rows={20}
            placeholder='请输入配置文件内容（JSON 格式）...'
            disabled={busy}
            className='w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 font-mono text-sm leading-relaxed resize-none focus:ring-2 focus:ring-apex-accent focus:border-transparent transition-all duration-200 hover:border-gray-400 dark:hover:border-gray-500'
            style={{
              fontFamily:
                'ui-monospace, SFMono-Regular, "SF Mono", Consolas, "Liberation Mono", Menlo, monospace',
            }}
            spellCheck={false}
            data-gramm={false}
          />
        </div>

        {/* 文件上传区域 */}
        <div className='border-t border-gray-200 dark:border-gray-700 pt-4'>
          <div className='flex items-center justify-between mb-3'>
            <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
              上传JSON配置文件
            </label>
            <div className='text-xs text-gray-500 dark:text-gray-400'>
              支持根据API字段自动去重
            </div>
          </div>
          <div className='relative'>
            <input
              type='file'
              accept='.json'
              onChange={handleFileUpload}
              disabled={busy}
              className='hidden'
              id='json-file-upload'
            />
            <label
              htmlFor='json-file-upload'
              className={`flex items-center justify-center w-full px-4 py-3 border-2 border-dashed border-gray-300 dark:border-gray-600 rounded-lg cursor-pointer transition-colors ${
                isLoading('uploadConfig')
                  ? 'bg-gray-100 dark:bg-gray-800 cursor-not-allowed opacity-50'
                  : 'bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 hover:border-gray-400 dark:hover:border-gray-500'
              }`}
            >
              <div className='flex items-center space-x-2'>
                {isLoading('uploadConfig') ? (
                  <>
                    <div className='w-4 h-4 border-2 border-blue-600 border-t-transparent rounded-full animate-spin'></div>
                    <span className='text-sm text-gray-600 dark:text-gray-400'>
                      上传中...
                    </span>
                  </>
                ) : (
                  <>
                    <svg
                      className='w-5 h-5 text-apex-muted'
                      fill='none'
                      stroke='currentColor'
                      viewBox='0 0 24 24'
                    >
                      <path
                        strokeLinecap='round'
                        strokeLinejoin='round'
                        strokeWidth={2}
                        d='M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12'
                      />
                    </svg>
                    <span className='text-sm text-gray-600 dark:text-gray-400'>
                      点击选择 JSON 文件
                    </span>
                  </>
                )}
              </div>
            </label>
          </div>
          <p className='mt-2 text-xs text-gray-500 dark:text-gray-400'>
            视频源按 API 地址去重，同 Key
            的新地址将替换旧地址。文件中的其他字段将覆盖草稿中的同名字段。
          </p>
        </div>

        <details className='apex-admin-config-group'>
          <summary>订阅归属与冲突处理（{preview.rows.length}）</summary>
          <p>
            同名手动条目有差异时默认保留本地版本。勾选的字段将保留本地值，取消后恢复跟随订阅。脱离后可在对应管理页编辑。
          </p>
          <input
            type='search'
            aria-label='筛选订阅条目'
            placeholder='按名称筛选'
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <div className='max-h-80 overflow-y-auto divide-y divide-apex-line'>
            {preview.rows
              .filter((row) =>
                row.title.toLowerCase().includes(filter.trim().toLowerCase())
              )
              .map((row) => {
                const choose = (fields: string[]) =>
                  setChoices((prev) => ({ ...prev, [row.id]: fields }));
                const detached = row.keep.includes('*');
                return (
                  <div key={row.id} className='py-3 space-y-2'>
                    <div className='admin-inline'>
                      <strong>{row.title}</strong>
                      <span>{row.status}</span>
                    </div>
                    {!!row.changed.length && (
                      <p>
                        与订阅不同的字段有
                        {row.changed.map((f) => labels[f]).join('、')}
                      </p>
                    )}
                    <div className='flex flex-wrap items-center gap-3 text-sm'>
                      {row.fields.map((field) => (
                        <label
                          className='inline-flex items-center gap-1'
                          key={field}
                        >
                          <input
                            type='checkbox'
                            disabled={busy || detached}
                            checked={detached || row.keep.includes(field)}
                            onChange={(e) =>
                              choose(
                                e.target.checked
                                  ? [...row.keep, field]
                                  : row.keep.filter((f) => f !== field)
                              )
                            }
                          />
                          保留{labels[field]}
                        </label>
                      ))}
                      <ApexButton
                        type='button'
                        tone='surface'
                        size='sm'
                        disabled={busy}
                        onClick={() => choose(detached ? [] : ['*'])}
                      >
                        {detached ? '恢复订阅' : '脱离订阅'}
                      </ApexButton>
                      {!!row.keep.length && !detached && (
                        <ApexButton
                          type='button'
                          tone='surface'
                          size='sm'
                          disabled={busy}
                          onClick={() => choose([])}
                        >
                          全部跟随订阅
                        </ApexButton>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </details>
        {snapshot && (
          <div className='apex-admin-config-group'>
            <p>
              上次保存前的快照仅在当前页面保留。其他配置发生变更后无法回退。
            </p>
            <ApexButton
              type='button'
              tone='surface'
              disabled={
                dirty ||
                busy ||
                snapshot.revision !== getAdminConfigVersion(config)
              }
              onClick={() =>
                withLoading('saveConfig', async () => {
                  if (
                    !window.confirm(
                      '将恢复上次保存前的配置文件、订阅、视频源、直播源和分类，是否继续？'
                    )
                  )
                    return;
                  try {
                    const prev = snapshot.config;
                    const resp = await fetch('/api/admin/config', {
                      method: 'POST',
                      headers: {
                        'Content-Type': 'application/json',
                        'If-Match': snapshot.revision,
                      },
                      body: JSON.stringify({
                        ...config,
                        ConfigFile: prev.ConfigFile,
                        ConfigSubscribtion: prev.ConfigSubscribtion,
                        SourceConfig: prev.SourceConfig,
                        LiveConfig: prev.LiveConfig,
                        CustomCategories: prev.CustomCategories,
                        SpecialSourceApis: prev.SpecialSourceApis,
                      }),
                    });
                    if (!resp.ok)
                      throw new Error('回退失败，配置可能已更新，请刷新核对');
                    setSnapshot(null);
                    await refreshConfig();
                    showSuccess('已恢复保存前的设置', showAlert);
                  } catch (e) {
                    showError(
                      e instanceof Error ? e.message : '回退失败',
                      showAlert
                    );
                  }
                })
              }
            >
              回退上次保存
            </ApexButton>
          </div>
        )}
        <section
          aria-label='配置变更预览'
          className='space-y-2 rounded-lg border border-apex-line p-4'
        >
          <h4 className='text-sm font-semibold'>配置变更预览</h4>
          {preview.error ? (
            <p role='alert' className='text-sm text-red-600 dark:text-red-400'>
              {preview.error}
            </p>
          ) : (
            <p role='status' className='text-sm text-apex-muted'>
              视频源、直播源及分类共有 {preview.changes.length}{' '}
              项变更。移出文件的已有条目将转为手动维护，仍会保留。
            </p>
          )}
          {preview.changes.length > 0 && (
            <ul className='max-h-48 space-y-1 overflow-auto break-all text-sm'>
              {preview.changes.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          )}
        </section>
        <div className='apex-admin-action-bar'>
          <div className='mr-auto text-xs text-apex-muted'>
            {dirty ? '有未保存的修改' : '已与站点配置同步'}
          </div>
          <ApexButton
            type='button'
            tone='primary'
            size='md'
            pull={false}
            icon={
              isLoading('saveConfig') ? (
                <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
              ) : undefined
            }
            iconPosition='start'
            onClick={() => handleSave().catch(() => {})}
            disabled={busy || !!preview.error}
          >
            {isLoading('saveConfig') ? '保存中…' : '保存修改'}
          </ApexButton>
        </div>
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
