'use client';

import '../styles/theme-palette.css';
import '../styles/theme-tokens.css';
import '../styles/app-error.css';

import ErrorRecoveryView from '@/components/ErrorRecoveryView';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang='zh-CN' data-moontvplus='' data-global-error='true'>
      <body>
        <ErrorRecoveryView
          error={error}
          reset={reset}
          context='站点初始化'
          hardHome
        />
      </body>
    </html>
  );
}
