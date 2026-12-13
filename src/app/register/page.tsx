'use client';

import { reportAppError, formatAppError, readJsonResponse } from '@/lib/app-error';
/* eslint-disable @typescript-eslint/no-explicit-any */



import AuthBrandPanel, {
  AuthAmbientStage,
  AuthBrandLockup,
} from '@/components/AuthBrandPanel';

import { CheckCircle, Eye, EyeOff, Lock,Send, User } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';


import { GlassActionButton, GlassButton } from '@/components/liquid-glass';
import { useSite } from '@/components/SiteProvider';
import { ThemeToggle } from '@/components/ThemeToggle';
import TurnstileWidget, { type TurnstileWidgetHandle } from '@/components/TurnstileWidget';


function RegisterPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [siteConfig, setSiteConfig] = useState<any>(null);
  const turnstileRef = useRef<TurnstileWidgetHandle>(null);
  const [backgroundImage, setBackgroundImage] = useState<string>('');
  const [registerSuccess, setRegisterSuccess] = useState(false);
  const [telegramBind, setTelegramBind] = useState<{ code: string; deepLink?: string } | null>(null);
  const handledInClickRef = useRef(false);

  const { siteName } = useSite();

  // 在客户端挂载后设置配置
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const runtimeConfig = (window as any).RUNTIME_CONFIG;

      // 设置背景图（支持多张随机选择）
      const registerBg = runtimeConfig?.REGISTER_BACKGROUND_IMAGE;
      if (registerBg) {
        const urls = registerBg
          .split('\n')
          .map((url: string) => url.trim())
          .filter((url: string) => url !== '');

        if (urls.length > 0) {
          // 随机选择一张背景图
          const randomIndex = Math.floor(Math.random() * urls.length);
          setBackgroundImage(urls[randomIndex]);
        }
      }

      // 设置站点配置
      const config = {
        EnableRegistration: runtimeConfig?.ENABLE_REGISTRATION || false,
        RequireRegistrationInviteCode: runtimeConfig?.REQUIRE_REGISTRATION_INVITE_CODE || false,
        RegistrationRequireTurnstile: runtimeConfig?.REGISTRATION_REQUIRE_TURNSTILE || false,
        TurnstileSiteKey: runtimeConfig?.TURNSTILE_SITE_KEY || '',
      };
      setSiteConfig(config);

      // 如果未开启注册，重定向到登录页
      if (!config.EnableRegistration) {
        router.replace('/login');
      }
    }
  }, [router]);

  const handleRegisterAction = async () => {
    handledInClickRef.current = true;
    queueMicrotask(() => {
      handledInClickRef.current = false;
    });
    setError(null);

    if (!username || !password || !confirmPassword) {
      setError('请填写所有字段');
      throw new Error('请填写所有字段');
    }

    if (siteConfig?.RequireRegistrationInviteCode && !inviteCode.trim()) {
      setError('请输入邀请码');
      throw new Error('请输入邀请码');
    }

    if (password !== confirmPassword) {
      setError('两次输入的密码不一致');
      throw new Error('两次输入的密码不一致');
    }

    if (password.length < 6) {
      setError('密码长度至少为6位');
      throw new Error('密码长度至少为6位');
    }

    // 检查Turnstile验证
    if (siteConfig?.RegistrationRequireTurnstile && !turnstileToken) {
      setError('请完成人机验证');
      throw new Error('请完成人机验证');
    }

    let handledHttpError = false;
    try {
      setLoading(true);
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username,
          password,
          inviteCode: siteConfig?.RequireRegistrationInviteCode ? inviteCode.trim() : undefined,
          turnstileToken: siteConfig?.RegistrationRequireTurnstile ? turnstileToken : undefined,
        }),
      });

      if (res.ok) {
        const data = await readJsonResponse<any>(res, "账户注册");
        if (data.telegramBind?.code) {
          setTelegramBind({
            code: data.telegramBind.code,
            deepLink: data.telegramBind.deepLink || '',
          });
          setRegisterSuccess(true);
          return;
        }

        // 注册成功，跳转到登录页
        const redirect = searchParams.get('redirect') || '/login';
        router.replace(redirect);
        return;
      }

      handledHttpError = true;
      // 注册失败，重置Turnstile
      if (siteConfig?.RegistrationRequireTurnstile) {
        turnstileRef.current?.reset();
        setTurnstileToken(null);
      }

      let message = '服务器错误';
      if (res.status === 400) {
        const data = await readJsonResponse<any>(res, "账户注册");
        message = formatAppError(data.error || '注册失败', "账户注册");
      } else if (res.status === 409) {
        message = '用户名已存在';
      } else {
        const data = await readJsonResponse<any>(res, "账户注册");
        message = formatAppError(data.error ?? '服务器错误', "账户注册");
      }
      setError(message);
      throw new Error(message);
    } catch (error) {
      if (handledHttpError) {
        throw error;
      }
      // 网络错误，重置Turnstile
      if (siteConfig?.RegistrationRequireTurnstile) {
        turnstileRef.current?.reset();
        setTurnstileToken(null);
      }
      const formatted = formatAppError(reportAppError(error, '账户请求'), '账户请求');
      setError(formatted);
      throw new Error(formatted);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (handledInClickRef.current) return;
    e.currentTarget.querySelector<HTMLButtonElement>('[data-register-submit]')?.click();
  };

  // 如果配置未加载或未开启注册，显示加载中
  if (!siteConfig) {
    return (
      <div className='relative min-h-screen flex items-center justify-center px-4'>
        <div className='text-gray-500 dark:text-gray-400'>加载中...</div>
      </div>
    );
  }

  return (
    <div
      className='ptv-auth f1-auth-split relative min-h-screen min-h-[100dvh] flex flex-col items-center justify-center px-4 py-16'
      style={backgroundImage ? {
        backgroundImage: `url(${backgroundImage})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat'
      } : undefined}
      data-has-bg={backgroundImage ? 'true' : undefined}
    >
      <AuthAmbientStage />
      <div className='f1-auth-theme-toggle absolute top-4 right-4 z-20'>
        <ThemeToggle />
      </div>
      <AuthBrandPanel />
      <div className='ptv-auth-panel ptv-login-panel relative z-10 w-full max-w-md rounded-3xl p-10'>
        <nav className='f1-auth-tabs' aria-label='账户入口'>
          <button type='button' onClick={() => router.push('/login')}>登录</button>
          <span aria-current='page'>注册</span>
        </nav>
        <div className='ptv-login-brand'>
          <div className='f1-auth-mobile-lockup'>
            <AuthBrandLockup />
          </div>
          <h1>创建新账号</h1>
          <p className='ptv-login-subtitle'>加入 {siteName}，开启多端同步观影</p>
        </div>
        {registerSuccess ? (
          <div className='space-y-5'>
            <div className='rounded-2xl border border-green-200 bg-green-50 p-4 text-green-800 dark:border-green-800 dark:bg-green-900/30 dark:text-green-200'>
              <div className='mb-2 flex items-center gap-2 font-semibold'>
                <CheckCircle className='h-5 w-5' />
                注册成功
              </div>
              <p className='text-sm'>账号已创建。你可以现在绑定 Telegram，用于接收通知和后续快捷登录。</p>
            </div>

            {telegramBind && (
              <div className='rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sky-900 dark:border-sky-800 dark:bg-sky-900/30 dark:text-sky-100'>
                <div className='mb-3 flex items-center gap-2 font-semibold'>
                  <Send className='h-5 w-5' />
                  Telegram 绑定
                </div>
                <p className='text-sm'>在 Bot 中发送：</p>
                <div className='my-3 rounded-lg bg-white/80 px-3 py-2 font-mono text-lg font-bold tracking-widest dark:bg-zinc-900/70'>
                  /bind {telegramBind.code}
                </div>
                {telegramBind.deepLink && (
                  <button
                    type='button'
                    onClick={() => window.open(telegramBind.deepLink, '_blank', 'noopener,noreferrer')}
                    className='mb-3 inline-flex w-full items-center justify-center rounded-lg bg-sky-600 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-700'
                  >
                    打开 Telegram
                  </button>
                )}
                <p className='text-xs opacity-80'>绑定码 10 分钟内有效，也可稍后登录后在通知设置中重新生成。</p>
              </div>
            )}

            <GlassButton
              material='tinted'
              size='lg'
              className='w-full bg-apex-action text-apex-action-ink'
              onClick={() => router.replace(searchParams.get('redirect') || '/login')}
            >
              前往登录
            </GlassButton>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className='space-y-6'>
          <div>
            <label htmlFor='username' className='sr-only'>
              用户名
            </label>
            <div className='relative'>
              <div className='absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none'>
                <User className='h-5 w-5 text-gray-400 dark:text-gray-500' />
              </div>
              <input
                id='username'
                type='text'
                autoComplete='username'
                className="block w-full rounded-lg border-0 py-3 pl-10 pr-4 text-gray-900 dark:text-gray-100 shadow-sm ring-1 ring-white/60 dark:ring-white/20 placeholder:text-gray-500 dark:placeholder:text-gray-400 focus:ring-2 focus:ring-apex-accent focus:outline-none sm:text-base bg-white/60 dark:bg-zinc-800/60"
                placeholder='输入用户名'
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label htmlFor='password' className='sr-only'>
              密码
            </label>
            <div className='relative'>
              <div className='absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none'>
                <Lock className='h-5 w-5 text-gray-400 dark:text-gray-500' />
              </div>
              <input
                id='password'
                type={showPassword ? 'text' : 'password'}
                autoComplete='new-password'
                className="block w-full rounded-lg border-0 py-3 pl-10 pr-12 text-gray-900 dark:text-gray-100 shadow-sm ring-1 ring-white/60 dark:ring-white/20 placeholder:text-gray-500 dark:placeholder:text-gray-400 focus:ring-2 focus:ring-apex-accent focus:outline-none sm:text-base bg-white/60 dark:bg-zinc-800/60"
                placeholder='输入密码（至少6位）'
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type='button'
                className='absolute inset-y-0 right-0 flex items-center pr-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? (
                  <EyeOff className='h-5 w-5' />
                ) : (
                  <Eye className='h-5 w-5' />
                )}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor='confirmPassword' className='sr-only'>
              确认密码
            </label>
            <div className='relative'>
              <div className='absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none'>
                <Lock className='h-5 w-5 text-gray-400 dark:text-gray-500' />
              </div>
              <input
                id='confirmPassword'
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete='new-password'
                className="block w-full rounded-lg border-0 py-3 pl-10 pr-12 text-gray-900 dark:text-gray-100 shadow-sm ring-1 ring-white/60 dark:ring-white/20 placeholder:text-gray-500 dark:placeholder:text-gray-400 focus:ring-2 focus:ring-apex-accent focus:outline-none sm:text-base bg-white/60 dark:bg-zinc-800/60"
                placeholder='再次输入密码'
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <button
                type='button'
                className='absolute inset-y-0 right-0 flex items-center pr-3 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              >
                {showConfirmPassword ? (
                  <EyeOff className='h-5 w-5' />
                ) : (
                  <Eye className='h-5 w-5' />
                )}
              </button>
            </div>
          </div>

          {siteConfig?.RequireRegistrationInviteCode && (
            <div>
              <label htmlFor='inviteCode' className='sr-only'>
                邀请码
              </label>
              <div className='relative'>
                <div className='absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none'>
                  <User className='h-5 w-5 text-gray-400 dark:text-gray-500' />
                </div>
                <input
                  id='inviteCode'
                  type='text'
                  className="block w-full rounded-lg border-0 py-3 pl-10 pr-4 text-gray-900 dark:text-gray-100 shadow-sm ring-1 ring-white/60 dark:ring-white/20 placeholder:text-gray-500 dark:placeholder:text-gray-400 focus:ring-2 focus:ring-apex-accent focus:outline-none sm:text-base bg-white/60 dark:bg-zinc-800/60"
                  placeholder='输入邀请码'
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* Cloudflare Turnstile */}
          {siteConfig?.RegistrationRequireTurnstile && (
            <TurnstileWidget
              ref={turnstileRef}
              siteKey={siteConfig.TurnstileSiteKey || ''}
              onToken={setTurnstileToken}
            />
          )}

          {error && (
            <p className='ptv-content-in text-sm text-red-600 dark:text-red-400'>{error}</p>
          )}

          {/* 注册按钮 */}
          <GlassActionButton
            type='submit'
            data-register-submit=''
            material='tinted'
            size='lg'
            className='w-full justify-center bg-apex-action text-apex-action-ink'
            pendingLabel='注册中…'
            successLabel='注册成功'
            disabled={
              !username || !password || !confirmPassword || loading ||
              (siteConfig?.RequireRegistrationInviteCode && !inviteCode.trim()) ||
              (siteConfig?.RegistrationRequireTurnstile && !turnstileToken)
            }
            onAction={handleRegisterAction}
          >
            注册
          </GlassActionButton>

          {/* 返回登录链接 */}
        </form>
        )}
      </div>

    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <RegisterPageClient />
    </Suspense>
  );
}
