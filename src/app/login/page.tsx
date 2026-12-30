'use client';

import { AlertCircle, Eye, EyeOff, Lock, Send, User } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import { formatAppError, readJsonResponse,reportAppError } from '@/lib/app-error';
import { motionDuration } from '@/lib/motion';

import AppVersion from '@/components/AppVersion';
/* eslint-disable @typescript-eslint/no-explicit-any */
import AuthBrandPanel, {
  AuthAmbientStage,
  AuthBrandLockup,
} from '@/components/AuthBrandPanel';
import { GlassActionButton } from '@/components/liquid-glass';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { useSite } from '@/components/SiteProvider';
import { ThemeToggle } from '@/components/ThemeToggle';
import TurnstileWidget, { type TurnstileWidgetHandle } from '@/components/TurnstileWidget';
import { ApexButton } from '@/components/ui/ApexButton';

const SWEEP_LIGHT_COLORS = ['#004099', '#0071e3', '#4da3ff', '#cfe6ff'] as const;
const SWEEP_DARK_COLORS = ['#991b2e', '#ff6363', '#ff9b9b', '#ffd6d6'] as const;

// 根据按钮文本识别OIDC提供商并返回对应的图标
function getOIDCProviderIcon(buttonText: string) {
  const text = buttonText.toLowerCase();

  const providers = [
    { keywords: ['linuxdo'], icon: '/icons/linuxdo.png', alt: 'LinuxDo' },
    { keywords: ['github'], icon: '/icons/github.png', alt: 'GitHub' },
    { keywords: ['google'], icon: '/icons/google.png', alt: 'Google' },
    { keywords: ['microsoft', 'azure', 'entra'], icon: '/icons/microsoft.png', alt: 'Microsoft' },
    { keywords: ['gitlab'], icon: '/icons/gitlab.png', alt: 'GitLab' },
  ];

  for (const provider of providers) {
    if (provider.keywords.some(keyword => text.includes(keyword))) {
      return <img src={provider.icon} alt={provider.alt} className='w-4 h-4' />;
    }
  }

  // 默认图标
  return (
    <svg className='w-4 h-4' fill='currentColor' viewBox='0 0 20 20' aria-hidden='true'>
      <path fillRule='evenodd' d='M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z' clipRule='evenodd' />
    </svg>
  );
}
function LoginPageClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorSeq, setErrorSeq] = useState(0);
  const [shaking, setShaking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shouldAskUsername, setShouldAskUsername] = useState(false);
  const [rememberUsername, setRememberUsername] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [siteConfig, setSiteConfig] = useState<any>(null);
  const turnstileRef = useRef<TurnstileWidgetHandle>(null);
  const [backgroundImage, setBackgroundImage] = useState<string>('');
  const [telegramLoginEnabled, setTelegramLoginEnabled] = useState(false);
  const [telegramLoginLoading, setTelegramLoginLoading] = useState(false);
  const [telegramLoginHint, setTelegramLoginHint] = useState<string | null>(null);
  const [isDarkTheme, setIsDarkTheme] = useState(false);
  const redirectRef = useRef('/');
  const handledInClickRef = useRef(false);

  const { siteName } = useSite();

  useEffect(() => {
    redirectRef.current = searchParams.get('redirect') || '/';
  }, [searchParams]);

  useEffect(() => {
    const root = document.documentElement;
    const syncTheme = () => setIsDarkTheme(root.classList.contains('dark'));
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const triggerError = (message: string) => {
    setError(message);
    setErrorSeq((seq) => seq + 1);
  };

  useEffect(() => {
    if (errorSeq === 0) return;
    const duration = motionDuration(240);
    if (duration <= 0) {
      setShaking(false);
      return;
    }
    setShaking(false);
    const frameId = window.requestAnimationFrame(() => setShaking(true));
    const timerId = window.setTimeout(() => setShaking(false), duration);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(timerId);
    };
  }, [errorSeq]);

  // 处理URL中的error参数
  useEffect(() => {
    const errorParam = searchParams.get('error');
    if (errorParam) {
      setError(decodeURIComponent(errorParam));
    }
  }, [searchParams]);

  // 在客户端挂载后设置配置
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const runtimeConfig = (window as any).RUNTIME_CONFIG;
      const storageType = runtimeConfig?.STORAGE_TYPE;
      const shouldAsk = storageType && storageType !== 'localstorage';
      setShouldAskUsername(shouldAsk);

      // 设置背景图（支持多张随机选择）
      const loginBg = runtimeConfig?.LOGIN_BACKGROUND_IMAGE;
      if (loginBg) {
        const urls = loginBg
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
      setSiteConfig({
        LoginRequireTurnstile: runtimeConfig?.LOGIN_REQUIRE_TURNSTILE || false,
        TurnstileSiteKey: runtimeConfig?.TURNSTILE_SITE_KEY || '',
        EnableRegistration: runtimeConfig?.ENABLE_REGISTRATION || false,
        EnableOIDCLogin: runtimeConfig?.ENABLE_OIDC_LOGIN || false,
        OIDCButtonText: runtimeConfig?.OIDC_BUTTON_TEXT || '',
      });
      setTelegramLoginEnabled(Boolean(runtimeConfig?.ENABLE_TELEGRAM_LOGIN));

      // 从 localStorage 读取记住的用户名，并清理历史遗留的明文密码字段
      const rememberedCredentials = localStorage.getItem('rememberedCredentials');
      if (rememberedCredentials) {
        try {
          const credentials = JSON.parse(rememberedCredentials);
          const savedUsername =
            typeof credentials?.username === 'string'
              ? credentials.username.trim()
              : '';
          if (savedUsername) {
            if (shouldAsk) {
              setUsername(savedUsername);
              setRememberUsername(true);
            }
            if ('password' in credentials) {
              localStorage.setItem(
                'rememberedCredentials',
                JSON.stringify({ username: savedUsername })
              );
            }
          } else {
            // 清除仅含历史明文密码或无效的数据
            localStorage.removeItem('rememberedCredentials');
          }
        } catch {
          // 清除无效的数据
          localStorage.removeItem('rememberedCredentials');
        }
      }
    }
  }, []);

  const handleLoginAction = async () => {
    handledInClickRef.current = true;
    queueMicrotask(() => {
      handledInClickRef.current = false;
    });
    setError(null);

    if (!password || (shouldAskUsername && !username)) {
      throw new Error('请填写完整的登录信息');
    }

    // 检查Turnstile验证
    if (siteConfig?.LoginRequireTurnstile && !turnstileToken) {
      triggerError('请完成人机验证');
      throw new Error('请完成人机验证');
    }

    let handledHttpError = false;
    try {
      setLoading(true);
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password,
          ...(shouldAskUsername ? { username } : {}),
          ...(siteConfig?.LoginRequireTurnstile ? { turnstileToken } : {}),
        }),
      });

      if (res.ok) {
        // 仅在启用记住用户名时持久化用户名，永不在 localStorage 保存明文密码
        if (rememberUsername && shouldAskUsername && username.trim()) {
          localStorage.setItem(
            'rememberedCredentials',
            JSON.stringify({ username: username.trim() })
          );
        } else {
          localStorage.removeItem('rememberedCredentials');
        }

        redirectRef.current = searchParams.get('redirect') || '/';
        return;
      }

      handledHttpError = true;
      // 登录失败，重置Turnstile
      if (siteConfig?.LoginRequireTurnstile) {
        turnstileRef.current?.reset();
        setTurnstileToken(null);
      }

      let message = '服务器错误';
      if (res.status === 401) {
        message = shouldAskUsername ? '用户名或密码错误' : '密码错误';
      } else {
        const data = await readJsonResponse<any>(res, "账户登录");
        message = formatAppError(data.error ?? '服务器错误', "账户登录");
      }
      triggerError(message);
      throw new Error(message);
    } catch (error) {
      if (handledHttpError) {
        throw error;
      }
      // 网络错误，重置Turnstile
      if (siteConfig?.LoginRequireTurnstile) {
        turnstileRef.current?.reset();
        setTurnstileToken(null);
      }
      const formatted = formatAppError(reportAppError(error, '账户请求'), '账户请求');
      triggerError(formatted);
      throw new Error(formatted);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (handledInClickRef.current) return;
    e.currentTarget.querySelector<HTMLButtonElement>('[data-login-submit]')?.click();
  };

  const handleTelegramLogin = async () => {
    setError(null);
    setTelegramLoginHint(null);

    try {
      setTelegramLoginLoading(true);
      const createRes = await fetch('/api/telegram/login/create', { method: 'POST' });
      const createData = await readJsonResponse<any>(createRes, "账户登录");
      if (!createRes.ok) {
        if (createData.config) {
          // eslint-disable-next-line no-console
          console.warn('Telegram 登录配置不可用:', createData.config, createRes.status);
        }
        triggerError('Telegram 登录暂不可用，请联系管理员检查机器人配置');
        setTelegramLoginLoading(false);
        return;
      }

      setTelegramLoginHint('请在 Telegram 中确认登录');
      window.open(createData.deepLink, '_blank', 'noopener,noreferrer');

      const startedAt = Date.now();
      const timer = window.setInterval(async () => {
        if (Date.now() - startedAt > 5 * 60 * 1000) {
          window.clearInterval(timer);
          setTelegramLoginLoading(false);
          setTelegramLoginHint(null);
          triggerError('Telegram 登录已超时，请重试');
          return;
        }

        const statusRes = await fetch(`/api/telegram/login/status?token=${encodeURIComponent(createData.token)}`);
        const statusData = await readJsonResponse<any>(statusRes, "账户登录");
        if (statusData.status === 'confirmed') {
          window.clearInterval(timer);
          const redirect = searchParams.get('redirect') || '/';
          window.location.replace(redirect);
        } else if (statusData.status === 'denied') {
          window.clearInterval(timer);
          setTelegramLoginLoading(false);
          setTelegramLoginHint(null);
          triggerError('已拒绝 Telegram 登录');
        } else if (statusData.status === 'expired') {
          window.clearInterval(timer);
          setTelegramLoginLoading(false);
          setTelegramLoginHint(null);
          triggerError('Telegram 登录已过期');
        }
      }, 2000);
    } catch (error) {
      triggerError(formatAppError(reportAppError(error, 'Telegram 登录'), 'Telegram 登录'));
      setTelegramLoginLoading(false);
      setTelegramLoginHint(null);
    }
  };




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
        <ThemeToggle size='md' />
      </div>
      <AuthBrandPanel />
      <div className='ptv-auth-panel ptv-login-panel z-10 w-full max-w-md'>
        {siteConfig?.EnableRegistration && shouldAskUsername && (
          <nav className='f1-auth-tabs' aria-label='账户入口'>
            <span aria-current='page'>登录</span>
            <button type='button' onClick={() => router.push('/register')}>注册</button>
          </nav>
        )}
        <div className='ptv-login-brand'>
          <div className='f1-auth-mobile-lockup'>
            <AuthBrandLockup />
          </div>
          <h1>欢迎回来</h1>
          <p className='ptv-login-subtitle'>登录 {siteName}，查看收藏和观看记录</p>
        </div>
        <form onSubmit={handleSubmit} className='ptv-login-form'>
          {shouldAskUsername && (
            <div className='ptv-field'>
              <label htmlFor='username' className='ptv-field-label'>
                <span>01</span>用户名
              </label>
              <div
                className={shaking ? 'ptv-field-control f1-shake' : 'ptv-field-control'}
                data-invalid={error ? 'true' : undefined}
              >
                <User aria-hidden='true' />
                <input
                  id='username'
                  name='username'
                  type='text'
                  autoComplete='username'
                  placeholder='输入用户名'
                  aria-invalid={error ? true : undefined}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
            </div>
          )}

          <div className='ptv-field'>
            <label htmlFor='password' className='ptv-field-label'>
              <span>{shouldAskUsername ? '02' : '01'}</span>密码
            </label>
            <div
              className={shaking ? 'ptv-field-control f1-shake' : 'ptv-field-control'}
              data-invalid={error ? 'true' : undefined}
            >
              <Lock aria-hidden='true' />
              <input
                id='password'
                name='password'
                type={showPassword ? 'text' : 'password'}
                autoComplete='current-password'
                placeholder='输入访问密码'
                aria-invalid={error ? true : undefined}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type='button'
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
                aria-pressed={showPassword}
                className='ptv-field-toggle'
                onClick={() => setShowPassword(!showPassword)}
              >
                {showPassword ? (
                  <EyeOff className='h-[18px] w-[18px]' aria-hidden='true' />
                ) : (
                  <Eye className='h-[18px] w-[18px]' aria-hidden='true' />
                )}
              </button>
            </div>
          </div>

          {/* Cloudflare Turnstile */}
          {siteConfig?.LoginRequireTurnstile && (
            <TurnstileWidget
              ref={turnstileRef}
              siteKey={siteConfig.TurnstileSiteKey || ''}
              onToken={setTurnstileToken}
            />
          )}

          {error && (
            <p
              key={errorSeq}
              role='alert'
              className={errorSeq > 0 ? 'ptv-login-error f1-shake' : 'ptv-login-error ptv-content-in'}
            >
              <AlertCircle className='mt-0.5 h-4 w-4 shrink-0' aria-hidden='true' />
              <span>{error}</span>
            </p>
          )}

          {/* 记住用户名开关（密码交由浏览器密码管理器自动填充） */}
          {shouldAskUsername && (
            <div className='py-1'>
              <Switch
                checked={rememberUsername}
                onChange={setRememberUsername}
                label='记住用户名'
                size='sm'
                name='remember-username'
              />
            </div>
          )}

          {/* 登录按钮 */}
          <GlassActionButton
            type='submit'
            data-login-submit=''
            material='tinted'
            size='lg'
            className='w-full justify-center bg-apex-action text-apex-action-ink'
            pendingLabel='登录中…'
            successLabel='登录成功'
            disabled={
              !password || loading || (shouldAskUsername && !username) ||
              (siteConfig?.LoginRequireTurnstile && !turnstileToken)
            }
            onAction={handleLoginAction}
            sweep={{
              change: () => window.location.replace(redirectRef.current),
              from: 'bottom',
              colors: isDarkTheme ? SWEEP_DARK_COLORS : SWEEP_LIGHT_COLORS,
            }}
          >
            登录
          </GlassActionButton>

        </form>

        {/* 第三方登录区域 */}
        {shouldAskUsername && (telegramLoginEnabled || siteConfig?.EnableOIDCLogin) && (
          <div>
            <div className='ptv-login-divider'>或</div>
            <div className='space-y-3'>
              {/* Telegram登录按钮 */}
              {telegramLoginEnabled && (
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  className='w-full justify-center'
                  disabled={telegramLoginLoading}
                  icon={<Send aria-hidden='true' />}
                  iconPosition='start'
                  onClick={handleTelegramLogin}
                >
                  {telegramLoginLoading ? '等待 Telegram 确认...' : '使用 Telegram 登录'}
                </ApexButton>
              )}
              {telegramLoginHint && (
                <p className='ptv-login-subtitle text-center'>
                  {telegramLoginHint}
                </p>
              )}
              {/* OIDC登录按钮 */}
              {siteConfig?.EnableOIDCLogin && (
                <ApexButton
                  type='button'
                  tone='surface'
                  size='md'
                  className='w-full justify-center'
                  icon={getOIDCProviderIcon(siteConfig?.OIDCButtonText || '')}
                  iconPosition='start'
                  onClick={() => {
                    window.location.href = '/api/auth/oidc/login';
                  }}
                >
                  {siteConfig?.OIDCButtonText || '使用OIDC登录'}
                </ApexButton>
              )}
            </div>
          </div>
        )}
        <footer className='ptv-login-version'>
          <AppVersion />
        </footer>
      </div>

    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className='ptv-auth min-h-[100dvh] flex items-center justify-center px-4 text-sm text-apex-muted'>
          加载中...
        </div>
      }
    >
      <LoginPageClient />
    </Suspense>
  );
}
