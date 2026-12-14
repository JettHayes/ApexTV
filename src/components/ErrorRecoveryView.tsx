'use client';

import { Home } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';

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
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a href='/' className='apex-error-home'>
            <Home size={17} aria-hidden='true' />
            返回首页
          </a>
        ) : (
          <Link href='/' className='apex-error-home'>
            <Home size={17} aria-hidden='true' />
            返回首页
          </Link>
        )}
      </div>
    </main>
  );
}
