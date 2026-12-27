'use client';

import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Clock3,
  Loader2,
  LogOut,
  Menu,
  QrCode,
  ShieldCheck,
  SlidersHorizontal,
  User,
  Wifi,
  Volume2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { clearAuthCookie, getAuthInfoFromBrowserCookie } from '@/lib/auth';
import {
  type TVPlayerUpDownAction,
  DEFAULT_TV_PLAYER_UP_DOWN_ACTION,
  loadTVPlayerUpDownAction,
  saveTVPlayerUpDownAction,
} from '@/lib/tv-preferences';

import TVLayout from '@/components/tv/TVLayout';
import { ApexButton } from '@/components/ui/ApexButton';

const LOCAL_REMOTE_URL_KEY = 'moontv_local_remote_url';

type MoonTVLocalRemoteBridge = {
  getRemoteUrl?: () => string;
};

declare global {
  interface Window {
    MoonTVLocalRemote?: MoonTVLocalRemoteBridge;
    __MOONTV_LOCAL_REMOTE_URL?: string;
  }
}

type AuthInfo = {
  username?: string;
  role?: 'owner' | 'admin' | 'user';
  timestamp?: number;
  refreshExpires?: number;
};

function getRoleText(role?: AuthInfo['role']) {
  switch (role) {
    case 'owner':
      return '站长';
    case 'admin':
      return '管理员';
    case 'user':
      return '用户';
    default:
      return '访客';
  }
}

function formatDateTime(value?: number) {
  if (!value) return '当前会话';
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(value));
  } catch {
    return '当前会话';
  }
}

export default function TVMePage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [authInfo, setAuthInfo] = useState<AuthInfo | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [confirmingLogout, setConfirmingLogout] = useState(false);
  const [error, setError] = useState('');
  const [localRemoteUrl, setLocalRemoteUrl] = useState('');
  const [upDownAction, setUpDownAction] = useState<TVPlayerUpDownAction>(
    DEFAULT_TV_PLAYER_UP_DOWN_ACTION
  );
  const wakeMenuButtonRef = useRef<HTMLButtonElement | null>(null);
  const volumeButtonRef = useRef<HTMLButtonElement | null>(null);
  const logoutButtonRef = useRef<HTMLButtonElement | null>(null);
  const cancelLogoutButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const auth = getAuthInfoFromBrowserCookie();
    setAuthInfo(auth);
    setUpDownAction(loadTVPlayerUpDownAction());
    setReady(true);
  }, []);

  useEffect(() => {
    const readLocalRemoteUrl = () => {
      const bridgeUrl = window.MoonTVLocalRemote?.getRemoteUrl?.() || '';
      setLocalRemoteUrl(
        bridgeUrl ||
        window.__MOONTV_LOCAL_REMOTE_URL ||
        localStorage.getItem(LOCAL_REMOTE_URL_KEY) ||
        ''
      );
    };

    const onLocalRemoteInfo = (event: Event) => {
      const detail = (event as CustomEvent<{ url?: string }>).detail;
      setLocalRemoteUrl(detail?.url || '');
    };

    readLocalRemoteUrl();
    window.addEventListener('moontv:local-remote-info', onLocalRemoteInfo);
    const timer = window.setInterval(readLocalRemoteUrl, 1500);

    return () => {
      window.removeEventListener('moontv:local-remote-info', onLocalRemoteInfo);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (ready && !authInfo) {
      router.replace('/tv/login?redirect=/tv/me');
    }
  }, [authInfo, ready, router]);

  const username = authInfo?.username || 'default';
  const roleText = getRoleText(authInfo?.role || 'user');
  const avatarText = useMemo(
    () => username.trim().charAt(0).toUpperCase() || 'D',
    [username]
  );

  const handleLogout = async () => {
    setLoggingOut(true);
    setError('');
    try {
      await fetch('/api/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
    } catch {
      setError('登出请求失败，已清理本地登录状态。');
    } finally {
      clearAuthCookie();
      router.replace('/tv/login');
    }
  };

  const handleUpDownActionChange = (action: TVPlayerUpDownAction) => {
    setUpDownAction(action);
    saveTVPlayerUpDownAction(action);
  };

  const handleUpDownActionKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;

    event.preventDefault();
    event.stopPropagation();

    const nextAction: TVPlayerUpDownAction =
      event.key === 'ArrowRight' ? 'volume' : 'wake-menu';
    handleUpDownActionChange(nextAction);
    window.requestAnimationFrame(() => {
      const target =
        nextAction === 'wake-menu'
          ? wakeMenuButtonRef.current
          : volumeButtonRef.current;
      target?.focus({ preventScroll: true });
    });
  };





  if (!ready || !authInfo) {
    return (
      <TVLayout>
        <section className='mx-auto max-w-5xl rounded-[42px] border border-white/10 bg-slate-950/75 p-12 text-center shadow-2xl shadow-black/60'>
          <Loader2 className='mx-auto h-16 w-16 animate-spin text-rose-400' />
          <h1 className='mt-6 text-5xl font-black'>正在读取登录信息</h1>
          <p className='mt-4 text-2xl text-slate-300'>
            请稍候，电视端会自动跳转。
          </p>
        </section>
      </TVLayout>
    );
  }

  return (
    <TVLayout>
      <section className='f1-tv-me-panel mx-auto max-w-6xl overflow-hidden rounded-[42px] border border-white/10 bg-slate-950/75 shadow-2xl shadow-black/60 backdrop-blur-xl'>
        <div className='relative p-10 md:p-12'>
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_18%_10%,var(--ptv-media-bg-alpha-25),transparent_34%),radial-gradient(circle_at_85%_0%,var(--ptv-media-bg-alpha-28),transparent_30%)]" />
          <div className='mb-5 flex flex-wrap items-center justify-between gap-3'>
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              pull={false}
              onClick={() => router.back()}
              icon={<ArrowLeft className='h-5 w-5' aria-hidden='true' />}
              iconPosition='start'
              className='tv-focusable f1-tv-me-back !h-auto rounded-2xl px-4 py-2.5 text-lg font-bold'
            >
              返回
            </ApexButton>
          </div>
          <div data-tv-focus-row='horizontal' className='f1-tv-me-shortcuts'>
            <ApexButton
              type='button'
              tone='surface'
              size='lg'
              pull={false}
              icon={<User aria-hidden='true' />}
              iconPosition='start'
              className='tv-focusable !h-auto w-full rounded-[10px]'
              onClick={() => document.getElementById('tv-account')?.scrollIntoView({ behavior: 'smooth' })}
            >
              我的账号
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='lg'
              pull={false}
              icon={<QrCode aria-hidden='true' />}
              iconPosition='start'
              className='tv-focusable !h-auto w-full rounded-[10px]'
              onClick={() => document.getElementById('tv-remote')?.scrollIntoView({ behavior: 'smooth' })}
            >
              手机遥控
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='lg'
              pull={false}
              icon={<SlidersHorizontal aria-hidden='true' />}
              iconPosition='start'
              className='tv-focusable !h-auto w-full rounded-[10px]'
              onClick={() => document.getElementById('tv-preferences')?.scrollIntoView({ behavior: 'smooth' })}
            >
              设置
            </ApexButton>
          </div>
          <div id='tv-account' className='relative grid gap-10 lg:grid-cols-[1fr_340px]'>
            <div>
              <div className="inline-flex items-center gap-3 rounded-full border border-apex-accent/30 bg-apex-selected/15 px-5 py-2 text-xl font-bold text-apex-accent-on-soft">
                <BadgeCheck className='h-6 w-6' />
                已登录电视端
              </div>
              <div className='mt-8 flex items-center gap-7'>
                <div className="flex h-28 w-28 shrink-0 items-center justify-center rounded-[32px] bg-gradient-to-br from-rose-500 to-apex-media-high text-6xl font-black text-white shadow-2xl shadow-rose-950/50">
                  {avatarText}
                </div>
                <div>
                  <h1 className='text-6xl font-black tracking-tight text-white md:text-7xl'>
                    {username}
                  </h1>
                  <p className='mt-3 text-2xl text-slate-300'>
                    欢迎回来，继续享受大屏观影。
                  </p>
                </div>
              </div>

              <div className='mt-10 grid gap-4 md:grid-cols-2'>
                <div className='rounded-xl border border-white/10 bg-white/[0.06] p-6'>
                  <div className='flex items-center gap-3 text-xl font-bold text-slate-300'>
                    <ShieldCheck className='h-6 w-6 text-rose-300' />
                    账号角色
                  </div>
                  <div className='mt-4 text-4xl font-black text-white'>
                    {roleText}
                  </div>
                </div>
                <div className='rounded-xl border border-white/10 bg-white/[0.06] p-6'>
                  <div className='flex items-center gap-3 text-xl font-bold text-slate-300'>
                    <Clock3 className="h-6 w-6 text-apex-accent-on-soft" />
                    登录时间
                  </div>
                  <div className='mt-4 text-3xl font-black text-white'>
                    {formatDateTime(authInfo.timestamp)}
                  </div>
                </div>
              </div>
            </div>

            <aside className='flex flex-col justify-between rounded-xl border border-white/10 bg-black/35 p-7'>
              <div>
                <div className='flex h-16 w-16 items-center justify-center rounded-xl bg-white/10'>
                  <User className='h-9 w-9 text-rose-300' />
                </div>
                <h2 className='mt-6 text-4xl font-black'>我的账号</h2>
                <p className='mt-4 text-xl leading-relaxed text-slate-300'>
                  当前设备已绑定该账号。登出后会清除电视端会话，并返回扫码登录页。
                </p>
              </div>

              <div className='mt-10'>
                {error && (
                  <p
                    role='alert'
                    className='mb-4 rounded-xl border border-apex-error/40 bg-apex-error/10 p-4 text-xl text-apex-error'
                  >
                    {error}
                  </p>
                )}
                {confirmingLogout ? (
                  <div className='space-y-3 rounded-xl border border-apex-error/40 bg-apex-error/10 p-4'>
                    <p className='text-base font-bold text-apex-text'>
                      确认退出当前账号并返回扫码登录页？
                    </p>
                    <div className='flex flex-col gap-2.5'>
                      <ApexButton
                        ref={cancelLogoutButtonRef}
                        type='button'
                        tone='surface'
                        size='md'
                        pull={false}
                        disabled={loggingOut}
                        onClick={() => {
                          setConfirmingLogout(false);
                          window.requestAnimationFrame(() =>
                            logoutButtonRef.current?.focus({ preventScroll: true })
                          );
                        }}
                        className='tv-focusable !h-auto w-full rounded-xl px-4 py-3 text-base font-bold'
                      >
                        取消
                      </ApexButton>
                      <ApexButton
                        type='button'
                        tone='primary'
                        size='md'
                        pull={false}
                        disabled={loggingOut}
                        onClick={handleLogout}
                        icon={
                          loggingOut ? (
                            <Loader2 className='h-5 w-5 animate-spin' aria-hidden='true' />
                          ) : (
                            <LogOut className='h-5 w-5' aria-hidden='true' />
                          )
                        }
                        iconPosition='start'
                        className='tv-focusable !h-auto w-full rounded-xl px-4 py-3 text-base font-black'
                      >
                        {loggingOut ? '登出中' : '确认登出'}
                      </ApexButton>
                    </div>
                  </div>
                ) : (
                  <ApexButton
                    ref={logoutButtonRef}
                    type='button'
                    tone='primary'
                    size='lg'
                    pull={false}
                    onClick={() => {
                      setConfirmingLogout(true);
                      window.requestAnimationFrame(() =>
                        cancelLogoutButtonRef.current?.focus({ preventScroll: true })
                      );
                    }}
                    disabled={loggingOut}
                    icon={<LogOut className='h-8 w-8' aria-hidden='true' />}
                    iconPosition='start'
                    className='tv-focusable !h-auto w-full rounded-xl px-7 py-5 text-3xl font-black'
                  >
                    登出
                  </ApexButton>
                )}
              </div>
            </aside>
          </div>

          <div id='tv-remote' className="relative mt-10 overflow-hidden rounded-xl border border-apex-line/20 bg-apex-selected/35 p-7">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_8%_0%,var(--ptv-media-bg-alpha-35),transparent_34%),radial-gradient(circle_at_95%_10%,var(--ptv-media-bg-alpha-22),transparent_28%)]" />
            <div className='relative flex flex-col gap-7 lg:flex-row lg:items-start lg:justify-between'>
              <div className='max-w-2xl'>
                <div className="inline-flex items-center gap-3 rounded-full border border-apex-line/25 bg-apex-selected/10 px-4 py-2 text-lg font-black text-apex-accent-on-soft">
                  <Wifi className='h-6 w-6' />
                  局域网直连
                </div>
                <h2 className='mt-5 flex items-center gap-3 text-4xl font-black tracking-tight text-white'>
                  <QrCode className="h-10 w-10 text-apex-accent-on-soft" />
                  手机扫码遥控
                </h2>
                <p className='mt-4 text-xl leading-relaxed text-slate-300'>
                  在同一 Wi‑Fi 下用手机扫描二维码或打开遥控地址。
                </p>

                {localRemoteUrl ? (
                  <div className='mt-6 rounded-xl border border-apex-line bg-apex-soft p-5'>
                    <div className="text-base font-bold text-apex-accent-on-soft">遥控地址</div>
                    <div className='mt-2 break-all font-mono text-lg font-black text-apex-text'>
                      {localRemoteUrl}
                    </div>
                  </div>
                ) : (
                  <div className='mt-6 rounded-xl border border-apex-warning/35 bg-apex-warning/10 p-5 text-lg leading-relaxed text-apex-warning'>
                    当前页面未检测到 APK 内置局域网遥控服务。请使用新版 APK 打开电视端。
                  </div>
                )}
              </div>

              {localRemoteUrl && (
                <div
                  tabIndex={0}
                  role='img'
                  aria-label='局域网遥控地址二维码，手机扫码打开遥控器'
                  className='tv-focusable tv-focusable-light f1-tv-remote-qr shrink-0 rounded-xl border border-white/15 bg-white p-5 shadow-2xl shadow-black/40 outline-none'
                >
                  <img
                    src={`/api/auth/qr/image?data=${encodeURIComponent(localRemoteUrl)}`}
                    alt='局域网遥控地址二维码'
                    className='pointer-events-none h-52 w-52 max-w-full rounded-xl sm:h-64 sm:w-64'
                    draggable={false}
                  />
                  <div className='mt-3 text-center text-base font-black text-slate-950'>
                    手机扫码打开遥控器
                  </div>
                </div>
              )}
            </div>
          </div>

          <div id='tv-preferences' className='relative mt-10 rounded-xl border border-white/10 bg-black/35 p-7'>
            <div className='flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between'>
              <div className='max-w-2xl'>
                <div className='flex items-center gap-3 text-3xl font-black text-white'>
                  <SlidersHorizontal className='h-9 w-9 text-rose-300' />
                  偏好设置
                </div>
                <p className='mt-3 text-xl leading-relaxed text-slate-300'>
                  这些设置保存在当前电视设备上。
                </p>
              </div>

              <div className='w-full rounded-xl border border-white/10 bg-white/[0.06] p-6 lg:max-w-[560px]'>
                <div className='flex items-start justify-between gap-5'>
                  <div>
                    <h3 className='text-2xl font-black text-white'>
                      播放页上下键功能
                    </h3>
                    <p className='mt-2 text-lg leading-relaxed text-slate-300'>
                      播放页遥控器 ↑ / ↓ 键执行的操作。
                    </p>
                  </div>
                  <div className='shrink-0 rounded-xl bg-apex-selected px-4 py-2 text-lg font-black text-apex-accent'>
                    {upDownAction === 'wake-menu' ? '唤醒菜单' : '音量控制'}
                  </div>
                </div>

                <div
                  data-tv-preference-up-down-action
                  onKeyDownCapture={handleUpDownActionKeyDown}
                  className='mt-5 grid gap-3 sm:grid-cols-2'
                >
                  <ApexButton
                    ref={wakeMenuButtonRef}
                    type='button'
                    tone='surface'
                    size='lg'
                    pull={false}
                    onClick={() => handleUpDownActionChange('wake-menu')}
                    data-selected={upDownAction === 'wake-menu'}
                    aria-pressed={upDownAction === 'wake-menu'}
                    className={`tv-focusable !h-auto w-full gap-2.5 rounded-2xl px-5 py-4 text-xl font-black outline-none ${
                      upDownAction === 'wake-menu'
                        ? 'bg-apex-selected text-apex-accent'
                        : ''
                    }`}
                  >
                    <Menu className='h-6 w-6 shrink-0' aria-hidden='true' />
                    <span>唤醒菜单</span>
                    {upDownAction === 'wake-menu' && (
                      <Check className='h-5 w-5 shrink-0' aria-hidden='true' />
                    )}
                  </ApexButton>
                  <ApexButton
                    ref={volumeButtonRef}
                    type='button'
                    tone='surface'
                    size='lg'
                    pull={false}
                    onClick={() => handleUpDownActionChange('volume')}
                    data-selected={upDownAction === 'volume'}
                    aria-pressed={upDownAction === 'volume'}
                    className={`tv-focusable !h-auto w-full gap-2.5 rounded-2xl px-5 py-4 text-xl font-black outline-none ${
                      upDownAction === 'volume'
                        ? 'bg-apex-selected text-apex-accent'
                        : ''
                    }`}
                  >
                    <Volume2 className='h-6 w-6 shrink-0' aria-hidden='true' />
                    <span>音量控制</span>
                    {upDownAction === 'volume' && (
                      <Check className='h-5 w-5 shrink-0' aria-hidden='true' />
                    )}
                  </ApexButton>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </TVLayout>
  );
}
