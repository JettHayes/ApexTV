'use client';

import AppVersion from '@/components/AppVersion';
import { reportAppError, formatAppError, readJsonResponse } from '@/lib/app-error';
import { motionDuration } from '@/lib/motion';
/* eslint-disable @typescript-eslint/no-explicit-any */



import AuthBrandPanel from '@/components/AuthBrandPanel';

import { AlertCircle, ArrowRight, Eye, EyeOff, Lock,Send, User } from 'lucide-react';
import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';


import { useSite } from '@/components/SiteProvider';
import { ThemeToggle } from '@/components/ThemeToggle';
import TurnstileWidget, { type TurnstileWidgetHandle } from '@/components/TurnstileWidget';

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
      return <img src={provider.icon} alt={provider.alt} className='w-5 h-5' />;
    }
  }

  // 默认图标
  return (
    <svg className='w-5 h-5' fill='currentColor' viewBox='0 0 20 20'>
      <path fillRule='evenodd' d='M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z' clipRule='evenodd' />
    </svg>
  );
}
function LoginPageClient() {
  const router = useRouter();
  const [logoFailed, setLogoFailed] = useState(false);
  const searchParams = useSearchParams();
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [errorSeq, setErrorSeq] = useState(0);
  const [shaking, setShaking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shouldAskUsername, setShouldAskUsername] = useState(false);
  const [rememberPassword, setRememberPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [siteConfig, setSiteConfig] = useState<any>(null);
  const turnstileRef = useRef<TurnstileWidgetHandle>(null);
  const [backgroundImage, setBackgroundImage] = useState<string>('');
  const [telegramLoginEnabled, setTelegramLoginEnabled] = useState(false);
  const [telegramLoginLoading, setTelegramLoginLoading] = useState(false);
  const [telegramLoginHint, setTelegramLoginHint] = useState<string | null>(null);

  const { siteName } = useSite();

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

      // 从localStorage读取记住的密码信息
      const rememberedCredentials = localStorage.getItem('rememberedCredentials');
      if (rememberedCredentials) {
        try {
          const credentials = JSON.parse(rememberedCredentials);
          if (credentials.password) {
            setPassword(credentials.password);
          }
          if (credentials.username && shouldAsk) {
            setUsername(credentials.username);
          }
          setRememberPassword(true);
        } catch (error) {
          // 清除无效的数据
          localStorage.removeItem('rememberedCredentials');
        }
      }
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!password || (shouldAskUsername && !username)) return;

    // 检查Turnstile验证
    if (siteConfig?.LoginRequireTurnstile && !turnstileToken) {
      triggerError('请完成人机验证');
      return;
    }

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
        // 处理记住密码逻辑
        if (rememberPassword) {
          const credentials: any = { password };
          // 如果需要用户名且有用户名，就保存用户名
          if (shouldAskUsername && username) {
            credentials.username = username;
          }
          localStorage.setItem('rememberedCredentials', JSON.stringify(credentials));
        } else {
          // 如果不记住密码，清除已存储的信息
          localStorage.removeItem('rememberedCredentials');
        }

        const redirect = searchParams.get('redirect') || '/';
        window.location.replace(redirect);
      } else {
        // 登录失败，重置Turnstile
        if (siteConfig?.LoginRequireTurnstile) {
          turnstileRef.current?.reset();
          setTurnstileToken(null);
        }

        if (res.status === 401) {
          triggerError('密码错误');
        } else {
          const data = await readJsonResponse<any>(res, "账户登录");
          triggerError(formatAppError(data.error ?? '服务器错误', "账户登录"));
        }
      }
    } catch (error) {
      // 网络错误，重置Turnstile
      if (siteConfig?.LoginRequireTurnstile) {
        turnstileRef.current?.reset();
        setTurnstileToken(null);
      }
      triggerError(formatAppError(reportAppError(error, '账户请求'), '账户请求'));
    } finally {
      setLoading(false);
    }
  };

  const handleTelegramLogin = async () => {
    setError(null);
    setTelegramLoginHint(null);

    try {
      setTelegramLoginLoading(true);
      const createRes = await fetch('/api/telegram/login/create', { method: 'POST' });
      const createData = await readJsonResponse<any>(createRes, "账户登录");
      if (!createRes.ok) {
        const configDetail = createData.config
          ? `（enabled=${String(createData.config.enabled)}, loginEnabled=${String(createData.config.loginEnabled)}, hasBotToken=${String(createData.config.hasBotToken)}, hasBotUsername=${String(createData.config.hasBotUsername)}, botUsername=${createData.config.botUsername || '-'}）`
          : `（HTTP ${createRes.status}）`;
        triggerError(`${createData.error || 'Telegram 登录接口不可用'}${configDetail}`);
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
      <div className='absolute top-4 right-4 z-20'>
        <ThemeToggle />
      </div>
      <AuthBrandPanel />
      <div className='ptv-auth-panel ptv-login-panel z-10 w-full max-w-md'>
        <nav className='f1-auth-tabs' aria-label='账户入口'>
          <span aria-current='page'>登录</span>
          {siteConfig?.EnableRegistration && shouldAskUsername && (
            <button type='button' onClick={() => router.push('/register')}>注册</button>
          )}
        </nav>
        <div className='ptv-login-brand'>
          <Image
            src={logoFailed ? '/logo.png' : '/logo.svg'}
            alt=''
            width={44}
            height={44}
            unoptimized
            priority
            onError={logoFailed ? undefined : () => setLogoFailed(true)}
          />
          <p className='ptv-login-eyebrow'>SIGN IN</p>
          <h1>{siteName}</h1>
          <p className='ptv-login-subtitle'>登录后继续你的观影进度</p>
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
                  <EyeOff className='h-5 w-5' />
                ) : (
                  <Eye className='h-5 w-5' />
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

          {/* 记住密码开关 */}
          <label htmlFor='remember-password' className='ptv-switch'>
            <input
              id='remember-password'
              type='checkbox'
              role='switch'
              checked={rememberPassword}
              onChange={(e) => setRememberPassword(e.target.checked)}
            />
            <span className='ptv-switch-track' aria-hidden='true' />
            记住密码
          </label>

          {/* 登录按钮 */}
          <button
            type='submit'
            disabled={
              !password || loading || (shouldAskUsername && !username) ||
              (siteConfig?.LoginRequireTurnstile && !turnstileToken)
            }
            className='ptv-login-submit'
          >
            {loading ? (
              <>
                <span className='ptv-login-spinner' aria-hidden='true' />
                登录中...
              </>
            ) : (
              <>
                登录
                <ArrowRight className='h-5 w-5' aria-hidden='true' />
              </>
            )}
          </button>

        </form>

        {/* 第三方登录区域 */}
        {shouldAskUsername && (telegramLoginEnabled || siteConfig?.EnableOIDCLogin) && (
          <div>
            <div className='ptv-login-divider'>或</div>
            <div className='space-y-3'>
              {/* Telegram登录按钮 */}
              {telegramLoginEnabled && (
                <button
                  type='button'
                  disabled={telegramLoginLoading}
                  onClick={handleTelegramLogin}
                  className='ptv-login-alt'
                >
                  <Send className='h-5 w-5' aria-hidden='true' />
                  {telegramLoginLoading ? '等待 Telegram 确认...' : '使用 Telegram 登录'}
                </button>
              )}
              {telegramLoginHint && (
                <p className='ptv-login-subtitle text-center'>
                  {telegramLoginHint}
                </p>
              )}
              {/* OIDC登录按钮 */}
              {siteConfig?.EnableOIDCLogin && (
                <button
                  type='button'
                  onClick={() => window.location.href = '/api/auth/oidc/login'}
                  className='ptv-login-alt'
                >
                  {getOIDCProviderIcon(siteConfig?.OIDCButtonText || '')}
                  {siteConfig?.OIDCButtonText || '使用OIDC登录'}
                </button>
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
    <Suspense fallback={<div>Loading...</div>}>
      <LoginPageClient />
    </Suspense>
  );
}
