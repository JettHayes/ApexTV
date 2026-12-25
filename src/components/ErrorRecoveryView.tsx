'use client';

import { Home } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';

import { ApexButton } from '@/components/ui/ApexButton';
import { reportAppError } from '@/lib/app-error';

import ErrorNotice from './ErrorNotice';

export default function ErrorRecoveryView({
  error,
  reset,
  context = '页面加载',
  title = '暂时无法完成此操作',
  hardHome = false,
}: {
  error: unknown;
  reset?: () => void;
  context?: string;
  title?: string;
  hardHome?: boolean;
}) {
  useEffect(() => {
    reportAppError(error, context);
  }, [error, context]);

  return (
    <main className='apex-error-page'>
      <div className='apex-error-page-inner'>
        <span className='apex-error-brand'>Apex TV</span>
        <h1>{title}</h1>
        <ErrorNotice error={error} context={context} onRetry={reset} />
        {hardHome ? (
          <ApexButton
            asChild
            tone='surface'
            size='md'
            pull={false}
            icon={<Home size={17} aria-hidden='true' />}
            iconPosition='start'
            className='apex-error-home'
          >
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href='/'>返回首页</a>
          </ApexButton>
        ) : (
          <ApexButton
            asChild
            tone='surface'
            size='md'
            pull={false}
            icon={<Home size={17} aria-hidden='true' />}
            iconPosition='start'
            className='apex-error-home'
          >
            <Link href='/'>返回首页</Link>
          </ApexButton>
        )}
      </div>
    </main>
  );
}
