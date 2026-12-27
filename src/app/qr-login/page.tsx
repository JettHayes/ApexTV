'use client';

import { AlertCircle, CheckCircle, Loader2, LogIn, XCircle } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';
import { getAuthInfoFromBrowserCookie } from '@/lib/auth';

import { ApexButton } from '@/components/ui/ApexButton';

function QrLoginClient() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token') || '';
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const authed = Boolean(getAuthInfoFromBrowserCookie());

  const perform = async (action: 'confirm' | 'cancel') => {
    if (loading || !token) return;
    setLoading(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/qr/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
      });
      await readJsonResponse(response, action === 'confirm' ? '确认电视登录' : '取消电视登录');
      setMessage(action === 'confirm' ? '确认成功，正在返回上一页...' : '已取消本次电视登录，正在返回上一页...');
      window.setTimeout(() => window.history.back(), 700);
    } catch (error) {
      setMessage(formatAppError(reportAppError(error, '电视登录操作'), '电视登录操作'));
    } finally {
      setLoading(false);
    }
  };
  const confirm = () => perform('confirm');
  const cancel = () => perform('cancel');

  return (
    <main className='f1-standalone f1-qr-login px-4 py-8 sm:px-5 sm:py-10'>
      <section className='f1-surface mx-auto w-full max-w-md p-5 sm:p-7'>
        <h1 className='text-2xl font-bold tracking-tight text-apex-text sm:text-3xl'>
          确认登录电视端
        </h1>
        <p className='mt-3 text-sm leading-relaxed text-apex-muted sm:text-base'>
          请确认电视屏幕上的二维码来自你正在使用的设备。
        </p>

        {!token && (
          <p
            role='alert'
            className='mt-5 flex items-start gap-2.5 rounded-xl border border-[rgb(var(--apex-error-rgb)/0.3)] bg-[var(--ptv-danger-panel)] px-4 py-3 text-sm text-apex-error'
          >
            <AlertCircle className='mt-0.5 h-4 w-4 shrink-0' aria-hidden='true' />
            <span>缺少有效的电视登录令牌，请重新扫描电视屏幕上的二维码。</span>
          </p>
        )}

        {!authed ? (
          <div className='mt-6 rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-inner-bg)] p-5'>
            <LogIn className='h-10 w-10 text-apex-accent' aria-hidden='true' />
            <p className='mt-4 text-base font-semibold text-apex-text'>
              当前手机未登录，请先登录后再确认电视登录。
            </p>
            <div className='mt-5 flex flex-col gap-3 sm:flex-row'>
              <ApexButton
                asChild
                tone='primary'
                size='md'
                className='w-full justify-center sm:flex-1'
              >
                <Link
                  href={`/login?redirect=${encodeURIComponent(`/qr-login?token=${token}`)}`}
                >
                  去登录
                </Link>
              </ApexButton>
              <ApexButton
                asChild
                tone='surface'
                size='md'
                className='w-full justify-center sm:flex-1'
              >
                <Link href='/'>返回首页</Link>
              </ApexButton>
            </div>
          </div>
        ) : (
          <div className='mt-6 flex flex-col gap-3 sm:flex-row'>
            <ApexButton
              type='button'
              tone='primary'
              size='md'
              onClick={confirm}
              disabled={loading || !token}
              icon={
                loading ? (
                  <Loader2 className='animate-spin' aria-hidden='true' />
                ) : (
                  <CheckCircle aria-hidden='true' />
                )
              }
              iconPosition='start'
              className='w-full justify-center sm:flex-1'
            >
              确认登录
            </ApexButton>
            <ApexButton
              type='button'
              tone='surface'
              size='md'
              onClick={cancel}
              disabled={loading || !token}
              icon={<XCircle aria-hidden='true' />}
              iconPosition='start'
              className='w-full justify-center sm:flex-1'
            >
              取消
            </ApexButton>
          </div>
        )}

        {message && (
          <p
            role='status'
            aria-live='polite'
            className='mt-5 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-inner-bg)] p-4 text-center text-sm font-semibold text-apex-text'
          >
            {message}
          </p>
        )}
      </section>
    </main>
  );
}

export default function QrLoginPage() {
  return <Suspense fallback={null}><QrLoginClient /></Suspense>;
}
