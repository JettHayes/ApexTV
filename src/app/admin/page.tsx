'use client';

/* eslint-disable @typescript-eslint/no-explicit-any, no-console, @typescript-eslint/no-non-null-assertion,react-hooks/exhaustive-deps,@typescript-eslint/no-empty-function */

import {
  AlertCircle,
  Activity,
  ChevronDown,
  Home,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';
import { adminNavigation, type AdminSection } from './navigation';
import { BrandSettings } from './BrandSettings';
import { SystemStatus, type AdminChange } from './SystemStatus';
import { operatorPages } from '@/lib/admin-access';
import { LegacyMigration } from './LegacyMigration';
import { useAdminDraft, locateAdminField } from './useAdminDraft';
import Link from 'next/link';
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import './admin.css';

import { useOverlayViewport } from '@/hooks/useOverlayViewport';
import { usePresence } from '@/hooks/usePresence';
import { registerAdminConfigVersion } from '@/lib/admin-config-client';
import { AdminConfig, AdminConfigResult } from '@/lib/admin.types';

import { readJsonResponse, reportAppError } from '@/lib/app-error';

import { smoothScrollBehavior } from '@/lib/motion';

import AnimeSubscriptionComponent from '@/components/AnimeSubscriptionComponent';
import AppVersion from '@/components/AppVersion';

import DataMigration from '@/components/DataMigration';

import PageLayout from '@/components/PageLayout';

import { ApexButton } from '@/components/ui/ApexButton';

import {
  type AdminSearchHit,
  searchAdminItems,
  splitAdminQuery,
} from './admin-search-index';

import {
  adminBtnTone,
  AlertModal,
  useAlertModal,
  showError,
  showSuccess,
  useLoadingState,
} from './AdminShared';
import { UserConfig } from './UserSettings';
import {
  OpenListConfigComponent,
  NetDiskConfigComponent,
  EmbyConfigComponent,
} from './LibrarySettings';
import {
  type SourceCheck,
  VideoSourceConfig,
  CategoryConfig,
  VideoSourceScriptLab,
} from './SourceSettings';
import { ConfigFileComponent } from './MaintenanceSettings';
import { ThemeConfigComponent } from './ThemeSettings';
import { SiteConfigComponent } from './SiteSettings';
import { RegistrationConfigComponent } from './RegistrationSettings';
import { CustomAdFilterConfig } from './AdFilterSettings';
import {
  SuwayomiConfigComponent,
  OPDSConfigComponent,
  XiaoyaConfigComponent,
  TelegramConfigComponent,
  EmailConfigComponent,
  MovieRequestsComponent,
  AIConfigComponent,
  MusicConfigComponent,
} from './ServicesSettings';
import { LiveSourceConfig, WebLiveConfig } from './LiveSettings';

function AdminPageClient() {
  const { alertModal, showAlert, hideAlert } = useAlertModal();
  const { isLoading, withLoading } = useLoadingState();
  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [role, setRole] = useState<'owner' | 'admin' | null>(null);
  const [showResetConfigModal, setShowResetConfigModal] = useState(false);
  // 每次进入控制台从基本设置开始。
  const [activeKey, setActiveKey] = useState<string>('siteConfig');
  const [finderOpen, setFinderOpen] = useState(false);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const mobileActionsRef = useRef<HTMLDivElement | null>(null);
  const finderViewportRef = useOverlayViewport();
  const finderPresence = usePresence(finderOpen, 150);
  const resetConfigPresence = usePresence(showResetConfigModal, 150);
  const [finderQuery, setFinderQuery] = useState('');
  const [finderSearch, setFinderSearch] = useState('');
  const [finderIndex, setFinderIndex] = useState(0);
  const [findRequest, setFindRequest] = useState<{
    text: string;
    nonce: number;
  } | null>(null);
  // 切换区块时定位到内容标题，不建立第二个内容滚动区。
  const contentScrollRef = useRef<HTMLElement | null>(null);
  const [folded, setFolded] = useState<string[]>([]);
  const [pendingUsers, setPendingUsers] = useState(0);
  const [mode, setMode] = useState('');
  const [sourceCheck, setSourceCheck] = useState<SourceCheck | null>(null);
  const [changes, setChanges] = useState<AdminChange[]>([]);
  const [finderHint, setFinderHint] = useState('');
  const previousConfig = useRef<AdminConfig | null>(null);
  const draft = useAdminDraft(
    activeKey,
    contentScrollRef,
    Boolean(config && role && !loading && !error)
  );
  const finderRef = useRef<HTMLDivElement | null>(null);
  const finderInputRef = useRef<HTMLInputElement | null>(null);
  const finderComposingRef = useRef(false);
  const finderRestoreFocusRef = useRef<HTMLElement | null>(null);
  const finderSelectedRef = useRef(false);

  // 获取管理员配置
  // showLoading 用于控制是否在请求期间显示整体加载骨架。
  const fetchConfig = useCallback(
    async (showLoading = false, fromStatus = false) => {
      try {
        if (showLoading) {
          setLoading(true);
        }

        const response = await fetch(`/api/admin/config`);

        if (!response.ok) {
          const data = (await readJsonResponse<any>(
            response,
            '管理设置'
          )) as any;
          throw new Error(`获取配置失败: ${data.error}`);
        }

        const data = (await readJsonResponse<any>(
          response,
          '管理设置'
        )) as AdminConfigResult & { Revision?: string };
        registerAdminConfigVersion(data.Config, data.Revision);
        setPendingUsers(
          Number(response.headers.get('X-Apex-Pending-Users') || 0)
        );
        setMode(response.headers.get('X-Apex-Mode') || '');
        const before = previousConfig.current;
        if (before && !showLoading && !fromStatus) {
          const fields = Object.keys(data.Config).flatMap((key) => {
            const field = key as keyof AdminConfig;
            if (field === 'SiteConfig') {
              return Object.keys(data.Config.SiteConfig).filter((name) => {
                const prop = name as keyof AdminConfig['SiteConfig'];
                return (
                  JSON.stringify(before.SiteConfig[prop]) !==
                  JSON.stringify(data.Config.SiteConfig[prop])
                );
              });
            }
            return JSON.stringify(before[field]) ===
              JSON.stringify(data.Config[field])
              ? []
              : [field];
          });
          if (fields.length) {
            const actor =
              getAuthInfoFromBrowserCookie()?.username || '当前管理员';
            const section =
              contentScrollRef.current?.querySelector('h2')?.textContent ||
              '管理设置';
            const entry = { time: Date.now(), actor, section, fields };
            setChanges((prev) => [entry, ...prev].slice(0, 30));
          }
        }
        previousConfig.current = data.Config;
        setConfig(data.Config);
        if (!showLoading && !fromStatus)
          window.dispatchEvent(new Event('apex-admin-saved'));
        setRole(data.Role);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '获取配置失败';
        // 只在首次加载时设置错误状态，避免弹窗和错误页面同时显示
        if (showLoading) {
          setError(msg);
        } else {
          showError(msg, showAlert);
        }
        throw err;
      } finally {
        if (showLoading) {
          setLoading(false);
        }
      }
    },
    []
  );

  // 新版本用户列表状态
  const [usersV2, setUsersV2] = useState<Array<{
    username: string;
    role: 'owner' | 'admin' | 'user';
    banned: boolean;
    tags?: string[];
    enabledApis?: string[];
    created_at: number;
  }> | null>(null);

  // 用户列表分页状态
  const [userPage, setUserPage] = useState(1);
  const [userTotalPages, setUserTotalPages] = useState(1);
  const [userTotal, setUserTotal] = useState(0);
  const [userListLoading, setUserListLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const userLimit = 10;

  // 获取新版本用户列表
  const fetchUsersV2 = useCallback(
    async (page = 1, search = userSearch) => {
      try {
        setUserListLoading(true);
        const params = new URLSearchParams({
          page: String(page),
          limit: String(userLimit),
        });
        const trimmedSearch = search.trim();
        if (trimmedSearch) {
          params.set('search', trimmedSearch);
        }
        const response = await fetch(`/api/admin/users?${params.toString()}`);
        if (response.ok) {
          const data = await readJsonResponse<any>(response, '管理设置');
          setUsersV2(data.users);
          setUserTotalPages(data.totalPages || 1);
          setUserTotal(data.total || 0);
          setUserPage(page);
        }
      } catch (err) {
        reportAppError(err, '获取新版本用户列表失败');
      } finally {
        setUserListLoading(false);
      }
    },
    [userSearch]
  );

  // 刷新配置和用户列表
  const refreshConfigAndUsers = useCallback(async () => {
    await fetchConfig();
    await fetchUsersV2(userPage); // 保持当前页码
  }, [fetchConfig, fetchUsersV2, userPage]);

  useEffect(() => {
    const openFinder = () => setFinderOpen(true);
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setFinderOpen(true);
      }
    };
    window.addEventListener('apex-admin-search', openFinder);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('apex-admin-search', openFinder);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    if (!finderOpen || loading) return;
    finderRestoreFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    finderSelectedRef.current = false;
    finderInputRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      const restoreTarget = finderRestoreFocusRef.current;
      if (!finderSelectedRef.current && restoreTarget?.isConnected) {
        window.requestAnimationFrame(() => {
          if (restoreTarget.isConnected) {
            restoreTarget.focus();
          }
        });
      }
    };
  }, [finderOpen, loading]);

  useEffect(() => {
    if (!finderPresence.mounted) {
      setFinderQuery('');
      setFinderSearch('');
      setFinderIndex(0);
    }
  }, [finderPresence.mounted]);

  useEffect(() => {
    if (!finderOpen || !finderSearch.trim()) return;
    const hit = document.getElementById(`admin-finder-hit-${finderIndex}`);
    const list = document.getElementById('admin-finder-results');
    if (!hit || !list) return;
    const hitRect = hit.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    if (hitRect.top < listRect.top)
      list.scrollTop -= listRect.top - hitRect.top;
    else if (hitRect.bottom > listRect.bottom)
      list.scrollTop += hitRect.bottom - listRect.bottom;
  }, [finderOpen, finderSearch, finderIndex]);

  useLayoutEffect(() => {
    setFinderHint('');
    const root = contentScrollRef.current;
    if (!root) return;
    root
      .querySelectorAll('.apex-admin-find')
      .forEach((el) => el.classList.remove('apex-admin-find'));
    if (!findRequest) return;
    return locateAdminField(root, findRequest.text, setFinderHint);
  }, [findRequest, activeKey]);

  useEffect(() => {
    // 首次加载时显示骨架
    void fetchConfig(true).catch(() => {});
    // 若恢复的区块是用户管理，则补拉一次用户列表
    if (activeKey === 'userConfig') {
      fetchUsersV2();
    }
    // 仅在挂载时执行
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchConfig]);

  // 共用同一入口，切换屏幕宽度不会卸载当前表单。
  const selectSection = (key: string, find?: string) => {
    if (key !== activeKey && draft.guard(() => selectNow(key, find))) return;
    selectNow(key, find);
  };

  const selectNow = (key: string, find?: string) => {
    setActiveKey(key);
    setFolded((prev) =>
      prev.filter(
        (title) =>
          !adminNavigation.some(
            (group) =>
              group.title === title &&
              group.items.some((item) => item.key === key)
          )
      )
    );
    window.requestAnimationFrame(() => {
      const nav = document.querySelector<HTMLElement>('.apex-admin-navigation');
      const item = nav?.querySelector<HTMLElement>(
        '.apex-admin-nav-item[aria-current="page"]'
      );
      if (!nav || !item) return;
      const bounds = nav.getBoundingClientRect();
      const row = item.getBoundingClientRect();
      if (row.top < bounds.top) nav.scrollTop -= bounds.top - row.top;
      if (row.bottom > bounds.bottom)
        nav.scrollTop += row.bottom - bounds.bottom;
    });
    setFindRequest(find ? { text: find, nonce: Date.now() } : null);
    // 首次进入用户管理时懒加载用户列表
    if (key === 'userConfig' && !usersV2) {
      fetchUsersV2();
    }
    if (!find)
      contentScrollRef.current?.scrollIntoView({
        block: 'start',
        behavior: smoothScrollBehavior(),
      });
  };

  // 新增: 重置配置处理函数
  const handleResetConfig = () => {
    setShowResetConfigModal(true);
  };

  const handleConfirmResetConfig = async () => {
    await withLoading('resetConfig', async () => {
      try {
        const response = await fetch(`/api/admin/reset`);
        if (!response.ok) {
          throw new Error(`重置失败: ${response.status}`);
        }
        showSuccess('重置成功，请刷新页面！', showAlert);
        await fetchConfig();
        setShowResetConfigModal(false);
      } catch (err) {
        showError(err instanceof Error ? err.message : '重置失败', showAlert);
        throw err;
      }
    });
  };

  // 新增: 重载配置处理函数
  const handleReloadConfig = async () => {
    await withLoading('reloadConfig', async () => {
      try {
        const response = await fetch(`/api/admin/reload`);
        if (!response.ok) {
          throw new Error(`重载失败: ${response.status}`);
        }
        showSuccess('重载成功，配置缓存已清除！', showAlert);
        await fetchConfig();
      } catch (err) {
        showError(err instanceof Error ? err.message : '重载失败', showAlert);
        throw err;
      }
    });
  };

  useEffect(() => {
    if (!mobileActionsOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!mobileActionsRef.current?.contains(event.target as Node)) {
        setMobileActionsOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileActionsOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [mobileActionsOpen]);

  if (loading) {
    return (
      <PageLayout activePath='/admin' navigationMode='workspace'>
        <div className='apex-admin-page'>
          <div className='apex-admin-container'>
            <h1 className='text-2xl font-bold text-gray-900 dark:text-gray-100 mb-8'>
              管理员设置
            </h1>
            <div className='space-y-4'>
              {Array.from({ length: 3 }).map((_, index) => (
                <div
                  key={index}
                  className='h-20 bg-gray-200 dark:bg-gray-700 rounded-lg animate-pulse'
                />
              ))}
            </div>
          </div>
        </div>
      </PageLayout>
    );
  }

  if (error) {
    // 显示无权限提示页面
    return (
      <PageLayout activePath='/admin' navigationMode='workspace'>
        <div className='min-h-screen flex items-center justify-center px-4'>
          <div className='max-w-md w-full'>
            <div className='bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 text-center'>
              <div className='mb-6'>
                <div className='mx-auto w-16 h-16 bg-red-100 dark:bg-red-900/20 rounded-full flex items-center justify-center'>
                  <AlertCircle className='w-8 h-8 text-red-600 dark:text-red-400' />
                </div>
              </div>
              <h2 className='text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4'>
                无权限访问
              </h2>
              <p className='text-gray-600 dark:text-gray-400 mb-6'>{error}</p>
              <div className='space-y-3'>
                <ApexButton
                  type='button'
                  tone='primary'
                  size='md'
                  pull={false}
                  onClick={() => (window.location.href = '/')}
                  className='w-full'
                >
                  返回首页
                </ApexButton>
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  pull={false}
                  onClick={() => (window.location.href = '/login')}
                  className='w-full'
                >
                  重新登录
                </ApexButton>
              </div>
            </div>
          </div>
        </div>
      </PageLayout>
    );
  }

  if (!config || !role) return null;
  const sitePage = (section: AdminSection) => (
    <SiteConfigComponent
      section={section}
      config={config}
      refreshConfig={fetchConfig}
    />
  );
  const views: Record<AdminSection, () => React.ReactNode> = {
    siteConfig: () => sitePage('siteConfig'),
    brandingConfig: () => (
      <BrandSettings config={config} refreshConfig={fetchConfig} />
    ),
    searchConfig: () => sitePage('searchConfig'),
    metadataConfig: () => sitePage('metadataConfig'),
    playbackConfig: () => sitePage('playbackConfig'),
    magnetConfig: () => sitePage('magnetConfig'),
    pansouConfig: () => sitePage('pansouConfig'),
    analyticsConfig: () => sitePage('analyticsConfig'),
    systemStatus: () => (
      <SystemStatus
        refresh={fetchConfig}
        mode={mode}
        sourceCheck={sourceCheck}
        config={config}
        changes={changes}
        owner={role === 'owner'}
        go={selectSection}
      />
    ),
    dataMigration: () => (
      <>
        <LegacyMigration count={pendingUsers} refresh={refreshConfigAndUsers} />
        <DataMigration onRefreshConfig={refreshConfigAndUsers} />
      </>
    ),
    userConfig: () => (
      <UserConfig
        config={config}
        role={role}
        refreshConfig={refreshConfigAndUsers}
        pendingUsers={pendingUsers}
        goToMigration={() => selectSection('dataMigration')}
        usersV2={usersV2}
        userPage={userPage}
        userTotalPages={userTotalPages}
        userTotal={userTotal}
        fetchUsersV2={fetchUsersV2}
        userListLoading={userListLoading}
        userSearch={userSearch}
        setUserSearch={setUserSearch}
      />
    ),
    configFile: () => (
      <ConfigFileComponent config={config} refreshConfig={fetchConfig} />
    ),
    registrationConfig: () => (
      <RegistrationConfigComponent
        config={config}
        refreshConfig={fetchConfig}
      />
    ),
    themeConfig: () => (
      <ThemeConfigComponent config={config} refreshConfig={fetchConfig} />
    ),
    videoSource: () => (
      <VideoSourceConfig
        onChecked={setSourceCheck}
        config={config}
        refreshConfig={fetchConfig}
      />
    ),
    sourceScriptLab: () => <VideoSourceScriptLab />,
    musicConfig: () => (
      <MusicConfigComponent config={config} refreshConfig={fetchConfig} />
    ),
    suwayomiConfig: () => (
      <SuwayomiConfigComponent config={config} refreshConfig={fetchConfig} />
    ),
    opdsConfig: () => (
      <OPDSConfigComponent config={config} refreshConfig={fetchConfig} />
    ),
    liveSource: () => (
      <LiveSourceConfig config={config} refreshConfig={fetchConfig} />
    ),
    webLive: () => (
      <WebLiveConfig config={config} refreshConfig={fetchConfig} />
    ),
    openListConfig: () => (
      <OpenListConfigComponent config={config} refreshConfig={fetchConfig} />
    ),
    embyConfig: () => (
      <EmbyConfigComponent
        config={config}
        role={role}
        refreshConfig={fetchConfig}
      />
    ),
    xiaoyaConfig: () => (
      <XiaoyaConfigComponent config={config} refreshConfig={fetchConfig} />
    ),
    movieRequests: () => (
      <MovieRequestsComponent config={config} refreshConfig={fetchConfig} />
    ),
    animeSubscription: () => (
      <AnimeSubscriptionComponent config={config} refreshConfig={fetchConfig} />
    ),
    netDiskConfig: () => (
      <NetDiskConfigComponent config={config} refreshConfig={fetchConfig} />
    ),
    aiConfig: () => (
      <AIConfigComponent config={config} refreshConfig={fetchConfig} />
    ),
    emailConfig: () => (
      <EmailConfigComponent config={config} refreshConfig={fetchConfig} />
    ),
    telegramConfig: () => (
      <TelegramConfigComponent config={config} refreshConfig={fetchConfig} />
    ),
    categoryConfig: () => (
      <CategoryConfig config={config} refreshConfig={fetchConfig} />
    ),
    customAdFilter: () => (
      <CustomAdFilterConfig config={config} refreshConfig={fetchConfig} />
    ),
    cacheConfig: () => (
      <>
        {sitePage('cacheConfig')}
        {role === 'owner' && (
          <div className='mt-6 space-y-6'>
            <section className='apex-admin-config-group space-y-4'>
              <h3 className='apex-admin-group-title'>配置缓存</h3>
              <p>清除服务器缓存并重新加载已保存的配置。</p>
              <ApexButton
                type='button'
                tone='surface'
                icon={<RefreshCw size={16} />}
                disabled={draft.dirty || isLoading('reloadConfig')}
                onClick={() => handleReloadConfig().catch(() => {})}
              >
                重载配置
              </ApexButton>
            </section>
            <section className='apex-admin-config-group admin-danger space-y-4'>
              <h3>危险操作</h3>
              <p>
                将依据配置文件重建站点设置。请先在数据备份与恢复中导出备份。
              </p>
              <ApexButton
                type='button'
                tone='surface'
                icon={<RotateCcw size={16} />}
                className={adminBtnTone.danger}
                disabled={draft.dirty || isLoading('resetConfig')}
                onClick={handleResetConfig}
              >
                重置配置
              </ApexButton>
            </section>
          </div>
        )}
      </>
    ),
  };

  const navigationGroups = adminNavigation
    .map((group) => ({
      title: group.title,
      items: group.items
        .filter((item) => role === 'owner' || operatorPages.has(item.key))
        .map((item) => ({
          ...item,
          ownerActions: role === 'owner',
          icon: <item.icon size={19} aria-hidden='true' />,
        })),
    }))
    .filter((group) => group.items.length > 0);
  const sections = navigationGroups.flatMap((group) => group.items);
  const activeItem =
    sections.find((item) => item.key === activeKey) ?? sections[0];
  const activeGroup = navigationGroups.find((group) =>
    group.items.some((item) => item.key === activeItem.key)
  );
  const finderHits = finderPresence.mounted
    ? searchAdminItems(navigationGroups, finderSearch)
    : [];
  const closeFinder = () => {
    setFinderOpen(false);
  };
  const clearFinder = () => {
    setFinderQuery('');
    setFinderSearch('');
    setFinderIndex(0);
    finderInputRef.current?.focus();
  };
  const chooseFinderHit = (hit: AdminSearchHit) => {
    finderSelectedRef.current = true;
    selectSection(hit.key, hit.kind === 'field' ? hit.label : undefined);
    closeFinder();
  };

  return (
    <PageLayout activePath='/admin' navigationMode='workspace'>
      <div className='apex-admin-page'>
        <div className='apex-admin-container'>
          {/* 精简单行工作区顶栏 */}
          <div className='apex-admin-header'>
            <div className='apex-admin-heading'>
              <div className='apex-admin-title-row'>
                <h1 className='apex-admin-title'>控制台</h1>
                <span className='apex-admin-role'>
                  {role === 'owner' ? '站长' : '管理员'}
                </span>
                <span className='apex-admin-version-badge'>
                  <AppVersion variant='badge' />
                </span>
              </div>
            </div>
            {config && (
              <div className='apex-admin-maintenance'>
                <div className='apex-admin-maintenance-actions apex-admin-maintenance-desktop'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    pull={false}
                    icon={<Search size={15} aria-hidden='true' />}
                    iconPosition='start'
                    onClick={() => setFinderOpen(true)}
                    className='apex-admin-header-btn'
                    aria-label='搜索配置项'
                  >
                    搜索配置
                  </ApexButton>
                  <ApexButton
                    type='button'
                    size='sm'
                    tone='surface'
                    icon={<Activity size={16} />}
                    onClick={() => selectSection('systemStatus')}
                  >
                    系统状态
                  </ApexButton>
                </div>

                {/* 移动端（<768px）紧凑工具栏：搜索按钮 + 折叠操作菜单，避免首屏堆叠多行按钮 */}
                <div
                  ref={mobileActionsRef}
                  className='apex-admin-maintenance-mobile'
                >
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    iconOnly
                    pull={false}
                    touchExpand
                    onClick={() => {
                      setMobileActionsOpen(false);
                      setFinderOpen(true);
                    }}
                    className='!h-9 !w-9 rounded-[10px]'
                    aria-label='搜索配置项'
                    title='搜索配置'
                  >
                    <Search size={16} aria-hidden='true' />
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='sm'
                    iconOnly
                    pull={false}
                    touchExpand
                    onClick={() => setMobileActionsOpen((open) => !open)}
                    className='!h-9 !w-9 rounded-[10px]'
                    aria-label='更多控制台操作'
                    aria-expanded={mobileActionsOpen}
                    aria-haspopup='menu'
                    title='更多操作'
                  >
                    <MoreHorizontal size={17} aria-hidden='true' />
                  </ApexButton>

                  {mobileActionsOpen && (
                    <div
                      role='menu'
                      aria-label='控制台快捷操作'
                      className='ptv-menu ptv-pop-in apex-admin-mobile-menu'
                    >
                      <button
                        type='button'
                        role='menuitem'
                        className='apex-admin-mobile-menu-item'
                        onClick={() => {
                          setMobileActionsOpen(false);
                          selectSection('systemStatus');
                        }}
                      >
                        <Activity size={16} />
                        系统状态
                      </button>
                      <Link
                        href='/'
                        role='menuitem'
                        className='apex-admin-mobile-menu-item'
                        onClick={() => setMobileActionsOpen(false)}
                      >
                        <Home size={16} aria-hidden='true' />
                        <span>返回站点</span>
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {finderPresence.mounted &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                ref={finderViewportRef}
                className={`apex-admin-finder-overlay ${finderPresence.closing ? 'ptv-scrim-out' : 'ptv-scrim-in'}`}
                onMouseDown={(event) => {
                  if (event.target === event.currentTarget) closeFinder();
                }}
              >
                <div
                  className={`apex-admin-finder ${finderPresence.closing ? 'ptv-modal-out' : 'ptv-modal-in'}`}
                  ref={finderRef}
                  role='dialog'
                  aria-modal='true'
                  aria-labelledby='admin-finder-title'
                  onKeyDown={(event) => {
                    if (
                      event.nativeEvent.isComposing ||
                      finderComposingRef.current
                    )
                      return;
                    if (event.key === 'ArrowDown') {
                      event.preventDefault();
                      setFinderIndex((current) =>
                        Math.min(
                          current + 1,
                          Math.max(finderHits.length - 1, 0)
                        )
                      );
                    } else if (event.key === 'ArrowUp') {
                      event.preventDefault();
                      setFinderIndex((current) => Math.max(current - 1, 0));
                    } else if (
                      event.key === 'Enter' &&
                      event.target === finderInputRef.current &&
                      finderHits[finderIndex]
                    ) {
                      event.preventDefault();
                      chooseFinderHit(finderHits[finderIndex]);
                    } else if (event.key === 'Escape') {
                      event.preventDefault();
                      event.stopPropagation();
                      closeFinder();
                    } else if (event.key === 'Tab' && finderRef.current) {
                      const nodes = Array.from(
                        finderRef.current.querySelectorAll<HTMLElement>(
                          'button, input'
                        )
                      ).filter((node) => !node.hidden);
                      const first = nodes[0];
                      const last = nodes[nodes.length - 1];
                      if (!first || !last) return;
                      if (event.shiftKey && document.activeElement === first) {
                        event.preventDefault();
                        last.focus();
                      } else if (
                        !event.shiftKey &&
                        document.activeElement === last
                      ) {
                        event.preventDefault();
                        first.focus();
                      }
                    }
                  }}
                >
                  <header className='apex-admin-finder-head'>
                    <h2 id='admin-finder-title'>搜索配置</h2>
                    <button
                      type='button'
                      className='apex-admin-finder-close'
                      aria-label='关闭'
                      onClick={closeFinder}
                    >
                      <X size={18} aria-hidden />
                    </button>
                  </header>
                  <div className='apex-admin-finder-bar'>
                    <Search size={18} aria-hidden />
                    <input
                      ref={finderInputRef}
                      value={finderQuery}
                      onCompositionStart={() => {
                        finderComposingRef.current = true;
                      }}
                      onCompositionEnd={(event) => {
                        finderComposingRef.current = false;
                        const value = event.currentTarget.value;
                        setFinderQuery(value);
                        setFinderSearch(value);
                        setFinderIndex(0);
                      }}
                      onChange={(event) => {
                        const value = event.target.value;
                        setFinderQuery(value);
                        const native = event.nativeEvent;
                        if (
                          (native instanceof InputEvent &&
                            native.isComposing) ||
                          finderComposingRef.current
                        )
                          return;
                        setFinderSearch(value);
                        setFinderIndex(0);
                      }}
                      placeholder='搜索配置页，或页面里的具体项'
                      aria-label='搜索管理项'
                      aria-controls='admin-finder-results'
                      aria-activedescendant={
                        finderSearch.trim() && finderHits.length
                          ? `admin-finder-hit-${finderIndex}`
                          : undefined
                      }
                      autoComplete='off'
                      spellCheck={false}
                    />
                    {finderQuery && (
                      <button
                        type='button'
                        className='apex-admin-finder-clear'
                        aria-label='清空搜索'
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={clearFinder}
                      >
                        <X size={16} aria-hidden />
                      </button>
                    )}
                  </div>
                  <div
                    id='admin-finder-results'
                    className='apex-admin-finder-results'
                    role='listbox'
                    aria-label='管理项搜索结果'
                  >
                    {finderSearch.trim() ? (
                      finderHits.length === 0 ? (
                        <p className='apex-admin-finder-empty'>
                          没有找到「{finderSearch.trim()}」
                        </p>
                      ) : (
                        finderHits.map((hit, index) => {
                          const parts = splitAdminQuery(
                            hit.label,
                            finderSearch
                          );
                          return (
                            <button
                              type='button'
                              role='option'
                              id={`admin-finder-hit-${index}`}
                              aria-selected={index === finderIndex}
                              key={`${hit.kind}-${hit.key}-${hit.label}`}
                              className='apex-admin-finder-hit'
                              data-active={
                                index === finderIndex ? 'true' : undefined
                              }
                              onMouseEnter={() => setFinderIndex(index)}
                              onClick={() => chooseFinderHit(hit)}
                            >
                              <span>
                                {hit.kind === 'field' ? '具体项' : '配置页'}
                              </span>
                              <strong>
                                {parts ? (
                                  <>
                                    {parts.before}
                                    <mark>{parts.match}</mark>
                                    {parts.after}
                                  </>
                                ) : (
                                  hit.label
                                )}
                              </strong>
                              <small>
                                {hit.kind === 'field'
                                  ? `${hit.group} / ${hit.section}`
                                  : hit.group}
                              </small>
                            </button>
                          );
                        })
                      )
                    ) : (
                      <p className='apex-admin-finder-empty'>
                        可以搜配置页名称，也可以搜页面里的具体设置项
                      </p>
                    )}
                  </div>
                </div>
              </div>,
              document.body
            )}

          <div className='apex-admin-workspace'>
            <nav className='apex-admin-navigation' aria-label='管理设置导航'>
              <div className='apex-admin-navigation-desktop'>
                <p className='apex-admin-navigation-title'>配置导航</p>
                {navigationGroups.map((group, index) => (
                  <div className='apex-admin-nav-group' key={group.title}>
                    <h2 id={'admin-group-' + index}>
                      <button
                        className='admin-fold'
                        type='button'
                        aria-expanded={!folded.includes(group.title)}
                        aria-controls={'admin-items-' + index}
                        onClick={() =>
                          setFolded((prev) =>
                            prev.includes(group.title)
                              ? prev.filter((title) => title !== group.title)
                              : [...prev, group.title]
                          )
                        }
                      >
                        {group.title}
                        <ChevronDown size={14} aria-hidden='true' />
                      </button>
                    </h2>
                    <div
                      id={'admin-items-' + index}
                      hidden={folded.includes(group.title)}
                      role='group'
                      aria-labelledby={`admin-group-${index}`}
                    >
                      {group.items.map((item) => (
                        <button
                          type='button'
                          key={item.key}
                          onClick={() => selectSection(item.key)}
                          aria-current={
                            activeItem.key === item.key ? 'page' : undefined
                          }
                          aria-controls='admin-config-content'
                          className='apex-admin-nav-item'
                        >
                          {item.icon}
                          <span>{item.title}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className='apex-admin-navigation-mobile'>
                <label
                  htmlFor='admin-section-select'
                  className='apex-admin-mobile-select-label'
                >
                  设置分类
                </label>
                <div className='apex-admin-mobile-select-wrap'>
                  <span
                    className='apex-admin-mobile-select-icon'
                    aria-hidden='true'
                  >
                    {activeItem.icon}
                  </span>
                  <select
                    id='admin-section-select'
                    value={activeItem.key}
                    onChange={(event) => selectSection(event.target.value)}
                  >
                    {navigationGroups.map((group) => (
                      <optgroup key={group.title} label={group.title}>
                        {group.items.map((item) => (
                          <option key={item.key} value={item.key}>
                            {item.title}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <ChevronDown
                    size={16}
                    className='apex-admin-mobile-select-chevron'
                    aria-hidden='true'
                  />
                </div>
              </div>
            </nav>

            <section
              ref={contentScrollRef}
              id='admin-config-content'
              className='apex-admin-section'
              data-section={activeItem.key}
              aria-labelledby='admin-section-title'
            >
              <header
                key={`heading-${activeItem.key}`}
                className='apex-admin-section-heading ptv-fade-in'
              >
                <span className='apex-admin-section-icon' aria-hidden>
                  {activeItem.icon}
                </span>
                <div className='apex-admin-section-title'>
                  <span className='apex-admin-section-category'>
                    {activeGroup?.title}
                  </span>
                  <h2 id='admin-section-title'>{activeItem.title}</h2>
                </div>
                {draft.dirty && (
                  <div className='admin-pending'>
                    <span role='status'>有未保存的修改</span>
                    <button type='button' onClick={draft.requestDiscard}>
                      取消修改
                    </button>
                  </div>
                )}
              </header>
              {finderHint && (
                <p className='admin-message' role='status'>
                  {finderHint}
                </p>
              )}
              {activeKey === 'metadataConfig' &&
                !config.SiteConfig.TMDBApiKey && (
                  <p className='admin-message'>
                    尚未配置 TMDB API Key。使用 TMDB
                    推荐和影视资料前请先填写密钥。
                  </p>
                )}
              {activeKey === 'videoSource' &&
                (config.SourceConfig?.length ?? 0) > 50 && (
                  <p className='admin-message'>
                    视频源超过 50 个，建议检测并停用失效来源，减少搜索等待。
                  </p>
                )}
              <div
                key={activeItem.key + ':' + draft.revision}
                className='apex-admin-content ptv-fade-in'
              >
                {views[activeItem.key]()}
              </div>
            </section>
          </div>
        </div>
      </div>

      {draft.prompt}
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

      {/* 重置配置确认弹窗 */}
      {resetConfigPresence.mounted &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className={`${resetConfigPresence.closing ? 'ptv-scrim-out' : 'ptv-scrim-in'} ptv-modal-scrim apex-admin-overlay fixed inset-0 z-[10050] flex items-center justify-center p-4`}
            onClick={() => setShowResetConfigModal(false)}
          >
            <div
              role='dialog'
              aria-modal='true'
              aria-label='确认重置配置'
              className={`apex-admin-dialog-shell ptv-dialog ${resetConfigPresence.closing ? 'ptv-modal-out' : 'ptv-modal-in'} flex max-h-[calc(100dvh-2rem)] max-w-2xl w-full flex-col overflow-hidden`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className='flex min-h-0 flex-1 flex-col p-5 sm:p-6'>
                <div className='shrink-0 flex flex-wrap items-center justify-between gap-3 mb-4 sm:mb-6'>
                  <h3 className='text-xl font-semibold text-apex-text'>
                    确认重置配置
                  </h3>
                  <button
                    type='button'
                    onClick={() => setShowResetConfigModal(false)}
                    className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:bg-apex-soft hover:text-apex-text transition-colors'
                    aria-label='关闭'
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

                <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain mb-4 sm:mb-6'>
                  <div className='bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-800 rounded-xl p-4'>
                    <div className='flex items-center space-x-2 mb-2'>
                      <svg
                        className='w-5 h-5 text-yellow-600 dark:text-yellow-400'
                        fill='none'
                        stroke='currentColor'
                        viewBox='0 0 24 24'
                      >
                        <path
                          strokeLinecap='round'
                          strokeLinejoin='round'
                          strokeWidth={2}
                          d='M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z'
                        />
                      </svg>
                      <span className='text-sm font-semibold text-yellow-800 dark:text-yellow-300'>
                        危险操作警告
                      </span>
                    </div>
                    <p className='text-sm text-yellow-700 dark:text-yellow-400'>
                      此操作将重置用户封禁和管理员设置、自定义视频源，站点配置将重置为默认值，是否继续？
                    </p>
                  </div>
                </div>

                {/* 操作按钮 */}
                <div className='shrink-0 flex justify-end space-x-3'>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={() => setShowResetConfigModal(false)}
                  >
                    取消
                  </ApexButton>
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    pull={false}
                    onClick={() => {
                      void Promise.resolve(handleConfirmResetConfig()).catch(
                        () => {}
                      );
                    }}
                    disabled={isLoading('resetConfig')}
                    className={adminBtnTone.danger}
                  >
                    {isLoading('resetConfig') ? '重置中...' : '确认重置'}
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </PageLayout>
  );
}

export default function AdminPage() {
  return (
    <Suspense>
      <AdminPageClient />
    </Suspense>
  );
}
