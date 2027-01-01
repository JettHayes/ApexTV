'use client';

/* eslint-disable @typescript-eslint/no-explicit-any, no-console, @typescript-eslint/no-non-null-assertion,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

import { AlertTriangle, Check, Loader2, Plus } from 'lucide-react';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  adminConfigSaveError,
  getAdminConfigVersion,
} from '@/lib/admin-config-client';
import { AdminConfig } from '@/lib/admin.types';

import { readJsonResponse, reportAppError } from '@/lib/app-error';

import { BookSource } from '@/lib/book.types';

import { GlassTabs } from '@/components/liquid-glass';

import { ApexButton } from '@/components/ui/ApexButton';

import { AdminSecretInput, AdminSwitch } from './AdminControls';
import { SettingsPanels } from './SettingsPanels';
import {
  adminBtnTone,
  AlertModal,
  useAlertModal,
  showError,
  showSuccess,
  confirmAdminDelete,
  useLoadingState,
  rememberAdminAction,
} from './AdminShared';

// 漫画服务
export const SuwayomiConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [enabled, setEnabled] = useState(false);
  const [serverURL, setServerURL] = useState('');
  const [authMode, setAuthMode] = useState<
    'none' | 'basic_auth' | 'simple_login'
  >('none');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [defaultLang, setDefaultLang] = useState('zh');
  const [sourceIds, setSourceIds] = useState('');
  const [maxSources, setMaxSources] = useState(10);
  const [showMangaDisclaimer, setShowMangaDisclaimer] = useState(false);
  const [mangaCountdown, setMangaCountdown] = useState(10);

  useEffect(() => {
    if (config?.SuwayomiConfig) {
      setEnabled(config.SuwayomiConfig.Enabled || false);
      setServerURL(config.SuwayomiConfig.ServerURL || '');
      setAuthMode(config.SuwayomiConfig.AuthMode || 'none');
      setUsername(config.SuwayomiConfig.Username || '');
      setPassword(config.SuwayomiConfig.Password || '');
      setDefaultLang(config.SuwayomiConfig.DefaultLang || 'zh');
      setSourceIds((config.SuwayomiConfig.SourceIds || []).join(','));
      setMaxSources(config.SuwayomiConfig.MaxSources || 10);
    }
  }, [config]);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (showMangaDisclaimer && mangaCountdown > 0) {
      timer = setTimeout(() => setMangaCountdown(mangaCountdown - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [showMangaDisclaimer, mangaCountdown]);

  const buildConfig = () => ({
    Enabled: enabled,
    ServerURL: serverURL,
    AuthMode: authMode,
    Username: authMode === 'none' ? '' : username,
    Password: authMode === 'none' ? '' : password,
    DefaultLang: defaultLang || 'zh',
    SourceIds: sourceIds
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean),
    MaxSources: Math.max(1, maxSources || 10),
  });

  const handleSave = async () => {
    await withLoading('saveSuwayomi', async () => {
      try {
        if (!config) throw new Error('配置未加载');

        const response = await fetch('/api/admin/config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': getAdminConfigVersion(config),
          },
          body: JSON.stringify({
            ...config,
            SuwayomiConfig: buildConfig(),
          }),
        });

        if (!response.ok) {
          const data = await readJsonResponse<any>(response, '管理设置');
          throw adminConfigSaveError(response.status, data.error || '保存失败');
        }

        await refreshConfig();
        showSuccess('漫画后端配置已保存', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '保存失败',
          showAlert
        );
        throw error;
      }
    });
  };

  const handleTest = async () => {
    await withLoading('testSuwayomi', async () => {
      try {
        const response = await fetch('/api/admin/suwayomi', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ServerURL: serverURL,
            AuthMode: authMode,
            Username: username,
            Password: password,
            DefaultLang: defaultLang,
          }),
        });

        const data = await readJsonResponse<any>(response, '管理设置');
        if (!response.ok || !data.success) {
          throw new Error(data.message || data.error || '测试连接失败');
        }

        showSuccess(data.message || '连接成功', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '测试连接失败',
          showAlert
        );
        throw error;
      }
    });
  };

  return (
    <div className='apex-admin-fields space-y-6'>
      <details className='apex-admin-config-group'>
        <summary>关于漫画展馆 / Suwayomi</summary>
        <div className='space-y-1 text-sm text-apex-muted'>
          <p>
            • 漫画展馆通过 Suwayomi Server 的 GraphQL
            接口搜索、拉取章节与阅读页。
          </p>
          <p>
            • 认证仅支持 basic_auth 与
            simple_login；未开启认证时请选择“无认证”。
          </p>
          <p>• 可限制默认语言、可用源白名单，以及单次搜索最多查询的源数量。</p>
          <p>• 保存后漫画模块会优先使用这里的配置，环境变量只作为兜底。</p>
        </div>
      </details>

      <section
        aria-label='漫画服务配置'
        className='apex-admin-config-group space-y-4'
      >
        <div className='flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700'>
          <div>
            <h3 className='text-sm font-medium text-gray-900 dark:text-white'>
              启用漫画展馆
            </h3>
            <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
              开启前请检查服务连接和搜索范围，关闭后保留服务配置。
            </p>
          </div>
          <AdminSwitch
            label='启用漫画展馆'
            checked={enabled}
            onChange={(next) => {
              if (next) {
                setShowMangaDisclaimer(true);
                setMangaCountdown(10);
              } else {
                setEnabled(false);
              }
            }}
          />
        </div>

        {/* 漫画展馆免责声明弹窗 */}
        {showMangaDisclaimer &&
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
                        setShowMangaDisclaimer(false);
                        setMangaCountdown(10);
                      }}
                    >
                      取消
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='md'
                      pull={false}
                      onClick={() => {
                        setEnabled(true);
                        setShowMangaDisclaimer(false);
                        setMangaCountdown(10);
                      }}
                      disabled={mangaCountdown > 0}
                      className={adminBtnTone.danger}
                    >
                      {mangaCountdown > 0
                        ? `确认 (${mangaCountdown}s)`
                        : '确认启用'}
                    </ApexButton>
                  </div>
                </div>
              </div>
            </div>,
            document.body
          )}

        <h3 className='apex-admin-group-title'>连接与认证</h3>
        <div className='apex-admin-field-row'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            Suwayomi 服务地址
          </label>
          <input
            type='text'
            value={serverURL}
            onChange={(e) => setServerURL(e.target.value)}
            placeholder='http://127.0.0.1:4567'
            className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
          />
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            只填服务根地址，程序会自动拼接 /api/graphql。
          </p>
        </div>

        <div className='apex-admin-field-row'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            认证方式
          </label>
          <div className='grid grid-cols-1 gap-2 md:grid-cols-3'>
            {[
              { value: 'none', label: '无认证' },
              { value: 'basic_auth', label: 'HTTP 基础认证' },
              { value: 'simple_login', label: '表单登录' },
            ].map((item) => (
              <ApexButton
                aria-pressed={authMode === item.value}
                key={item.value}
                type='button'
                tone={authMode === item.value ? 'primary' : 'surface'}
                size='sm'
                pull={false}
                onClick={() =>
                  setAuthMode(
                    item.value as 'none' | 'basic_auth' | 'simple_login'
                  )
                }
                className='w-full'
              >
                {item.label}
              </ApexButton>
            ))}
          </div>
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            HTTP 基础认证使用 Basic Authorization 请求头，表单登录会向
            /login.html 提交凭据并复用 Cookie。
          </p>
        </div>

        {authMode !== 'none' && (
          <div className='grid grid-cols-1 gap-4 md:grid-cols-2'>
            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                用户名
              </label>
              <input
                type='text'
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder='登录用户名'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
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
                placeholder='登录密码'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
              />
            </div>
          </div>
        )}

        <h3 className='apex-admin-group-title'>语言与搜索范围</h3>
        <div className='grid grid-cols-1 gap-4 md:grid-cols-2'>
          <div className='apex-admin-field-row'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              默认语言
            </label>
            <input
              type='text'
              value={defaultLang}
              onChange={(e) => setDefaultLang(e.target.value)}
              placeholder='zh'
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
          </div>
          <div className='apex-admin-field-row'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              单次搜索最大源数
            </label>
            <input
              type='number'
              min='1'
              value={maxSources}
              onChange={(e) => setMaxSources(parseInt(e.target.value) || 10)}
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
          </div>
        </div>

        <div className='apex-admin-field-row'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            源白名单
          </label>
          <textarea
            value={sourceIds}
            onChange={(e) => setSourceIds(e.target.value)}
            rows={3}
            placeholder='留空表示使用默认语言下全部源；填写时用英文逗号分隔 sourceId'
            className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
          />
        </div>

        <div className='apex-admin-action-bar'>
          <ApexButton
            type='button'
            tone='surface'
            size='md'
            pull={false}
            icon={
              isLoading('testSuwayomi') ? (
                <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
              ) : undefined
            }
            iconPosition='start'
            onClick={() => {
              void Promise.resolve(handleTest()).catch(() => {});
            }}
            disabled={!serverURL || isLoading('testSuwayomi')}
          >
            {isLoading('testSuwayomi') ? '测试中...' : '测试连接'}
          </ApexButton>
          <ApexButton
            type='button'
            tone='primary'
            size='md'
            pull={false}
            icon={
              isLoading('saveSuwayomi') ? (
                <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
              ) : undefined
            }
            iconPosition='start'
            onClick={() => handleSave().catch(() => {})}
            disabled={isLoading('saveSuwayomi')}
          >
            {isLoading('saveSuwayomi') ? '保存中...' : '保存修改'}
          </ApexButton>
        </div>
      </section>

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

export const OPDSConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [panel, setPanel] = useState('opds');
  const [modified, setModified] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [cacheTTL, setCacheTTL] = useState(10 * 60 * 1000);
  const [sources, setSources] = useState<BookSource[]>([]);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [legadoSubscriptionName, setLegadoSubscriptionName] = useState('');
  const [legadoSubscriptionUrl, setLegadoSubscriptionUrl] = useState('');
  const [subscriptionChanges, setSubscriptionChanges] = useState<
    Record<string, boolean>
  >({});
  const legadoSubscriptions = (
    config?.OPDSConfig?.LegadoSubscriptions || []
  ).map((item) =>
    subscriptionChanges[item.id] === undefined
      ? item
      : { ...item, enabled: subscriptionChanges[item.id] }
  );
  const [showBooksDisclaimer, setShowBooksDisclaimer] = useState(false);
  const [booksCountdown, setBooksCountdown] = useState(10);

  // Legado 的导入、同步和移除直接生效，刷新时只更新订阅元数据。
  const baseline = useRef('');
  const books = config?.OPDSConfig;
  const savedSettings = JSON.stringify([
    books?.Enabled ?? false,
    books?.CacheTTL || 600000,
    books?.Sources || [],
  ]);
  useEffect(() => {
    if (modified || !config?.OPDSConfig) return;
    baseline.current = savedSettings;
    setEnabled(config.OPDSConfig.Enabled || false);
    setCacheTTL(config.OPDSConfig.CacheTTL || 10 * 60 * 1000);
    setSources(
      (config.OPDSConfig.Sources || []).map((item, index) => ({
        id: item.id || `source_${index + 1}`,
        name: item.name || `书源 ${index + 1}`,
        type: 'opds' as const,
        url: item.url || '',
        enabled: item.enabled !== false,
        authMode: item.authMode || 'none',
        username: item.username || '',
        password: item.password || '',
        headerName: item.headerName || '',
        headerValue: item.headerValue || '',
        searchTemplate: item.searchTemplate || '',
        preferFormat: item.preferFormat || ['epub', 'pdf'],
        language: item.language || '',
      }))
    );
    setEditingIndex(null);
  }, [savedSettings, modified]);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (showBooksDisclaimer && booksCountdown > 0) {
      timer = setTimeout(() => setBooksCountdown(booksCountdown - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [showBooksDisclaimer, booksCountdown]);

  const updateSource = (index: number, patch: Partial<BookSource>) => {
    setModified(true);
    setSources((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
    );
  };

  const addSource = () => {
    setModified(true);
    setSources((prev) => {
      const nextIndex = prev.length;
      setEditingIndex(nextIndex);
      let sourceNumber = nextIndex + 1;
      while (prev.some((item) => item.id === `source_${sourceNumber}`))
        sourceNumber++;
      return [
        ...prev,
        {
          id: `source_${sourceNumber}`,
          name: `书源 ${nextIndex + 1}`,
          type: 'opds' as const,
          url: '',
          enabled: true,
          authMode: 'none' as const,
          username: '',
          password: '',
          headerName: '',
          headerValue: '',
          searchTemplate: '',
          preferFormat: ['epub' as const, 'pdf' as const],
          language: '',
        },
      ];
    });
  };

  const removeSource = (index: number) => {
    confirmAdminDelete(showAlert, hideAlert, {
      target: sources[index]?.name || '书源',
      description: '仅移除此书源设置，保存配置后生效。',
      onConfirm: () => {
        setModified(true);
        setSources((prev) => prev.filter((_, idx) => idx !== index));
        setEditingIndex((prev) =>
          prev === index
            ? null
            : prev !== null && prev > index
              ? prev - 1
              : prev
        );
      },
    });
  };

  const normalizeSource = (source: BookSource, index: number) => ({
    id: source.id?.trim() || `source_${index + 1}`,
    name: source.name?.trim() || `书源 ${index + 1}`,
    type: 'opds' as const,
    url: source.url?.trim() || '',
    enabled: source.enabled !== false,
    authMode: source.authMode || 'none',
    username: source.authMode === 'none' ? '' : source.username?.trim() || '',
    password: source.authMode === 'none' ? '' : source.password || '',
    headerName:
      source.authMode === 'header' ? source.headerName?.trim() || '' : '',
    headerValue: source.authMode === 'header' ? source.headerValue || '' : '',
    searchTemplate: source.searchTemplate?.trim() || '',
    preferFormat: source.preferFormat?.length
      ? source.preferFormat
      : ['epub', 'pdf'],
    language: source.language?.trim() || '',
  });

  const buildConfig = () => ({
    Enabled: enabled,
    CacheTTL: Math.max(60_000, cacheTTL || 10 * 60 * 1000),
    Sources: sources.map(normalizeSource).filter((source) => !!source.url),
    LegadoSubscriptions: legadoSubscriptions || [],
  });

  const handleSave = async () => {
    await withLoading('saveOPDSConfig', async () => {
      try {
        if (!config) throw new Error('配置未加载');
        if (
          modified &&
          baseline.current &&
          baseline.current !== savedSettings
        ) {
          throw new Error(
            '书源配置已被其他操作修改，请保留草稿并刷新页面核对后再保存'
          );
        }
        const invalidIndex = sources.findIndex((source) => !source.url?.trim());
        if (invalidIndex >= 0) {
          setPanel('opds');
          setEditingIndex(invalidIndex);
          throw new Error('请补全 OPDS 书源地址或移除空白书源');
        }
        if (cacheTTL < 60_000) throw new Error('Feed 缓存时长至少为 1 分钟');
        const response = await fetch('/api/admin/config', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': getAdminConfigVersion(config),
          },
          body: JSON.stringify({ ...config, OPDSConfig: buildConfig() }),
        });
        const data = await readJsonResponse<any>(response, '管理设置');
        if (!response.ok)
          throw adminConfigSaveError(response.status, data.error || '保存失败');
        await refreshConfig();
        setModified(false);
        setSubscriptionChanges({});
        showSuccess('电子书源配置已保存', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '保存失败',
          showAlert
        );
        throw error;
      }
    });
  };

  const handleTest = async (index: number) => {
    await withLoading(`testOPDSConfig-${index}`, async () => {
      try {
        const source = normalizeSource(sources[index], index);
        if (!source.url) throw new Error('请先填写书源地址');
        const response = await fetch('/api/admin/opds', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            Enabled: true,
            CacheTTL: Math.max(60_000, cacheTTL || 10 * 60 * 1000),
            Sources: [source],
          }),
        });
        const data = await readJsonResponse<any>(response, '管理设置');
        if (!response.ok || !data.success)
          throw new Error(data.message || data.error || '测试连接失败');
        const result = Array.isArray(data.results) ? data.results[0] : null;
        showSuccess(
          result
            ? `${result.name}: 分类${
                result.capability.catalogSupported ? '√' : '×'
              } / 搜索${result.capability.searchSupported ? '√' : '×'}`
            : '测试成功',
          showAlert
        );
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '测试连接失败',
          showAlert
        );
        throw error;
      }
    });
  };

  const importLegadoSubscription = async () => {
    await withLoading('importLegadoSubscription', async () => {
      try {
        const response = await fetch('/api/admin/legado-subscriptions/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: legadoSubscriptionName,
            url: legadoSubscriptionUrl,
          }),
        });
        const data = await readJsonResponse<any>(response, '管理设置');
        if (!response.ok || !data.success)
          throw new Error(data.error || '导入 Legado 订阅失败');
        setLegadoSubscriptionName('');
        setLegadoSubscriptionUrl('');
        await refreshConfig();
        showSuccess(
          `已导入 ${data.subscription?.sourceCount || 0} 个 Legado 书源`,
          showAlert
        );
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '导入 Legado 订阅失败',
          showAlert
        );
        throw error;
      }
    });
  };

  const refreshLegadoSubscription = async (id: string) => {
    await withLoading(`refreshLegadoSubscription-${id}`, async () => {
      try {
        const response = await fetch(
          `/api/admin/legado-subscriptions/${encodeURIComponent(id)}/refresh`,
          { method: 'POST' }
        );
        const data = await readJsonResponse<any>(response, '管理设置');
        if (!response.ok || !data.success)
          throw new Error(data.error || '刷新 Legado 订阅失败');
        await refreshConfig();
        showSuccess(
          `已同步 ${data.subscription?.sourceCount || 0} 个 Legado 书源`,
          showAlert
        );
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '刷新 Legado 订阅失败',
          showAlert
        );
        throw error;
      }
    });
  };

  const deleteLegadoSubscription = async (id: string) => {
    confirmAdminDelete(showAlert, hideAlert, {
      target:
        (legadoSubscriptions || []).find(
          (subscription) => subscription.id === id
        )?.name || 'Legado 订阅',
      description: '删除此订阅及其导入的书源。',
      onConfirm: async () => {
        await withLoading(`deleteLegadoSubscription-${id}`, async () => {
          try {
            const response = await fetch(
              `/api/admin/legado-subscriptions/${encodeURIComponent(id)}`,
              { method: 'DELETE' }
            );
            const data = await readJsonResponse<any>(response, '管理设置');
            if (!response.ok || !data.success)
              throw new Error(data.error || '删除 Legado 订阅失败');
            setSubscriptionChanges((prev) => {
              const next = { ...prev };
              delete next[id];
              return next;
            });
            await refreshConfig();
            showSuccess('Legado 订阅已删除', showAlert);
          } catch (error) {
            showError(
              error instanceof Error ? error.message : '删除 Legado 订阅失败',
              showAlert
            );
            throw error;
          }
        });
      },
    });
  };

  return (
    <div
      className='apex-admin-fields space-y-6'
      data-admin-dirty={
        modified ||
        Boolean(
          legadoSubscriptionUrl.trim() || legadoSubscriptionName.trim()
        ) ||
        Object.keys(subscriptionChanges).length > 0
      }
    >
      <details className='apex-admin-config-group'>
        <summary>关于电子书馆 / OPDS / Legado</summary>
        <div className='space-y-1 text-sm text-apex-muted'>
          <p>• OPDS 源手动配置。</p>
          <p>• Legado 通过订阅 URL 导入。</p>
        </div>
      </details>

      <div className='flex items-center justify-between border-b border-gray-200 py-3 dark:border-gray-700'>
        <div>
          <h3 className='text-sm font-medium text-gray-900 dark:text-white'>
            启用电子书馆
          </h3>
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            关闭后不会展示电子书入口。
          </p>
        </div>
        <AdminSwitch
          label='启用电子书馆'
          checked={enabled}
          onChange={(next) => {
            if (next) {
              setShowBooksDisclaimer(true);
              setBooksCountdown(10);
            } else {
              setModified(true);
              setEnabled(false);
            }
          }}
        />
      </div>

      {/* 电子书馆免责声明弹窗 */}
      {showBooksDisclaimer &&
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
                      setShowBooksDisclaimer(false);
                      setBooksCountdown(10);
                    }}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={() => {
                      setModified(true);
                      setEnabled(true);
                      setShowBooksDisclaimer(false);
                      setBooksCountdown(10);
                    }}
                    disabled={booksCountdown > 0}
                    className={adminBtnTone.danger}
                  >
                    {booksCountdown > 0
                      ? `确认 (${booksCountdown}s)`
                      : '确认启用'}
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      <div className='apex-admin-config-group'>
        <div className='apex-admin-field-row'>
          <label htmlFor='opds-cache' className='block font-medium'>
            Feed 缓存时长（分钟）
          </label>
          <input
            id='opds-cache'
            type='number'
            min='1'
            step='any'
            value={cacheTTL / 60000 || ''}
            onChange={(event) => {
              setModified(true);
              setCacheTTL(Math.round(Number(event.target.value) * 60000));
            }}
            className='w-full border px-3 py-2'
          />
          <p className='text-xs text-apex-muted'>最低 1 分钟，默认 10 分钟。</p>
        </div>
      </div>
      <SettingsPanels
        label='电子书源管理'
        value={panel}
        onChange={setPanel}
        options={{ opds: 'OPDS 书源', legado: 'Legado 订阅' }}
      />

      <div
        data-admin-tab='legado'
        hidden={panel !== 'legado'}
        className='apex-admin-config-group'
      >
        <div className='mb-3 flex items-center justify-between gap-3'>
          <div>
            <h4 className='text-sm font-medium text-apex-text'>Legado 订阅</h4>
            <p className='mt-1 text-xs text-apex-muted'>
              实验性功能，仅支持部分简单订阅。导入、同步和删除立即生效，启停状态需保存修改。
            </p>
          </div>
          <ApexButton
            type='button'
            tone='primary'
            size='sm'
            pull={false}
            onClick={() => {
              void Promise.resolve(importLegadoSubscription()).catch(() => {});
            }}
            disabled={
              !legadoSubscriptionUrl.trim() ||
              isLoading('importLegadoSubscription')
            }
          >
            {isLoading('importLegadoSubscription') ? '导入中...' : '导入订阅'}
          </ApexButton>
        </div>
        <div className='grid grid-cols-1 gap-3 md:grid-cols-2'>
          <input
            aria-label='订阅名称'
            type='text'
            value={legadoSubscriptionName}
            onChange={(e) => setLegadoSubscriptionName(e.target.value)}
            placeholder='订阅名称（可选）'
            className='rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-amber-800 dark:bg-gray-900 dark:text-gray-100'
          />
          <input
            aria-label='Legado 订阅 URL'
            type='text'
            value={legadoSubscriptionUrl}
            onChange={(e) => setLegadoSubscriptionUrl(e.target.value)}
            placeholder='https://example.com/bookSource.json'
            className='rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-gray-900 dark:border-amber-800 dark:bg-gray-900 dark:text-gray-100'
          />
        </div>
        <div className='mt-4 space-y-2'>
          {(legadoSubscriptions || []).length === 0 ? (
            <div className='text-xs text-amber-800 dark:text-amber-200'>
              暂无 Legado 订阅。
            </div>
          ) : (
            (legadoSubscriptions || []).map((sub) => (
              <div
                key={sub.id}
                className='rounded-lg border border-amber-200 bg-white p-3 text-sm dark:border-amber-800 dark:bg-gray-900'
              >
                <div className='flex flex-wrap items-start justify-between gap-3'>
                  <div className='min-w-0 flex-1'>
                    <div className='font-medium text-gray-900 dark:text-gray-100'>
                      {sub.name}
                    </div>
                    <div className='mt-1 break-all text-xs text-gray-500 dark:text-gray-400'>
                      {sub.url}
                    </div>
                    <div className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                      源数量：{sub.sourceCount || 0} · 上次同步：
                      {sub.lastSuccessAt
                        ? new Date(sub.lastSuccessAt).toLocaleString()
                        : '-'}
                    </div>
                    {sub.lastError ? (
                      <div className='mt-1 text-xs text-red-500'>
                        {sub.lastError}
                      </div>
                    ) : null}
                  </div>
                  <div className='flex items-center gap-2'>
                    <AdminSwitch
                      checked={sub.enabled !== false}
                      label={`启用订阅 ${sub.name}`}
                      onChange={(value) =>
                        setSubscriptionChanges((prev) => ({
                          ...prev,
                          [sub.id]: value,
                        }))
                      }
                    />
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => {
                        void Promise.resolve(
                          refreshLegadoSubscription(sub.id)
                        ).catch(() => {});
                      }}
                      disabled={isLoading(
                        `refreshLegadoSubscription-${sub.id}`
                      )}
                      className={adminBtnTone.compact}
                    >
                      {isLoading(`refreshLegadoSubscription-${sub.id}`)
                        ? '同步中...'
                        : '同步'}
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => {
                        void Promise.resolve(
                          deleteLegadoSubscription(sub.id)
                        ).catch(() => {});
                      }}
                      disabled={isLoading(`deleteLegadoSubscription-${sub.id}`)}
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
      </div>

      <div
        data-admin-tab='opds'
        hidden={panel !== 'opds'}
        className='apex-admin-config-group space-y-4'
      >
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <h3 className='text-sm font-medium text-gray-900 dark:text-white'>
            OPDS 书源列表
          </h3>
          <ApexButton
            type='button'
            tone='primary'
            size='sm'
            pull={false}
            icon={<Plus size={15} aria-hidden='true' />}
            iconPosition='start'
            onClick={addSource}
          >
            添加 OPDS
          </ApexButton>
        </div>
        {sources.length === 0 ? (
          <div className='rounded-lg border border-dashed border-gray-300 p-4 text-sm text-gray-500 dark:border-gray-600 dark:text-gray-400'>
            暂无 OPDS 书源。
          </div>
        ) : null}
        <div className='space-y-3'>
          {sources.map((source, index) => {
            const isEditing = editingIndex === index;
            return (
              <div
                key={`opds-source-${index}`}
                className='rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-900'
              >
                <div className='flex flex-wrap items-start justify-between gap-3'>
                  <div className='min-w-0 flex-1'>
                    <div className='font-medium text-gray-900 dark:text-gray-100'>
                      {source.name || `书源 ${index + 1}`}
                    </div>
                    <div className='mt-1 break-all text-xs text-gray-500 dark:text-gray-400'>
                      {source.url || '-'}
                    </div>
                  </div>
                  <div className='flex items-center gap-2'>
                    <AdminSwitch
                      label={`启用 ${source.name || `书源 ${index + 1}`}`}
                      checked={source.enabled !== false}
                      onChange={(value) =>
                        updateSource(index, { enabled: value })
                      }
                    />
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      icon={
                        isLoading(`testOPDSConfig-${index}`) ? (
                          <Loader2
                            className='h-3.5 w-3.5 animate-spin'
                            aria-hidden='true'
                          />
                        ) : undefined
                      }
                      iconPosition='start'
                      onClick={() => {
                        void Promise.resolve(handleTest(index)).catch(() => {});
                      }}
                      disabled={isLoading(`testOPDSConfig-${index}`)}
                      className={adminBtnTone.compact}
                    >
                      {isLoading(`testOPDSConfig-${index}`)
                        ? '测试中...'
                        : '测试'}
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => setEditingIndex(isEditing ? null : index)}
                      className={adminBtnTone.compact}
                    >
                      {isEditing ? '收起' : '编辑'}
                    </ApexButton>
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => removeSource(index)}
                      className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
                    >
                      删除
                    </ApexButton>
                  </div>
                </div>
                {isEditing ? (
                  <div className='mt-4 grid grid-cols-1 gap-4 border-t border-gray-200 pt-4 dark:border-gray-700 md:grid-cols-2'>
                    <input
                      type='text'
                      value={source.id}
                      onChange={(e) =>
                        updateSource(index, { id: e.target.value })
                      }
                      placeholder='书源 ID'
                      className='rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                    />
                    <input
                      type='text'
                      value={source.name}
                      onChange={(e) =>
                        updateSource(index, { name: e.target.value })
                      }
                      placeholder='书源名称'
                      className='rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                    />
                    <input
                      type='text'
                      value={source.url}
                      onChange={(e) =>
                        updateSource(index, { url: e.target.value })
                      }
                      placeholder='https://example.com/opds'
                      className='rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 md:col-span-2'
                    />
                    <select
                      value={source.authMode || 'none'}
                      onChange={(e) =>
                        updateSource(index, {
                          authMode: e.target.value as BookSource['authMode'],
                        })
                      }
                      className='rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                    >
                      <option value='none'>无认证</option>
                      <option value='basic'>Basic Auth</option>
                      <option value='header'>自定义 Header</option>
                    </select>
                    <input
                      type='text'
                      value={source.language || ''}
                      onChange={(e) =>
                        updateSource(index, { language: e.target.value })
                      }
                      placeholder='语言 zh / en'
                      className='rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                    />
                    <input
                      type='text'
                      value={source.searchTemplate || ''}
                      onChange={(e) =>
                        updateSource(index, { searchTemplate: e.target.value })
                      }
                      placeholder='搜索模板 https://...{searchTerms}'
                      className='rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100 md:col-span-2'
                    />
                    {source.authMode === 'basic' ? (
                      <>
                        <input
                          type='text'
                          value={source.username || ''}
                          onChange={(e) =>
                            updateSource(index, { username: e.target.value })
                          }
                          placeholder='用户名'
                          className='rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                        />
                        <AdminSecretInput
                          autoComplete='new-password'
                          value={source.password || ''}
                          onChange={(e) =>
                            updateSource(index, { password: e.target.value })
                          }
                          placeholder='密码'
                          className='rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                        />
                      </>
                    ) : null}
                    {source.authMode === 'header' ? (
                      <>
                        <input
                          type='text'
                          value={source.headerName || ''}
                          onChange={(e) =>
                            updateSource(index, { headerName: e.target.value })
                          }
                          placeholder='Header 名称'
                          className='rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                        />
                        <AdminSecretInput
                          autoComplete='off'
                          value={source.headerValue || ''}
                          onChange={(e) =>
                            updateSource(index, { headerValue: e.target.value })
                          }
                          placeholder='Header 值'
                          className='rounded-lg border border-gray-300 bg-white px-3 py-2 text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'
                        />
                      </>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className='apex-admin-action-bar'>
        <p className='mr-auto text-xs text-apex-muted'>
          同时保存电子书馆设置、OPDS 书源及订阅启停状态。
        </p>
        <ApexButton
          type='button'
          tone='primary'
          size='md'
          pull={false}
          icon={
            isLoading('saveOPDSConfig') ? (
              <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
            ) : undefined
          }
          iconPosition='start'
          onClick={() => handleSave().catch(() => {})}
          disabled={isLoading('saveOPDSConfig')}
        >
          {isLoading('saveOPDSConfig') ? '保存中...' : '保存修改'}
        </ApexButton>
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

export const XiaoyaConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [enabled, setEnabled] = useState(false);
  const [serverURL, setServerURL] = useState('');
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [disableVideoPreview, setDisableVideoPreview] = useState(false);

  useEffect(() => {
    if (config?.XiaoyaConfig) {
      setEnabled(config.XiaoyaConfig.Enabled || false);
      setServerURL(config.XiaoyaConfig.ServerURL || '');
      setToken(config.XiaoyaConfig.Token || '');
      setUsername(config.XiaoyaConfig.Username || '');
      setPassword(config.XiaoyaConfig.Password || '');
      setDisableVideoPreview(config.XiaoyaConfig.DisableVideoPreview || false);
    }
  }, [config]);

  const handleSave = async () => {
    await withLoading('saveXiaoya', async () => {
      try {
        const response = await fetch('/api/admin/xiaoya', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save',
            Enabled: enabled,
            ServerURL: serverURL,
            Token: token,
            Username: username,
            Password: password,
            DisableVideoPreview: disableVideoPreview,
          }),
        });

        if (!response.ok) {
          const data = await readJsonResponse<any>(response, '管理设置');
          throw new Error(data.error || '保存失败');
        }

        await refreshConfig();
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

  const handleTest = async () => {
    await withLoading('testXiaoya', async () => {
      try {
        const response = await fetch('/api/admin/xiaoya', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'test',
            ServerURL: serverURL,
            Token: token,
            Username: username,
            Password: password,
          }),
        });

        const data = await readJsonResponse<any>(response, '管理设置');
        if (data.success) {
          showSuccess('连接成功', showAlert);
        } else {
          showError(data.message || '连接失败', showAlert);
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

  return (
    <div className='apex-admin-fields space-y-6'>
      <details className='apex-admin-config-group'>
        <summary>关于小雅</summary>
        <div className='space-y-1 text-sm text-apex-muted'>
          <p>• 小雅是基于 Alist 的网盘资源聚合服务</p>
          <p>
            • 支持文件夹名自动识别 TMDb ID（格式：标题 (年份) {'{tmdb-id}'}）
          </p>
          <p>• 支持 NFO 文件元数据（poster.jpg、background.jpg）</p>
          <p>• 按需加载，无需全量扫描</p>
        </div>
      </details>

      <section
        aria-label='小雅服务配置'
        className='apex-admin-config-group space-y-4'
      >
        <div className='flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700'>
          <div>
            <h3 className='text-sm font-medium text-gray-900 dark:text-white'>
              启用小雅功能
            </h3>
            <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
              关闭后将不显示小雅入口
            </p>
          </div>
          <AdminSwitch
            label='启用小雅功能'
            checked={enabled}
            onChange={setEnabled}
          />
        </div>

        <h3 className='apex-admin-group-title'>服务连接</h3>
        <div className='apex-admin-field-row'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            Alist 服务器地址
          </label>
          <input
            type='text'
            value={serverURL}
            onChange={(e) => setServerURL(e.target.value)}
            placeholder='http://localhost:5244'
            className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
          />
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            小雅 Alist 服务器的完整地址
          </p>
        </div>

        <h3 className='apex-admin-group-title'>身份认证</h3>
        <p className='text-xs text-apex-muted'>
          优先使用 Token。留空时才使用用户名与密码登录，可保留下方的账号配置。
        </p>
        <div className='apex-admin-field-row'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            Token（推荐）
          </label>
          <AdminSecretInput
            autoComplete='off'
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder='可选，使用 Token 认证'
            className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
          />
        </div>

        <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
          <div className='apex-admin-field-row'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
              用户名
            </label>
            <input
              type='text'
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder='可选，用户名密码认证'
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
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
              placeholder='可选'
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
            />
          </div>
        </div>

        <h3 className='apex-admin-group-title'>视频播放</h3>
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
          />
        </div>

        <div className='apex-admin-action-bar'>
          <ApexButton
            type='button'
            tone='surface'
            size='md'
            pull={false}
            icon={
              isLoading('testXiaoya') ? (
                <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
              ) : undefined
            }
            iconPosition='start'
            onClick={() => {
              void Promise.resolve(handleTest()).catch(() => {});
            }}
            disabled={!serverURL || isLoading('testXiaoya')}
          >
            {isLoading('testXiaoya') ? '测试中...' : '测试连接'}
          </ApexButton>
          <ApexButton
            type='button'
            tone='primary'
            size='md'
            pull={false}
            icon={
              isLoading('saveXiaoya') ? (
                <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
              ) : undefined
            }
            iconPosition='start'
            onClick={() => handleSave().catch(() => {})}
            disabled={isLoading('saveXiaoya')}
          >
            {isLoading('saveXiaoya') ? '保存中...' : '保存修改'}
          </ApexButton>
        </div>
      </section>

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

// Telegram Bot 配置组件
export const TelegramConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [enabled, setEnabled] = useState(false);
  const [botToken, setBotToken] = useState('');
  const [botUsername, setBotUsername] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [apiProxy, setApiProxy] = useState('');
  const [apiBaseUrl, setApiBaseUrl] = useState('');
  const [loginEnabled, setLoginEnabled] = useState(true);
  const [bindingEnabled, setBindingEnabled] = useState(true);
  const [registrationEnabled, setRegistrationEnabled] = useState(false);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [defaultNotifications, setDefaultNotifications] = useState(true);
  const [testChatId, setTestChatId] = useState('');

  useEffect(() => {
    const telegram = config?.TelegramConfig;
    if (telegram) {
      setEnabled(Boolean(telegram.enabled));
      setBotToken(telegram.botToken || '');
      setBotUsername(telegram.botUsername || '');
      setWebhookSecret(telegram.webhookSecret || '');
      setApiProxy(telegram.apiProxy || '');
      setApiBaseUrl(telegram.apiBaseUrl || '');
      setLoginEnabled(telegram.loginEnabled !== false);
      setBindingEnabled(telegram.bindingEnabled !== false);
      setRegistrationEnabled(telegram.registrationEnabled === true);
      setNotificationsEnabled(telegram.notificationsEnabled !== false);
      setDefaultNotifications(telegram.defaultNotifications !== false);
    }
  }, [config]);

  const buildConfig = (): AdminConfig['TelegramConfig'] => ({
    enabled,
    botToken,
    botUsername: botUsername.replace(/^@/, ''),
    webhookSecret,
    apiProxy,
    apiBaseUrl,
    loginEnabled,
    bindingEnabled,
    registrationEnabled,
    notificationsEnabled,
    defaultNotifications,
  });

  const handleSave = async () => {
    await withLoading('saveTelegram', async () => {
      try {
        const response = await fetch('/api/admin/telegram', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'save', config: buildConfig() }),
        });
        const data = await readJsonResponse<any>(response, '管理设置');
        if (!response.ok) throw new Error(data.error || '保存失败');
        await refreshConfig();
        showSuccess('Telegram 配置保存成功', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '保存失败',
          showAlert
        );
        throw error;
      }
    });
  };

  const handleSetWebhook = async () => {
    await withLoading('setTelegramWebhook', async () => {
      try {
        if (!enabled) {
          throw new Error('请先开启 Telegram Bot');
        }
        if (!botToken.trim() || !botUsername.trim() || !webhookSecret.trim()) {
          throw new Error('请先填写 Bot Token、Bot 用户名 和 Webhook Secret');
        }

        const webhookUrlValue =
          webhookSecret === '******'
            ? ''
            : `${window.location.origin}/api/telegram/webhook/${webhookSecret}`;
        const response = await fetch('/api/admin/telegram', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'set_webhook',
            config: buildConfig(),
            webhookUrl: webhookUrlValue,
            origin: window.location.origin,
          }),
        });
        const data = await readJsonResponse<any>(response, '管理设置');
        if (!response.ok) {
          const telegramDetail = data.telegram
            ? `（HTTP ${data.telegram.status || '-'}，响应：${data.telegram.body || data.telegram.statusText || '-'}）`
            : '';
          throw new Error(
            `${data.error || 'Webhook 设置失败'}${telegramDetail}`
          );
        }
        showSuccess('Webhook 设置成功', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : 'Webhook 设置失败',
          showAlert
        );
        throw error;
      }
    });
  };

  const handleTest = async () => {
    if (!testChatId.trim()) {
      showError('请输入测试 Chat ID', showAlert);
      return;
    }

    await withLoading('testTelegram', async () => {
      try {
        const response = await fetch('/api/admin/telegram', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'test',
            config: buildConfig(),
            testChatId: testChatId.trim(),
          }),
        });
        const data = await readJsonResponse<any>(response, '管理设置');
        if (!response.ok) throw new Error(data.error || '发送失败');
        showSuccess('测试消息发送成功', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '发送失败',
          showAlert
        );
        throw error;
      }
    });
  };

  const webhookUrl = webhookSecret
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/api/telegram/webhook/<secret>`
    : '';

  return (
    <div className='apex-admin-fields space-y-6'>
      <details className='apex-admin-config-group'>
        <summary>关于 Telegram Bot</summary>
        <div className='space-y-1 text-sm text-apex-muted'>
          <p>• 支持用户绑定 Telegram、快捷确认登录和站内通知推送</p>
          <p>
            • 开启 Telegram 注册后，用户可在 Bot 中发送 /register 用户名 密码
            注册账号
          </p>
          <p>
            • 填写认证信息后，可在下方一键设置 Webhook，或在 Telegram 手动配置
          </p>
          <p>• 请妥善保管 Bot Token 与 Webhook Secret，不要分享含密钥的地址</p>
        </div>
      </details>

      <section
        aria-label='Telegram Bot 配置'
        className='apex-admin-config-group space-y-4'
      >
        <div className='flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700'>
          <div>
            <h3 className='text-sm font-medium text-gray-900 dark:text-white'>
              启用 Telegram Bot
            </h3>
            <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
              开启后显示绑定与 Telegram 登录入口
            </p>
          </div>
          <AdminSwitch
            label='启用 Telegram Bot'
            checked={enabled}
            onChange={setEnabled}
          />
        </div>

        <h3 className='apex-admin-group-title'>机器人连接</h3>
        <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
          <div className='apex-admin-field-row'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
              Bot Token *
            </label>
            <AdminSecretInput
              autoComplete='off'
              value={botToken}
              onChange={(e) => setBotToken(e.target.value)}
              placeholder='123456:ABC...'
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
            />
          </div>
          <div className='apex-admin-field-row'>
            <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
              Bot 用户名 *
            </label>
            <input
              type='text'
              value={botUsername}
              onChange={(e) => setBotUsername(e.target.value)}
              placeholder='your_bot'
              className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
            />
          </div>
        </div>

        <div className='apex-admin-field-row'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
            Webhook Secret
          </label>
          <AdminSecretInput
            autoComplete='off'
            value={webhookSecret}
            onChange={(e) => setWebhookSecret(e.target.value)}
            placeholder='建议填写随机长字符串'
            className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
          />
          {webhookUrl && (
            <p className='mt-2 break-all text-xs text-gray-500 dark:text-gray-400'>
              Webhook URL：{webhookUrl}
            </p>
          )}
          <div className='mt-3 flex flex-col gap-2 sm:flex-row'>
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              icon={
                isLoading('setTelegramWebhook') ? (
                  <Loader2
                    className='h-4 w-4 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={() => {
                void Promise.resolve(handleSetWebhook()).catch(() => {});
              }}
              disabled={isLoading('setTelegramWebhook')}
              className='w-full sm:w-auto'
            >
              {isLoading('setTelegramWebhook')
                ? '设置中...'
                : '一键设置 Webhook'}
            </ApexButton>
          </div>
        </div>

        <details>
          <summary>网络代理</summary>
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border border-gray-200 p-4 dark:border-gray-700'>
            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                系统代理
              </label>
              <input
                type='text'
                value={apiProxy}
                onChange={(e) => setApiProxy(e.target.value)}
                placeholder='http://127.0.0.1:7890'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                Node 部署可用；Cloudflare/Edge 环境会忽略。
              </p>
            </div>
            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                反代 Base URL
              </label>
              <input
                type='text'
                value={apiBaseUrl}
                onChange={(e) => setApiBaseUrl(e.target.value)}
                placeholder='https://telegram-api.example.com'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
              />
              <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
                用于替换 https://api.telegram.org。
              </p>
            </div>
          </div>
        </details>
        <h3 className='apex-admin-group-title'>账号与通知</h3>
        <div className='grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700'>
          {(
            [
              ['允许绑定', bindingEnabled, setBindingEnabled],
              [
                '允许 Telegram 注册',
                registrationEnabled,
                setRegistrationEnabled,
              ],
              ['允许 Telegram 登录', loginEnabled, setLoginEnabled],
              [
                '启用 Telegram 通知',
                notificationsEnabled,
                setNotificationsEnabled,
              ],
              [
                '新绑定默认开启通知',
                defaultNotifications,
                setDefaultNotifications,
              ],
            ] as const
          ).map(([label, value, setter]) => (
            <div
              key={label}
              className='flex items-center justify-between gap-3 text-sm'
            >
              <span>{label}</span>
              <AdminSwitch label={label} checked={value} onChange={setter} />
            </div>
          ))}
        </div>

        <h3 className='apex-admin-group-title'>测试发送</h3>
        <p className='text-xs text-apex-muted'>
          将使用当前表单向指定会话发送一条真实测试消息，测试不会保存设置。
        </p>
        <div className='rounded-lg border border-gray-200 p-4 dark:border-gray-700'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
            测试 Chat ID
          </label>
          <div className='flex flex-col gap-2 sm:flex-row'>
            <input
              aria-label='测试 Chat ID'
              data-admin-transient='true'
              type='text'
              value={testChatId}
              onChange={(e) => setTestChatId(e.target.value)}
              placeholder='用户或群组 chat_id'
              className='min-w-0 flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
            />
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              icon={
                isLoading('testTelegram') ? (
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
              disabled={isLoading('testTelegram')}
              className='w-full shrink-0 sm:w-auto'
            >
              {isLoading('testTelegram') ? '发送中...' : '发送测试'}
            </ApexButton>
          </div>
        </div>

        <div className='apex-admin-action-bar'>
          <ApexButton
            type='button'
            tone='primary'
            size='md'
            pull={false}
            icon={
              isLoading('saveTelegram') ? (
                <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
              ) : undefined
            }
            iconPosition='start'
            onClick={() => handleSave().catch(() => {})}
            disabled={isLoading('saveTelegram')}
          >
            {isLoading('saveTelegram') ? '保存中...' : '保存修改'}
          </ApexButton>
        </div>
      </section>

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

// 邮件配置组件
export const EmailConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [enabled, setEnabled] = useState(false);
  const [provider, setProvider] = useState<'smtp' | 'resend'>('smtp');

  // SMTP配置
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [smtpFrom, setSmtpFrom] = useState('');

  // Resend配置
  const [resendApiKey, setResendApiKey] = useState('');
  const [resendFrom, setResendFrom] = useState('');

  // 测试邮件
  const [testEmail, setTestEmail] = useState('');

  useEffect(() => {
    if (config?.EmailConfig) {
      setEnabled(config.EmailConfig.enabled || false);
      setProvider(config.EmailConfig.provider || 'smtp');

      if (config.EmailConfig.smtp) {
        setSmtpHost(config.EmailConfig.smtp.host || '');
        setSmtpPort(config.EmailConfig.smtp.port || 587);
        setSmtpSecure(config.EmailConfig.smtp.secure || false);
        setSmtpUser(config.EmailConfig.smtp.user || '');
        setSmtpPassword(config.EmailConfig.smtp.password || '');
        setSmtpFrom(config.EmailConfig.smtp.from || '');
      }

      if (config.EmailConfig.resend) {
        setResendApiKey(config.EmailConfig.resend.apiKey || '');
        setResendFrom(config.EmailConfig.resend.from || '');
      }
    }
  }, [config]);

  const buildEmailConfig = (
    active: boolean
  ): NonNullable<AdminConfig['EmailConfig']> => {
    if (
      active &&
      provider === 'smtp' &&
      (!Number.isInteger(smtpPort) || smtpPort < 1 || smtpPort > 65535)
    )
      throw new Error('SMTP 端口必须是 1 到 65535 之间的整数');
    return {
      enabled: active,
      provider,
      smtp:
        provider === 'smtp'
          ? {
              host: smtpHost.trim(),
              port: smtpPort,
              secure: smtpSecure,
              user: smtpUser,
              password: smtpPassword,
              from: smtpFrom.trim(),
            }
          : config?.EmailConfig?.smtp,
      resend:
        provider === 'resend'
          ? {
              apiKey: resendApiKey,
              from: resendFrom.trim(),
            }
          : config?.EmailConfig?.resend,
    };
  };

  const handleSave = async () => {
    await withLoading('saveEmail', async () => {
      try {
        const emailConfig = buildEmailConfig(enabled);

        const response = await fetch('/api/admin/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'save',
            config: emailConfig,
          }),
        });

        if (!response.ok) {
          const data = await readJsonResponse<any>(response, '管理设置');
          throw new Error(data.error || '保存失败');
        }

        await refreshConfig();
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

  const handleTest = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testEmail.trim())) {
      showError('请输入有效的测试邮箱地址', showAlert);
      return;
    }

    await withLoading('testEmail', async () => {
      try {
        const emailConfig = buildEmailConfig(true);

        const response = await fetch('/api/admin/email', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'test',
            config: emailConfig,
            testEmail: testEmail.trim(),
          }),
        });

        const data = await readJsonResponse<any>(response, '管理设置');
        if (data.success) {
          showSuccess('测试邮件发送成功，请检查收件箱', showAlert);
        } else {
          showError(data.error || '发送失败', showAlert);
        }
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '发送失败',
          showAlert
        );
        throw error;
      }
    });
  };

  return (
    <div className='apex-admin-fields space-y-6'>
      <details className='apex-admin-config-group'>
        <summary>关于邮件通知</summary>
        <div className='space-y-1 text-sm text-apex-muted'>
          <p>• 当用户收藏的影片有更新时，自动发送邮件通知</p>
          <p>• 支持 SMTP 和 Resend 两种发送方式</p>
          <p>• 用户可在个人设置中配置邮箱和通知偏好</p>
        </div>
      </details>

      <section
        aria-label='邮件服务配置'
        className='apex-admin-config-group space-y-4'
      >
        {/* 启用开关 */}
        <div className='flex items-center justify-between py-3 border-b border-gray-200 dark:border-gray-700'>
          <div>
            <h3 className='text-sm font-medium text-gray-900 dark:text-white'>
              启用邮件通知
            </h3>
            <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
              开启后用户可以接收收藏更新的邮件通知
            </p>
          </div>
          <AdminSwitch
            label='启用邮件通知'
            checked={enabled}
            onChange={setEnabled}
          />
        </div>

        {/* 发送方式选择 */}
        <div className='apex-admin-field-row'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            发送方式
          </label>
          <GlassTabs<'smtp' | 'resend'>
            aria-label='发送方式'
            size='md'
            value={provider}
            onValueChange={setProvider}
            options={[
              { value: 'smtp', label: 'SMTP' },
              { value: 'resend', label: 'Resend' },
            ]}
          />
        </div>

        {/* SMTP配置 */}
        {provider === 'smtp' && (
          <div className='space-y-4 p-4 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700'>
            <h4 className='text-sm font-medium text-gray-900 dark:text-white'>
              SMTP 配置
            </h4>

            <div className='grid grid-cols-1 sm:grid-cols-2 gap-4'>
              <div className='apex-admin-field-row'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                  SMTP 主机 *
                </label>
                <input
                  type='text'
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  placeholder='smtp.gmail.com'
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
                />
              </div>

              <div className='apex-admin-field-row'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                  SMTP 端口 *
                </label>
                <input
                  type='number'
                  min='1'
                  max='65535'
                  value={smtpPort || ''}
                  onChange={(e) => setSmtpPort(Number(e.target.value))}
                  placeholder='587'
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
                />
              </div>
            </div>

            <div className='flex items-center justify-between gap-3 text-sm'>
              <span>使用 SSL/TLS（端口 465 时启用）</span>
              <AdminSwitch
                label='使用 SSL/TLS'
                checked={smtpSecure}
                onChange={setSmtpSecure}
              />
            </div>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                SMTP 用户名 *
              </label>
              <input
                type='text'
                value={smtpUser}
                onChange={(e) => setSmtpUser(e.target.value)}
                placeholder='your-email@gmail.com'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
              />
            </div>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                SMTP 密码 *
              </label>
              <AdminSecretInput
                autoComplete='new-password'
                value={smtpPassword}
                onChange={(e) => setSmtpPassword(e.target.value)}
                placeholder='应用专用密码'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
              />
            </div>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                发件人邮箱 *
              </label>
              <input
                type='email'
                value={smtpFrom}
                onChange={(e) => setSmtpFrom(e.target.value)}
                placeholder='noreply@yourdomain.com'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
              />
            </div>
          </div>
        )}

        {/* Resend配置 */}
        {provider === 'resend' && (
          <div className='space-y-4 p-4 bg-gray-50 dark:bg-gray-900 rounded-lg border border-gray-200 dark:border-gray-700'>
            <h4 className='text-sm font-medium text-gray-900 dark:text-white'>
              Resend 配置
            </h4>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                Resend API Key *
              </label>
              <AdminSecretInput
                autoComplete='off'
                value={resendApiKey}
                onChange={(e) => setResendApiKey(e.target.value)}
                placeholder='re_xxxxx'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
              />
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                在{' '}
                <a
                  href='https://resend.com/api-keys'
                  target='_blank'
                  rel='noopener noreferrer'
                  className='text-blue-600 hover:underline'
                >
                  Resend 控制台
                </a>{' '}
                获取
              </p>
            </div>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1'>
                发件人邮箱 *
              </label>
              <input
                type='email'
                value={resendFrom}
                onChange={(e) => setResendFrom(e.target.value)}
                placeholder='noreply@yourdomain.com'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white'
              />
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                需要先在 Resend 中验证域名
              </p>
            </div>
          </div>
        )}

        {/* 测试邮件 */}
        <div className='apex-admin-config-group space-y-3'>
          <h4 className='apex-admin-group-title'>发送测试邮件</h4>
          <p className='text-xs text-apex-muted'>
            使用当前表单向指定邮箱发送一封真实测试邮件，不会保存设置。
          </p>
          <div className='flex flex-col sm:flex-row gap-2'>
            <input
              aria-label='测试收件邮箱'
              data-admin-transient='true'
              type='email'
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              placeholder='输入测试邮箱地址'
              className='flex-1 px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-white text-sm'
            />
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              icon={
                isLoading('testEmail') ? (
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
              disabled={isLoading('testEmail') || !testEmail}
              className='whitespace-nowrap'
            >
              {isLoading('testEmail') ? '发送中...' : '发送测试'}
            </ApexButton>
          </div>
        </div>

        {/* 保存按钮 */}
        <div className='apex-admin-action-bar'>
          <ApexButton
            type='button'
            tone='primary'
            size='md'
            pull={false}
            icon={
              isLoading('saveEmail') ? (
                <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
              ) : undefined
            }
            iconPosition='start'
            onClick={() => handleSave().catch(() => {})}
            disabled={isLoading('saveEmail')}
          >
            {isLoading('saveEmail') ? '保存中...' : '保存修改'}
          </ApexButton>
        </div>
      </section>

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

// 求片列表组件
export const MovieRequestsComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [requests, setRequests] = useState<any[]>([]);
  const [filter, setFilter] = useState<'pending' | 'fulfilled'>('pending');
  const [pendingCount, setPendingCount] = useState(0);
  const [fulfilledCount, setFulfilledCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const [panel, setPanel] = useState('requests');
  const [query, setQuery] = useState('');
  const [loadError, setLoadError] = useState(false);
  const listRequest = useRef(0);
  const matches = requests.filter((item) =>
    [item.title, item.year, ...(item.requestedBy || [])].some((part) =>
      String(part ?? '')
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    )
  );

  // 求片功能设置
  const [enableMovieRequest, setEnableMovieRequest] = useState(
    config?.SiteConfig?.EnableMovieRequest ?? true
  );
  const [movieRequestCooldown, setMovieRequestCooldown] = useState(
    config?.SiteConfig?.MovieRequestCooldown ?? 3600
  );
  const [cooldownUnit, setCooldownUnit] = useState(() =>
    movieRequestCooldown % 3600 === 0
      ? 3600
      : movieRequestCooldown % 60 === 0
        ? 60
        : 1
  );
  const [savingSettings, setSavingSettings] = useState(false);

  useEffect(() => {
    loadRequests();
    loadCounts();
  }, [filter]);

  const loadCounts = async () => {
    try {
      const response = await fetch('/api/movie-requests');
      const data = await readJsonResponse<any>(response, '管理设置');
      const allRequests = data.requests || [];
      setPendingCount(
        allRequests.filter((r: any) => r.status === 'pending').length
      );
      setFulfilledCount(
        allRequests.filter((r: any) => r.status === 'fulfilled').length
      );
    } catch (error) {
      reportAppError(error, '加载求片数量失败');
    }
  };

  const loadRequests = async () => {
    const revision = ++listRequest.current;
    setLoading(true);
    setLoadError(false);
    try {
      const response = await fetch(
        `/api/movie-requests?status=${filter}&detail=true`
      );
      const data = await readJsonResponse<any>(response, '管理设置');
      if (revision !== listRequest.current) return;
      if (!response.ok) throw new Error('求片列表请求失败');
      setRequests(data.requests || []);
    } catch (error) {
      if (revision !== listRequest.current) return;
      setLoadError(true);
      reportAppError(error, '加载求片列表失败');
    } finally {
      if (revision === listRequest.current) setLoading(false);
    }
  };

  const handleFulfill = async (id: string) => {
    await withLoading(`fulfill_${id}`, async () => {
      try {
        const response = await fetch(`/api/movie-requests/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'fulfilled' }),
        });
        if (!response.ok) throw new Error('操作失败');
        showSuccess('已标记为已上架', showAlert);
        await loadRequests();
      } catch (err) {
        showError(err instanceof Error ? err.message : '操作失败', showAlert);
      }
    });
  };

  const handleDelete = async (id: string) => {
    confirmAdminDelete(showAlert, hideAlert, {
      target:
        requests.find((request) => request.id === id)?.title || '求片记录',
      description: '删除后不会自动恢复。',
      onConfirm: async () => {
        await withLoading(`delete_${id}`, async () => {
          try {
            const response = await fetch(`/api/movie-requests/${id}`, {
              method: 'DELETE',
            });
            if (!response.ok) throw new Error('删除失败');
            showSuccess('删除成功', showAlert);
            await loadRequests();
          } catch (err) {
            showError(
              err instanceof Error ? err.message : '删除失败',
              showAlert
            );
          }
        });
      },
    });
  };

  const handleSaveSettings = async () => {
    const activeEl =
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    if (activeEl) {
      rememberAdminAction(activeEl);
    }
    setSavingSettings(true);
    try {
      if (
        !Number.isSafeInteger(movieRequestCooldown) ||
        movieRequestCooldown < 0
      ) {
        throw new Error('求片冷却时间必须是非负整数秒');
      }
      if (!config) throw new Error('配置未加载');

      const updatedConfig = {
        ...config,
        SiteConfig: {
          ...config.SiteConfig,
          EnableMovieRequest: enableMovieRequest,
          MovieRequestCooldown: movieRequestCooldown,
        },
      };

      const response = await fetch('/api/admin/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'If-Match': getAdminConfigVersion(config),
        },
        body: JSON.stringify(updatedConfig),
      });

      if (!response.ok) throw adminConfigSaveError(response.status, '保存失败');

      await refreshConfig();
      showSuccess('求片设置已保存', showAlert);
    } catch (err) {
      showError(err instanceof Error ? err.message : '保存失败', showAlert);
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className='apex-admin-fields space-y-4'>
      <SettingsPanels
        label='求片管理'
        value={panel}
        onChange={setPanel}
        options={{ requests: '求片列表', preferences: '求片设置' }}
      />
      <div
        className='apex-admin-config-group'
        data-admin-tab='preferences'
        hidden={panel !== 'preferences'}
      >
        <h3 className='apex-admin-group-title mb-4'>求片功能设置</h3>
        <div className='space-y-4'>
          <div className='flex flex-wrap items-center justify-between gap-3'>
            <div>
              <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                启用求片功能
              </label>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                关闭后用户仍可查看已提交的求片记录，但不能发起新的求片请求。
              </p>
            </div>
            <AdminSwitch
              label='启用求片功能'
              checked={enableMovieRequest}
              onChange={setEnableMovieRequest}
            />
          </div>

          <div className='apex-admin-field-row'>
            <label htmlFor='request-delay' className='block font-medium'>
              求片冷却时间
            </label>
            <div className='flex gap-2'>
              <input
                id='request-delay'
                type='number'
                min='0'
                step='1'
                value={movieRequestCooldown / cooldownUnit}
                onChange={(event) =>
                  setMovieRequestCooldown(
                    Number(event.target.value) * cooldownUnit
                  )
                }
                className='w-full border px-3 py-2'
              />
              <select
                aria-label='冷却时间单位'
                value={cooldownUnit}
                onChange={(event) =>
                  setCooldownUnit(Number(event.target.value))
                }
                className='shrink-0 border px-4 py-2'
              >
                <option value={1}>秒</option>
                <option value={60}>分钟</option>
                <option value={3600}>小时</option>
              </select>
            </div>
            <p className='text-xs text-apex-muted'>
              两次求片的最短间隔。默认 1 小时，0 表示不限制。当前为{' '}
              {movieRequestCooldown} 秒。
            </p>
          </div>

          <div className='apex-admin-action-bar'>
            <ApexButton
              type='button'
              tone='primary'
              size='md'
              pull={false}
              icon={
                savingSettings ? (
                  <Loader2
                    className='h-4 w-4 animate-spin'
                    aria-hidden='true'
                  />
                ) : undefined
              }
              iconPosition='start'
              onClick={handleSaveSettings}
              disabled={savingSettings}
            >
              {savingSettings ? '保存中...' : '保存修改'}
            </ApexButton>
          </div>
        </div>
      </div>

      {/* 求片列表 */}
      <div
        className='apex-admin-config-group'
        data-admin-tab='requests'
        hidden={panel !== 'requests'}
      >
        <h3 className='apex-admin-group-title mb-4'>求片列表</h3>
        <div className='mb-4 flex flex-wrap items-center gap-3'>
          <input
            type='search'
            aria-label='筛选求片记录'
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder='搜索片名、年份或求片用户'
            className='min-w-0 flex-1 border px-3 py-2'
          />
          <GlassTabs<'pending' | 'fulfilled'>
            aria-label='求片状态筛选'
            size='md'
            value={filter}
            onValueChange={setFilter}
            options={[
              { value: 'pending', label: `待处理 (${pendingCount})` },
              { value: 'fulfilled', label: `已上架 (${fulfilledCount})` },
            ]}
          />
        </div>

        {loading ? (
          <div className='flex justify-center py-8'>
            <div className='w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin' />
          </div>
        ) : loadError ? (
          <div className='flex items-center justify-center gap-3' role='alert'>
            求片列表加载失败
            <ApexButton
              type='button'
              tone='surface'
              size='sm'
              pull={false}
              onClick={() => void loadRequests()}
            >
              重试
            </ApexButton>
          </div>
        ) : matches.length === 0 ? (
          <div className='text-center py-8 text-apex-muted'>
            {query.trim() ? '没有符合条件的求片记录' : '暂无求片'}
          </div>
        ) : (
          <div className='space-y-3'>
            {matches.map((req) => (
              <div
                key={req.id}
                className='p-4 bg-gray-50 dark:bg-gray-800 rounded-lg'
              >
                <div className='flex flex-wrap sm:flex-nowrap items-start gap-4'>
                  {req.poster && (
                    <img
                      src={req.poster}
                      alt={req.title}
                      className='w-16 h-24 object-cover rounded shrink-0'
                    />
                  )}
                  <div className='flex-1 min-w-0'>
                    <h3 className='font-medium text-gray-900 dark:text-gray-100 break-words'>
                      {req.title} {req.year && `(${req.year})`}
                    </h3>
                    <p className='text-sm text-gray-600 dark:text-gray-400 mt-1'>
                      求片人数: {req.requestCount} 人
                    </p>
                    <p className='text-xs text-gray-500 dark:text-gray-500 mt-1'>
                      {new Date(req.createdAt).toLocaleString('zh-CN')}
                    </p>
                    {req.requestedBy && (
                      <p className='text-xs text-gray-500 dark:text-gray-500 mt-1 break-words'>
                        求片用户: {req.requestedBy.join(', ')}
                      </p>
                    )}
                  </div>
                  <div className='flex sm:flex-col gap-2 shrink-0'>
                    {filter === 'pending' && (
                      <ApexButton
                        type='button'
                        tone='surface'
                        size='sm'
                        pull={false}
                        onClick={() => {
                          void Promise.resolve(handleFulfill(req.id)).catch(
                            () => {}
                          );
                        }}
                        disabled={isLoading(`fulfill_${req.id}`)}
                        className={`${adminBtnTone.compact} ${adminBtnTone.success}`}
                      >
                        {isLoading(`fulfill_${req.id}`)
                          ? '处理中...'
                          : '标记已上架'}
                      </ApexButton>
                    )}
                    <ApexButton
                      type='button'
                      tone='surface'
                      size='sm'
                      pull={false}
                      onClick={() => {
                        void Promise.resolve(handleDelete(req.id)).catch(
                          () => {}
                        );
                      }}
                      disabled={isLoading(`delete_${req.id}`)}
                      className={`${adminBtnTone.compact} ${adminBtnTone.danger}`}
                    >
                      {isLoading(`delete_${req.id}`) ? '删除中...' : '删除'}
                    </ApexButton>
                  </div>
                </div>
              </div>
            ))}
          </div>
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
    </div>
  );
};

// AI配置组件
export const AIConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();

  const [panel, setPanel] = useState('model');
  // 状态管理
  const [enabled, setEnabled] = useState(false);

  // 自定义配置
  const [customApiKey, setCustomApiKey] = useState('');
  const [customBaseURL, setCustomBaseURL] = useState('');
  const [customModel, setCustomModel] = useState('');

  // 决策模型配置
  const [decisionCustomModel, setDecisionCustomModel] = useState('');

  // 联网搜索配置
  const [enableWebSearch, setEnableWebSearch] = useState(false);
  const [webSearchProvider, setWebSearchProvider] = useState<
    'tavily' | 'serper' | 'serpapi' | 'bing'
  >('tavily');
  const [tavilyApiKey, setTavilyApiKey] = useState('');
  const [serperApiKey, setSerperApiKey] = useState('');
  const [serpApiKey, setSerpApiKey] = useState('');

  // 新版工具式调用配置
  const [enableNewMode, setEnableNewMode] = useState(true);
  const [newProtocol, setNewProtocol] = useState<
    'openai-completions' | 'openai-responses' | 'claude'
  >('openai-completions');
  const [openaiApiKey, setOpenaiApiKey] = useState('');
  const [openaiBaseURL, setOpenaiBaseURL] = useState('');
  const [openaiModel, setOpenaiModel] = useState('');
  const [claudeApiKey, setClaudeApiKey] = useState('');
  const [claudeBaseURL, setClaudeBaseURL] = useState('');
  const [claudeModel, setClaudeModel] = useState('');

  // 新版上下文压缩配置
  const [maxContext, setMaxContext] = useState(131072);
  const [compressThreshold, setCompressThreshold] = useState(90);

  // 功能开关
  const [enableHomepageEntry, setEnableHomepageEntry] = useState(true);
  const [enableVideoCardEntry, setEnableVideoCardEntry] = useState(true);
  const [enablePlayPageEntry, setEnablePlayPageEntry] = useState(true);
  const [enableAIComments, setEnableAIComments] = useState(false);
  const [enableAICommentsToolMode, setEnableAICommentsToolMode] =
    useState(false);

  // 高级设置（Temperature / MaxTokens 未设置时留空，实际调用由代码兜底默认值）
  const [temperature, setTemperature] = useState<number | ''>('');
  const [maxTokens, setMaxTokens] = useState<number | ''>('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [enableStreaming, setEnableStreaming] = useState(true);

  // AI默认消息配置
  const [defaultMessageNoVideo, setDefaultMessageNoVideo] = useState('');
  const [defaultMessageWithVideo, setDefaultMessageWithVideo] = useState('');

  // 从配置加载数据
  useEffect(() => {
    if (config?.AIConfig) {
      setEnabled(config.AIConfig.Enabled || false);
      setCustomApiKey(config.AIConfig.CustomApiKey || '');
      setCustomBaseURL(config.AIConfig.CustomBaseURL || '');
      setCustomModel(config.AIConfig.CustomModel || '');
      setDecisionCustomModel(config.AIConfig.DecisionCustomModel || '');
      setEnableWebSearch(config.AIConfig.EnableWebSearch || false);
      setWebSearchProvider(config.AIConfig.WebSearchProvider || 'tavily');
      setTavilyApiKey(config.AIConfig.TavilyApiKey || '');
      setSerperApiKey(config.AIConfig.SerperApiKey || '');
      setSerpApiKey(config.AIConfig.SerpApiKey || '');
      setEnableNewMode(config.AIConfig.EnableNewMode ?? true);
      setNewProtocol(config.AIConfig.NewProtocol || 'openai-completions');
      setOpenaiApiKey(config.AIConfig.OpenAIApiKey || '');
      setOpenaiBaseURL(config.AIConfig.OpenAIBaseURL || '');
      setOpenaiModel(config.AIConfig.OpenAIModel || '');
      setClaudeApiKey(config.AIConfig.ClaudeApiKey || '');
      setClaudeBaseURL(config.AIConfig.ClaudeBaseURL || '');
      setClaudeModel(config.AIConfig.ClaudeModel || '');
      setMaxContext(config.AIConfig.MaxContext ?? 131072);
      setCompressThreshold(config.AIConfig.CompressThreshold ?? 90);
      setEnableHomepageEntry(config.AIConfig.EnableHomepageEntry !== false);
      setEnableVideoCardEntry(config.AIConfig.EnableVideoCardEntry !== false);
      setEnablePlayPageEntry(config.AIConfig.EnablePlayPageEntry !== false);
      setEnableAIComments(config.AIConfig.EnableAIComments || false);
      setEnableAICommentsToolMode(
        config.AIConfig.EnableAICommentsToolMode || false
      );
      setTemperature(config.AIConfig.Temperature ?? '');
      setMaxTokens(config.AIConfig.MaxTokens ?? '');
      setSystemPrompt(config.AIConfig.SystemPrompt || '');
      setEnableStreaming(config.AIConfig.EnableStreaming !== false);
      setDefaultMessageNoVideo(config.AIConfig.DefaultMessageNoVideo || '');
      setDefaultMessageWithVideo(config.AIConfig.DefaultMessageWithVideo || '');
    }
  }, [config]);

  const handleSave = async () => {
    await withLoading('saveAIConfig', async () => {
      try {
        if (
          enableNewMode &&
          (maxContext < 1024 ||
            compressThreshold < 0 ||
            compressThreshold > 100)
        ) {
          setPanel('model');
          throw new Error('最大上下文至少为 1024，压缩阈值范围为 0 至 100%');
        }
        if (maxTokens !== '' && maxTokens < 1) {
          setPanel('advanced');
          throw new Error('最大回复 Token 数必须大于 0，或留空使用默认值');
        }
        const response = await fetch('/api/admin/ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            Enabled: enabled,
            Provider: 'custom',
            CustomApiKey: customApiKey,
            CustomBaseURL: customBaseURL,
            CustomModel: customModel,
            EnableDecisionModel: true,
            DecisionProvider: 'custom',
            DecisionCustomModel: decisionCustomModel,
            EnableWebSearch: enableWebSearch,
            WebSearchProvider: webSearchProvider,
            TavilyApiKey: tavilyApiKey,
            SerperApiKey: serperApiKey,
            SerpApiKey: serpApiKey,
            EnableNewMode: enableNewMode,
            NewProtocol: newProtocol,
            MaxContext: maxContext,
            CompressThreshold: compressThreshold,
            OpenAIApiKey: openaiApiKey,
            OpenAIBaseURL: openaiBaseURL,
            OpenAIModel: openaiModel,
            ClaudeApiKey: claudeApiKey,
            ClaudeBaseURL: claudeBaseURL,
            ClaudeModel: claudeModel,
            EnableHomepageEntry: enableHomepageEntry,
            EnableVideoCardEntry: enableVideoCardEntry,
            EnablePlayPageEntry: enablePlayPageEntry,
            EnableAIComments: enableAIComments,
            EnableAICommentsToolMode: enableAICommentsToolMode,
            Temperature: temperature === '' ? undefined : temperature,
            MaxTokens: maxTokens === '' ? undefined : maxTokens,
            SystemPrompt: systemPrompt,
            EnableStreaming: enableStreaming,
            DefaultMessageNoVideo: defaultMessageNoVideo,
            DefaultMessageWithVideo: defaultMessageWithVideo,
          }),
        });

        if (!response.ok) {
          const data = await readJsonResponse<any>(response, '管理设置');
          throw new Error(data.error || '保存失败');
        }

        await refreshConfig();
        showSuccess('AI配置保存成功', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '保存失败',
          showAlert
        );
        throw error;
      }
    });
  };

  return (
    <div className='apex-admin-fields space-y-6'>
      {/* 使用说明 */}
      <details className='apex-admin-config-group'>
        <summary>AI 问片使用说明</summary>
        <div className='space-y-1 text-sm text-apex-muted'>
          <p>• 用户可以通过 AI 问片查找影片、询问剧情或获取推荐。</p>
          <p>• 支持 OpenAI、Claude 及兼容 OpenAI 格式的自定义 API。</p>
          <p>
            • 启用决策模型后，AI 会判断是否需要联网搜索或查询豆瓣、TMDB 资料。
          </p>
          <p>• 开启联网搜索后，AI 可以查询近期影视资讯。</p>
          <p>• 可分别设置首页、影片卡片和播放页的 AI 问片入口。</p>
        </div>
      </details>

      {/* 功能开关 */}
      <div className='flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700'>
        <div>
          <h3 className='text-sm font-medium text-gray-900 dark:text-gray-100'>
            启用 AI 问片功能
          </h3>
          <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
            关闭后将无法使用 AI 问片。
          </p>
        </div>
        <AdminSwitch
          label='启用 AI 问片功能'
          checked={enabled}
          onChange={setEnabled}
        />
      </div>

      <SettingsPanels
        label='AI 问片设置'
        value={panel}
        onChange={setPanel}
        options={{
          model: '模型与调用',
          web: '联网搜索',
          entries: '入口与评论',
          advanced: '高级设置',
        }}
      />
      <div
        data-admin-tab='model'
        hidden={panel !== 'model'}
        className='space-y-4'
      >
        <section
          aria-label='AI 调用模式'
          className='apex-admin-config-group space-y-4'
        >
          <h3 className='text-base font-semibold text-gray-900 dark:text-gray-100'>
            调用模式
          </h3>
          <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
            {/* 旧版卡片 */}
            <button
              type='button'
              aria-pressed={!enableNewMode}
              data-admin-edit
              onClick={() => setEnableNewMode(false)}
              className={`p-4 rounded-lg border-2 text-left transition-colors ${
                !enableNewMode
                  ? 'border-apex-accent bg-apex-selected'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-600'
              }`}
            >
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <span className='text-sm font-semibold text-gray-900 dark:text-gray-100'>
                  预分析模式
                </span>
                {!enableNewMode && (
                  <Check className='w-5 h-5 text-apex-accent' />
                )}
              </div>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                预先分析意图并查询联网搜索、豆瓣或 TMDB 数据，再生成回答。
              </p>
            </button>

            {/* 新版卡片 */}
            <button
              type='button'
              aria-pressed={enableNewMode}
              data-admin-edit
              onClick={() => setEnableNewMode(true)}
              className={`p-4 rounded-lg border-2 text-left transition-colors ${
                enableNewMode
                  ? 'border-apex-accent bg-apex-selected'
                  : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-gray-300 dark:hover:border-gray-600'
              }`}
            >
              <div className='flex flex-wrap items-center justify-between gap-3'>
                <span className='text-sm font-semibold text-gray-900 dark:text-gray-100'>
                  工具调用模式
                </span>
                {enableNewMode && (
                  <Check className='w-5 h-5 text-apex-accent' />
                )}
              </div>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                由模型自主决定是否调用相关工具
              </p>
            </button>
          </div>
        </section>

        {/* 预分析模式 */}
        {!enableNewMode && (
          <>
            <section
              aria-label='AI 模型配置'
              className='apex-admin-config-group space-y-4'
            >
              <h3 className='text-base font-semibold text-gray-900 dark:text-gray-100'>
                AI 模型配置
              </h3>
              <p className='text-sm text-gray-500 dark:text-gray-400'>
                请输入兼容 OpenAI 格式的 API 信息。
              </p>
              <div className='space-y-4 p-4 bg-gray-50 dark:bg-gray-800/50 rounded-lg'>
                <h4 className='text-sm font-semibold text-gray-900 dark:text-gray-100'>
                  自定义 API 配置
                </h4>
                <div className='apex-admin-field-row'>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    API Key <span className='text-red-500'>*</span>
                  </label>
                  <AdminSecretInput
                    autoComplete='off'
                    value={customApiKey}
                    onChange={(e) => setCustomApiKey(e.target.value)}
                    placeholder='your-api-key'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  />
                </div>
                <div className='apex-admin-field-row'>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    Base URL <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='text'
                    value={customBaseURL}
                    onChange={(e) => setCustomBaseURL(e.target.value)}
                    placeholder='https://your-api.example.com/v1'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  />
                </div>
                <div className='apex-admin-field-row'>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    模型名称 <span className='text-red-500'>*</span>
                  </label>
                  <input
                    type='text'
                    value={customModel}
                    onChange={(e) => setCustomModel(e.target.value)}
                    placeholder='model-name'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  />
                </div>
              </div>
            </section>

            {/* 旧版 决策模型配置（仅旧版显示） */}
            <div className='space-y-4 p-4 border border-gray-200 dark:border-gray-700 rounded-lg'>
              <div>
                <h4 className='text-sm font-semibold text-gray-900 dark:text-gray-100'>
                  AI 决策模型配置
                </h4>
                <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                  使用AI智能判断是否需要联网搜索、豆瓣或TMDB数据,并优化搜索关键词(复用主模型的API配置)
                </p>
              </div>

              <div className='space-y-3 p-3 bg-apex-selected/50 dark:bg-apex-selected/10 rounded-lg'>
                <div className='apex-admin-field-row'>
                  <label className='block text-xs font-medium text-gray-700 dark:text-gray-300 mb-1'>
                    决策模型名称
                  </label>
                  <input
                    type='text'
                    value={decisionCustomModel}
                    onChange={(e) => setDecisionCustomModel(e.target.value)}
                    placeholder='gpt-4o-mini (建议使用成本较低的小模型)'
                    className='w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  />
                  <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                    留空则使用传统关键词匹配方式,不进行AI决策
                  </p>
                </div>
              </div>

              <div className='bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3'>
                <p className='text-xs text-blue-700 dark:text-blue-400'>
                  💡 <strong>提示:</strong>{' '}
                  决策模型用于智能判断是否需要调用各个数据源,建议使用成本较低的小模型(如
                  gpt-4o-mini)。会复用主模型的API Key和Base URL配置。
                </p>
              </div>
            </div>
          </>
        )}

        {/* 工具调用模式 */}
        {enableNewMode && (
          <section
            aria-label='AI 调用配置'
            className='apex-admin-config-group space-y-4 p-4 border border-gray-200 dark:border-gray-700 rounded-lg'
          >
            <div>
              <h4 className='text-sm font-semibold text-gray-900 dark:text-gray-100'>
                工具调用配置
              </h4>
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                由模型自主决定是否调用相关工具
              </p>
            </div>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                调用协议
              </label>
              <select
                value={newProtocol}
                onChange={(e) => setNewProtocol(e.target.value as any)}
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
              >
                <option value='openai-completions'>
                  OpenAI 普通协议 (chat/completions)
                </option>
                <option value='openai-responses'>
                  OpenAI Response 协议 (/responses)
                </option>
                <option value='claude'>
                  Claude Messages 协议 (/v1/messages)
                </option>
              </select>
            </div>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                最大上下文 Token 数
              </label>
              <input
                type='number'
                min='1024'
                step='1024'
                value={maxContext}
                onChange={(e) =>
                  setMaxContext(parseInt(e.target.value) || 131072)
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
              />
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                上下文窗口 token 上限，默认 131072（128k）
              </p>
            </div>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                上下文压缩触发阈值 (%)
              </label>
              <input
                type='number'
                min='0'
                max='100'
                step='1'
                value={compressThreshold}
                onChange={(e) =>
                  setCompressThreshold(parseInt(e.target.value) || 0)
                }
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
              />
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                超出后调用 LLM 将较早的工具调用摘要化并丢弃工具消息；0=关闭压缩
              </p>
            </div>

            {(newProtocol === 'openai-completions' ||
              newProtocol === 'openai-responses') && (
              <div className='space-y-3 p-3 bg-apex-selected/50 dark:bg-apex-selected/10 rounded-lg'>
                <div className='apex-admin-field-row'>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    OpenAI API Key
                  </label>
                  <AdminSecretInput
                    autoComplete='off'
                    value={openaiApiKey}
                    onChange={(e) => setOpenaiApiKey(e.target.value)}
                    placeholder='sk-...'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  />
                </div>
                <div className='apex-admin-field-row'>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    OpenAI Base URL
                  </label>
                  <input
                    type='text'
                    value={openaiBaseURL}
                    onChange={(e) => setOpenaiBaseURL(e.target.value)}
                    placeholder='https://api.openai.com'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  />
                </div>
                <div className='apex-admin-field-row'>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    OpenAI 模型
                  </label>
                  <input
                    type='text'
                    value={openaiModel}
                    onChange={(e) => setOpenaiModel(e.target.value)}
                    placeholder='gpt-4o-mini'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  />
                </div>
              </div>
            )}

            {newProtocol === 'claude' && (
              <div className='space-y-3 p-3 bg-apex-selected/50 dark:bg-apex-selected/10 rounded-lg'>
                <div className='apex-admin-field-row'>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    Claude API Key
                  </label>
                  <AdminSecretInput
                    autoComplete='off'
                    value={claudeApiKey}
                    onChange={(e) => setClaudeApiKey(e.target.value)}
                    placeholder='sk-ant-...'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  />
                </div>
                <div className='apex-admin-field-row'>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    Claude Base URL
                  </label>
                  <input
                    type='text'
                    value={claudeBaseURL}
                    onChange={(e) => setClaudeBaseURL(e.target.value)}
                    placeholder='https://api.anthropic.com'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  />
                </div>
                <div className='apex-admin-field-row'>
                  <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                    Claude 模型
                  </label>
                  <input
                    type='text'
                    value={claudeModel}
                    onChange={(e) => setClaudeModel(e.target.value)}
                    placeholder='claude-sonnet-4-6'
                    className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                  />
                </div>
              </div>
            )}

            <div className='bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3'>
              <p className='text-xs text-blue-700 dark:text-blue-400'>
                TMDB 工具需要先在「影视资料与推荐」中配置 TMDB API Key。
                需要联网时，请在「联网搜索」中启用并配置搜索服务。豆瓣工具始终可用。
              </p>
            </div>
          </section>
        )}
      </div>
      <div
        data-admin-tab='web'
        hidden={panel !== 'web'}
        className='apex-admin-config-group space-y-4'
      >
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <div>
            <h4 className='text-sm font-semibold text-gray-900 dark:text-gray-100'>
              启用联网搜索
            </h4>
            <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
              AI可以搜索最新的影视资讯和信息
            </p>
          </div>
          <AdminSwitch
            label='启用联网搜索'
            checked={enableWebSearch}
            onChange={setEnableWebSearch}
          />
        </div>

        {enableWebSearch && (
          <div className='space-y-4 mt-4'>
            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                搜索服务提供商
              </label>
              <select
                value={webSearchProvider}
                onChange={(e) => setWebSearchProvider(e.target.value as any)}
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
              >
                <option value='tavily'>Tavily (推荐)</option>
                <option value='serper'>Serper.dev</option>
                <option value='serpapi'>SerpAPI</option>
                <option value='bing'>Bing RSS（免费，无需 API Key）</option>
              </select>
            </div>

            {webSearchProvider === 'tavily' && (
              <div className='apex-admin-field-row'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  Tavily API Key
                </label>
                <AdminSecretInput
                  autoComplete='off'
                  value={tavilyApiKey}
                  onChange={(e) => setTavilyApiKey(e.target.value)}
                  placeholder='tvly-...'
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                />
                <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                  在{' '}
                  <a
                    href='https://tavily.com'
                    target='_blank'
                    className='text-blue-600 hover:underline'
                  >
                    tavily.com
                  </a>{' '}
                  注册获取
                </p>
              </div>
            )}

            {webSearchProvider === 'serper' && (
              <div className='apex-admin-field-row'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  Serper API Key
                </label>
                <AdminSecretInput
                  autoComplete='off'
                  value={serperApiKey}
                  onChange={(e) => setSerperApiKey(e.target.value)}
                  placeholder='your-serper-key'
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                />
                <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                  在{' '}
                  <a
                    href='https://serper.dev'
                    target='_blank'
                    className='text-blue-600 hover:underline'
                  >
                    serper.dev
                  </a>{' '}
                  注册获取
                </p>
              </div>
            )}

            {webSearchProvider === 'serpapi' && (
              <div className='apex-admin-field-row'>
                <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                  SerpAPI Key
                </label>
                <AdminSecretInput
                  autoComplete='off'
                  value={serpApiKey}
                  onChange={(e) => setSerpApiKey(e.target.value)}
                  placeholder='your-serpapi-key'
                  className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
                />
                <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                  在{' '}
                  <a
                    href='https://serpapi.com'
                    target='_blank'
                    className='text-blue-600 hover:underline'
                  >
                    serpapi.com
                  </a>{' '}
                  注册获取
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 入口开关 */}
      <div
        data-admin-tab='entries'
        hidden={panel !== 'entries'}
        className='apex-admin-config-group space-y-3'
      >
        <h4 className='apex-admin-group-title'>功能入口设置</h4>

        {[
          {
            key: 'homepage',
            label: '首页入口',
            desc: '在首页显示 AI 问片入口',
            state: enableHomepageEntry,
            setState: setEnableHomepageEntry,
          },
          {
            key: 'videocard',
            label: '视频卡片入口',
            desc: '在视频卡片菜单中显示 AI 问片选项',
            state: enableVideoCardEntry,
            setState: setEnableVideoCardEntry,
          },
          {
            key: 'playpage',
            label: '播放页入口',
            desc: '在视频播放页显示 AI 问片功能',
            state: enablePlayPageEntry,
            setState: setEnablePlayPageEntry,
          },
          {
            key: 'aicomments',
            label: 'AI 评论功能',
            desc: '在播放页生成AI评论（独立于豆瓣评论）',
            state: enableAIComments,
            setState: setEnableAIComments,
          },
          {
            key: 'aicommentstoolmode',
            label: 'AI 评论工具式调用',
            desc: '开启后评论生成走工具式调用，模型自主联网/查豆瓣/TMDB 获取真实评价（需模型支持 function calling；关闭则单轮直调，联网仅预抓取参考）',
            state: enableAICommentsToolMode,
            setState: setEnableAICommentsToolMode,
          },
        ].map((item) => (
          <div
            key={item.key}
            className='flex items-center justify-between py-2'
          >
            <div>
              <div className='text-sm font-medium text-gray-900 dark:text-gray-100'>
                {item.label}
              </div>
              <div className='text-xs text-gray-500 dark:text-gray-400'>
                {item.desc}
              </div>
            </div>
            <AdminSwitch
              label={item.label}
              checked={item.state}
              onChange={item.setState}
            />
          </div>
        ))}
      </div>

      <div
        data-admin-tab='advanced'
        hidden={panel !== 'advanced'}
        className='space-y-4'
      >
        <details className='p-4 border border-gray-200 dark:border-gray-700 rounded-lg'>
          <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
            高级设置 (可选)
          </summary>
          <div className='mt-4 space-y-4'>
            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                Temperature ({temperature === '' ? '未设置' : temperature})
              </label>
              <input
                type='range'
                min='-0.1'
                max='2'
                step='0.1'
                value={temperature === '' ? -0.1 : temperature}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  // 滑到最左（-0.1）视为「不设置」，保留 0 为可选真实值
                  setTemperature(v < 0 ? '' : v);
                }}
                className='w-full'
              />
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                控制回复的创造性，0=保守，2=创造；滑到最左则不设置
              </p>
            </div>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                最大回复 Token 数
              </label>
              <input
                type='number'
                min='1'
                value={maxTokens}
                placeholder='留空则不设置'
                onChange={(e) => {
                  const v = e.target.value;
                  const n = parseInt(v, 10);
                  setMaxTokens(v === '' || Number.isNaN(n) ? '' : n);
                }}
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
              />
              <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                留空则不设置
              </p>
            </div>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                自定义系统提示词
              </label>
              <textarea
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                rows={4}
                placeholder='可自定义AI的角色和行为规则...'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
              />
            </div>

            {/* 流式响应开关 */}
            <div className='flex items-center justify-between py-3 border-t border-gray-200 dark:border-gray-700'>
              <div className='flex-1'>
                <label className='text-sm font-medium text-gray-700 dark:text-gray-300'>
                  流式响应
                </label>
                <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
                  启用后AI消息将实时流式显示，关闭后将等待完整响应后一次性显示
                </p>
              </div>
              <AdminSwitch
                label='流式响应'
                checked={enableStreaming}
                onChange={setEnableStreaming}
              />
            </div>
          </div>
        </details>

        {/* AI默认消息配置 */}
        <details className='p-4 border border-gray-200 dark:border-gray-700 rounded-lg'>
          <summary className='text-sm font-semibold text-gray-900 dark:text-gray-100 cursor-pointer'>
            默认消息配置 (可选)
          </summary>
          <div className='mt-4 space-y-4'>
            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                无视频时的默认消息
              </label>
              <textarea
                value={defaultMessageNoVideo}
                onChange={(e) => setDefaultMessageNoVideo(e.target.value)}
                rows={3}
                placeholder='例如：想看什么类型的电影或剧集？也可以告诉我一段剧情，我来帮你找片。'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
              />
              <p className='mt-2 text-sm text-gray-600 dark:text-gray-400'>
                当用户在首页或没有视频上下文时打开 AI
                问片，将显示此默认消息（支持 Markdown 格式与
                Emoji，兼容纯文本换行）
              </p>
            </div>

            <div className='apex-admin-field-row'>
              <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
                有视频时的默认消息
              </label>
              <textarea
                value={defaultMessageWithVideo}
                onChange={(e) => setDefaultMessageWithVideo(e.target.value)}
                rows={3}
                placeholder='例如：你好！我看到你正在浏览《{title}》，有什么想了解的吗？'
                className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100'
              />
              <p className='mt-2 text-sm text-gray-600 dark:text-gray-400'>
                当用户在视频卡片或播放页打开 AI 问片时，将显示此默认消息（支持
                Markdown 格式与 Emoji）。支持使用{' '}
                <code className='px-1.5 py-0.5 bg-gray-100 dark:bg-gray-700 rounded text-xs font-mono'>
                  {'{title}'}
                </code>{' '}
                替换符来显示片名
              </p>
            </div>
          </div>
        </details>
      </div>
      <div className='apex-admin-action-bar'>
        <p className='mr-auto text-xs text-apex-muted'>
          保存 AI 问片的全部分区。
        </p>
        <ApexButton
          type='button'
          tone='primary'
          size='md'
          pull={false}
          icon={
            isLoading('saveAIConfig') ? (
              <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
            ) : undefined
          }
          iconPosition='start'
          onClick={() => handleSave().catch(() => {})}
          disabled={isLoading('saveAIConfig')}
        >
          {isLoading('saveAIConfig') ? '保存中...' : '保存修改'}
        </ApexButton>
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

// 音乐配置组件
export const MusicConfigComponent = ({
  config,
  refreshConfig,
}: {
  config: AdminConfig | null;
  refreshConfig: () => Promise<void>;
}) => {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [enabled, setEnabled] = useState(false);
  const [baseUrl, setBaseUrl] = useState('');
  const [token, setToken] = useState('');
  const [proxyEnabled, setProxyEnabled] = useState(true);
  const [showMusicDisclaimer, setShowMusicDisclaimer] = useState(false);
  const [musicCountdown, setMusicCountdown] = useState(10);

  useEffect(() => {
    if (config?.MusicConfig) {
      setEnabled(config.MusicConfig.Enabled || false);
      setBaseUrl(config.MusicConfig.BaseUrl || '');
      setToken(config.MusicConfig.Token || '');
      setProxyEnabled(config.MusicConfig.ProxyEnabled ?? true);
    }
  }, [config]);

  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (showMusicDisclaimer && musicCountdown > 0) {
      timer = setTimeout(() => setMusicCountdown(musicCountdown - 1), 1000);
    }
    return () => clearTimeout(timer);
  }, [showMusicDisclaimer, musicCountdown]);

  const handleSave = async () => {
    await withLoading('saveMusicConfig', async () => {
      try {
        const normalizedBaseUrl = baseUrl.trim().replace(/\/$/, '');

        if (enabled && !normalizedBaseUrl) {
          throw new Error('启用音乐功能时必须填写 lxserver 地址');
        }

        const response = await fetch('/api/admin/music', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            Enabled: enabled,
            BaseUrl: normalizedBaseUrl,
            Token: token.trim(),
            ProxyEnabled: proxyEnabled,
          }),
        });

        const data = await readJsonResponse<any>(response, '管理设置');
        if (!response.ok) {
          throw new Error(data.error || '保存失败');
        }

        await refreshConfig();
        showSuccess('音乐配置保存成功', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '保存失败',
          showAlert
        );
        throw error;
      }
    });
  };

  const canTest = Boolean(
    config?.MusicConfig?.Enabled &&
    enabled &&
    baseUrl.trim().replace(/\/$/, '') === config.MusicConfig.BaseUrl &&
    token.trim() === (config.MusicConfig.Token || '')
  );
  const testMusic = () =>
    withLoading('testMusic', async () => {
      try {
        const response = await fetch('/api/admin/music', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'test' }),
        });
        const data = await readJsonResponse<{ error?: string }>(
          response,
          '音乐连接测试'
        );
        if (!response.ok) throw new Error(data.error || '音乐连接测试失败');
        showSuccess('已连接音乐服务，热搜接口响应正常。', showAlert);
      } catch (error) {
        showError(
          error instanceof Error ? error.message : '测试失败',
          showAlert
        );
      }
    });

  return (
    <div className='apex-admin-fields space-y-6'>
      <details className='apex-admin-config-group'>
        <summary>音乐服务使用说明</summary>
        <div className='space-y-1 text-sm text-apex-muted'>
          <p>
            • 音乐功能基于 lxserver 提供搜索、热搜、榜单、歌词与播放解析能力
          </p>
          <p>
            • 建议填写服务端 Base URL 与持久 Token，由 Apex TV 服务端代为访问
            lxserver
          </p>
          <p>
            • 项目地址：
            <a
              href='https://github.com/XCQ0607/lxserver'
              target='_blank'
              rel='noreferrer'
              className='underline hover:text-blue-500'
            >
              https://github.com/XCQ0607/lxserver
            </a>
          </p>
        </div>
      </details>

      <div className='flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700'>
        <div>
          <h3 className='text-sm font-medium text-gray-900 dark:text-gray-100'>
            启用音乐功能
          </h3>
          <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
            关闭后不显示音乐入口，前端音乐页与接口将不可用
          </p>
        </div>
        <AdminSwitch
          label='启用音乐功能'
          checked={enabled}
          onChange={(next) => {
            if (next) {
              setShowMusicDisclaimer(true);
              setMusicCountdown(10);
            } else {
              setEnabled(false);
            }
          }}
        />
      </div>

      {/* 音乐免责声明弹窗 */}
      {showMusicDisclaimer &&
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
                      setShowMusicDisclaimer(false);
                      setMusicCountdown(10);
                    }}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={() => {
                      setEnabled(true);
                      setShowMusicDisclaimer(false);
                      setMusicCountdown(10);
                    }}
                    disabled={musicCountdown > 0}
                    className={adminBtnTone.danger}
                  >
                    {musicCountdown > 0
                      ? `确认 (${musicCountdown}s)`
                      : '确认启用'}
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      <section
        aria-label='音乐服务配置'
        className='apex-admin-config-group space-y-4'
      >
        <div className='flex items-center justify-between p-4 bg-gray-50 dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700'>
          <div>
            <h3 className='text-sm font-medium text-gray-900 dark:text-gray-100'>
              启用播放代理
            </h3>
            <p className='text-xs text-gray-500 dark:text-gray-400 mt-1'>
              开启后由服务器转发播放请求并使用浏览器缓存。关闭后会重新解析播放链接。
            </p>
          </div>
          <AdminSwitch
            label='启用播放代理'
            checked={proxyEnabled}
            onChange={setProxyEnabled}
          />
        </div>

        <div className='apex-admin-field-row'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            lxserver Base URL
          </label>
          <input
            type='text'
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder='http://127.0.0.1:9527'
            className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
          />
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            例如： http://127.0.0.1:9527 或 https://music.example.com
          </p>
        </div>

        <div className='apex-admin-field-row'>
          <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2'>
            x-user-token
          </label>
          <AdminSecretInput
            autoComplete='off'
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder='lx_tk_xxx'
            className='w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100'
          />
          <p className='mt-1 text-xs text-gray-500 dark:text-gray-400'>
            建议填写 lxserver 持久
            Token，留空时优先使用部署配置，未配置时按匿名访问处理。
          </p>
        </div>
      </section>

      <div className='apex-admin-action-bar'>
        <p className='mr-auto text-xs text-apex-muted'>
          {canTest
            ? '测试已保存的热搜接口，不验证受限播放权限。'
            : '请先启用并保存连接设置，再测试服务。'}
        </p>
        <ApexButton
          type='button'
          tone='surface'
          size='md'
          pull={false}
          onClick={() => void testMusic()}
          disabled={!canTest || isLoading('testMusic')}
        >
          {isLoading('testMusic') ? '测试中…' : '测试连接'}
        </ApexButton>
        <ApexButton
          type='button'
          tone='primary'
          size='md'
          pull={false}
          icon={
            isLoading('saveMusicConfig') ? (
              <Loader2 className='h-4 w-4 animate-spin' aria-hidden='true' />
            ) : undefined
          }
          iconPosition='start'
          onClick={() => handleSave().catch(() => {})}
          disabled={isLoading('saveMusicConfig')}
        >
          {isLoading('saveMusicConfig') ? '保存中...' : '保存修改'}
        </ApexButton>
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
