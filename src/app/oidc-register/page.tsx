'use client';

/* eslint-disable @typescript-eslint/no-explicit-any */
import { AlertCircle, User } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';

import AuthBrandPanel, {
  AuthAmbientStage,
  AuthBrandLockup,
} from '@/components/AuthBrandPanel';
import { useSite } from '@/components/SiteProvider';
import { ThemeToggle } from '@/components/ThemeToggle';
import { ApexButton } from '@/components/ui/ApexButton';

function OIDCRegisterPageClient() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [oidcInfo, setOidcInfo] = useState<any>(null);

  const { siteName } = useSite();

  // 检查OIDC session
  useEffect(() => {
    const checkSession = async () => {
      try {
        const res = await fetch('/api/auth/oidc/session-info');
        if (res.ok) {
          const data = await readJsonResponse<any>(res, "账户注册");
          setOidcInfo(data);
        } else {
          // session无效,跳转到登录页
          router.replace('/login?error=' + encodeURIComponent('OIDC会话已过期'));
        }
      } catch (error) {
        reportAppError(error, "检查session失败");
        router.replace('/login');
      }
    };

    checkSession();
  }, [router]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (!username) {
      setError('请输入用户名');
      return;
    }

    try {
      setLoading(true);
      const res = await fetch('/api/auth/oidc/complete-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username }),
      });

      if (res.ok) {
        // 注册成功，接口已写入认证 cookie，这里用整页跳转确保权限配置和登录态完全重建
        window.location.replace('/');
      } else {
        const data = await readJsonResponse<any>(res, "账户注册");
        setError(formatAppError(data.error || '注册失败', "账户注册"));
      }
    } catch (error) {
      setError(formatAppError(reportAppError(error, '账户请求'), '账户请求'));
    } finally {
      setLoading(false);
    }
  };

  if (!oidcInfo) {
    return (
      <div className='ptv-auth relative min-h-screen min-h-[100dvh] flex items-center justify-center px-4'>
        <div className='text-sm text-apex-muted'>加载中...</div>
      </div>
    );
  }

  return (
    <div className='ptv-auth f1-auth-split relative min-h-screen min-h-[100dvh] flex flex-col items-center justify-center px-4 py-16'>
      <AuthAmbientStage />
      <div className='f1-auth-theme-toggle absolute top-4 right-4 z-20'>
        <ThemeToggle size='md' />
      </div>
      <AuthBrandPanel />
      <div className='ptv-auth-panel ptv-login-panel relative z-10 w-full max-w-md'>
        <div className='ptv-login-brand'>
          <div className='f1-auth-mobile-lockup'>
            <AuthBrandLockup />
          </div>
          <h1 className='f1-oidc-title text-apex-accent'>{siteName}</h1>
          <p className='ptv-login-subtitle'>完成 OIDC 注册</p>
        </div>

        {/* OIDC信息显示 */}
        {oidcInfo && (
          <div className='f1-oidc-info'>
            <p className='m-0'>
              {oidcInfo.email && (
                <>
                  <span className='f1-oidc-info-label'>邮箱：</span>
                  <strong>{oidcInfo.email}</strong>
                  <br />
                </>
              )}
              {oidcInfo.name && (
                <>
                  <span className='f1-oidc-info-label'>名称：</span>
                  <strong>{oidcInfo.name}</strong>
                  <br />
                </>
              )}
              {oidcInfo.trust_level !== undefined && (
                <>
                  <span className='f1-oidc-info-label'>信任等级：</span>
                  <strong>{oidcInfo.trust_level}</strong>
                </>
              )}
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className='ptv-login-form'>
          <div className='ptv-field'>
            <label htmlFor='username' className='ptv-field-label'>
              选择用户名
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
                placeholder='输入用户名（3-20位字母、数字、下划线）'
                aria-invalid={error ? true : undefined}
                aria-describedby='oidc-username-hint'
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <p id='oidc-username-hint' className='f1-field-hint'>
              用户名只能包含字母、数字、下划线，长度 3-20 位
            </p>
          </div>

          {error && (
            <p role='alert' className='ptv-login-error ptv-content-in'>
              <AlertCircle className='mt-0.5 h-4 w-4 shrink-0' aria-hidden='true' />
              <span>{error}</span>
            </p>
          )}

          <div className='flex flex-col gap-3'>
            <ApexButton
              type='submit'
              tone='primary'
              size='md'
              disabled={!username || loading}
              className='w-full justify-center'
            >
              {loading ? '注册中...' : '完成注册'}
            </ApexButton>

            {/* 返回登录 */}
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              onClick={() => router.push('/login')}
              className='w-full justify-center'
            >
              返回登录
            </ApexButton>
          </div>
        </form>
      </div>

    </div>
  );
}

export default function OIDCRegisterPage() {
  return (
    <Suspense
      fallback={
        <div className='ptv-auth min-h-[100dvh] flex items-center justify-center px-4 text-sm text-apex-muted'>
          加载中...
        </div>
      }
    >
      <OIDCRegisterPageClient />
    </Suspense>
  );
}
