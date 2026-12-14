'use client';

import { AlertCircle, CheckCircle, Eye, EyeOff, KeyRound, Lock, Send, User } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';

import { formatAppError, readJsonResponse,reportAppError } from '@/lib/app-error';

/* eslint-disable @typescript-eslint/no-explicit-any */
import AuthBrandPanel, {
  AuthAmbientStage,
  AuthBrandLockup,
} from '@/components/AuthBrandPanel';
import { GlassActionButton } from '@/components/liquid-glass';
import { useSite } from '@/components/SiteProvider';
import { ThemeToggle } from '@/components/ThemeToggle';
import TurnstileWidget, { type TurnstileWidgetHandle } from '@/components/TurnstileWidget';
import { ApexButton } from '@/components/ui/ApexButton';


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
      <div className='ptv-auth relative min-h-screen min-h-[100dvh] flex items-center justify-center px-4'>
        <div className='text-sm text-apex-muted'>加载中...</div>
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
        <ThemeToggle size='md' />
      </div>
      <AuthBrandPanel />
      <div className='ptv-auth-panel ptv-login-panel relative z-10 w-full max-w-md'>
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
            <div className='rounded-2xl border border-[var(--ptv-success-on-line-26)] bg-[var(--ptv-success-on-panel-6)] p-4 text-apex-text'>
              <div className='mb-2 flex items-center gap-2 font-semibold text-apex-success'>
                <CheckCircle className='h-5 w-5 shrink-0' aria-hidden='true' />
                注册成功
              </div>
              <p className='text-sm leading-relaxed text-apex-muted'>
                账号已创建。你可以现在绑定 Telegram，用于接收通知和后续快捷登录。
              </p>
            </div>

            {telegramBind && (
              <div className='rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-inner-bg)] p-4 text-apex-text'>
                <div className='mb-3 flex items-center gap-2 font-semibold text-apex-accent'>
                  <Send className='h-4 w-4 shrink-0' aria-hidden='true' />
                  Telegram 绑定
                </div>
                <p className='text-sm text-apex-muted'>在 Bot 中发送：</p>
                <div className='my-3 overflow-x-auto rounded-lg border border-[var(--glass-border)] bg-[var(--ptv-surface)] px-3 py-2 font-mono text-base font-bold tracking-wider text-apex-text'>
                  /bind {telegramBind.code}
                </div>
                {telegramBind.deepLink && (
                  <ApexButton
                    type='button'
                    tone='surface'
                    size='md'
                    icon={<Send aria-hidden='true' />}
                    iconPosition='start'
                    onClick={() => window.open(telegramBind.deepLink, '_blank', 'noopener,noreferrer')}
                    className='mb-3 w-full justify-center'
                  >
                    打开 Telegram
                  </ApexButton>
                )}
                <p className='text-xs leading-relaxed text-apex-muted'>
                  绑定码 10 分钟内有效，也可稍后登录后在通知设置中重新生成。
                </p>
              </div>
            )}

            <ApexButton
              type='button'
              tone='primary'
              size='lg'
              className='w-full justify-center'
              onClick={() => router.replace(searchParams.get('redirect') || '/login')}
            >
              前往登录
            </ApexButton>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className='ptv-login-form'>
          <div className='ptv-field'>
            <label htmlFor='username' className='ptv-field-label'>
              <span>01</span>用户名
            </label>
            <div
              className='ptv-field-control'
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

          <div className='ptv-field'>
            <label htmlFor='password' className='ptv-field-label'>
              <span>02</span>密码
            </label>
            <div
              className='ptv-field-control'
              data-invalid={error ? 'true' : undefined}
            >
              <Lock aria-hidden='true' />
              <input
                id='password'
                name='password'
                type={showPassword ? 'text' : 'password'}
                autoComplete='new-password'
                placeholder='输入密码（至少6位）'
                aria-invalid={error ? true : undefined}
                aria-describedby='register-password-hint'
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
            <p id='register-password-hint' className='f1-field-hint'>
              密码长度至少 6 位
            </p>
          </div>

          <div className='ptv-field'>
            <label htmlFor='confirmPassword' className='ptv-field-label'>
              <span>03</span>确认密码
            </label>
            <div
              className='ptv-field-control'
              data-invalid={error ? 'true' : undefined}
            >
              <Lock aria-hidden='true' />
              <input
                id='confirmPassword'
                name='confirmPassword'
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete='new-password'
                placeholder='再次输入密码'
                aria-invalid={error ? true : undefined}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
              <button
                type='button'
                aria-label={showConfirmPassword ? '隐藏确认密码' : '显示确认密码'}
                aria-pressed={showConfirmPassword}
                className='ptv-field-toggle'
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              >
                {showConfirmPassword ? (
                  <EyeOff className='h-[18px] w-[18px]' aria-hidden='true' />
                ) : (
                  <Eye className='h-[18px] w-[18px]' aria-hidden='true' />
                )}
              </button>
            </div>
          </div>

          {siteConfig?.RequireRegistrationInviteCode && (
            <div className='ptv-field'>
              <label htmlFor='inviteCode' className='ptv-field-label'>
                <span>04</span>邀请码
              </label>
              <div
                className='ptv-field-control'
                data-invalid={error ? 'true' : undefined}
              >
                <KeyRound aria-hidden='true' />
                <input
                  id='inviteCode'
                  name='inviteCode'
                  type='text'
                  autoComplete='off'
                  placeholder='输入邀请码'
                  aria-invalid={error ? true : undefined}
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
            <p role='alert' className='ptv-login-error ptv-content-in'>
              <AlertCircle className='mt-0.5 h-4 w-4 shrink-0' aria-hidden='true' />
              <span>{error}</span>
            </p>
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
    <Suspense
      fallback={
        <div className='ptv-auth min-h-[100dvh] flex items-center justify-center px-4 text-sm text-apex-muted'>
          加载中...
        </div>
      }
    >
      <RegisterPageClient />
    </Suspense>
  );
}
