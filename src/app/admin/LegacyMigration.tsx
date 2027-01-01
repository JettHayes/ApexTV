'use client';

import { useState } from 'react';

import { ApexButton } from '@/components/ui/ApexButton';

type MigrationResult = {
  ok: boolean;
  message: string;
  total: number;
  created: number;
  verified: number;
  remaining: number;
  failures: { username: string; reason: string }[];
};

export function LegacyMigration({
  count,
  refresh,
}: {
  count: number;
  refresh: () => Promise<void>;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [operation, setOperation] = useState<'migrate' | 'refresh' | null>(
    null
  );
  const busy = operation !== null;
  const [result, setResult] = useState<MigrationResult | null>(null);
  const [error, setError] = useState('');

  if (count <= 0) return null;

  async function migrate() {
    if (busy || !confirmed) return;
    setOperation('migrate');
    setError('');
    setConfirmed(false);
    setResult(null);
    try {
      const response = await fetch('/api/admin/migrate-users', {
        method: 'POST',
      });
      const data = await response.json();
      if (
        (!response.ok && response.status !== 409) ||
        !Array.isArray(data.failures)
      ) {
        setError(data.error || '未能完成迁移，请刷新后核对待处理账号。');
        return;
      }
      setResult(data);
    } catch {
      setError('未能获取迁移结果，请刷新后核对待处理账号。');
    } finally {
      setOperation(null);
    }
  }

  async function reload() {
    setOperation('refresh');
    setError('');
    try {
      await refresh();
      setResult(null);
      setConfirmed(false);
    } catch {
      setError('刷新配置失败，请稍后重试。');
    } finally {
      setOperation(null);
    }
  }

  return (
    <section
      data-admin-ignore
      className='apex-admin-config-group space-y-4'
      aria-labelledby='legacy-migration-title'
    >
      <h3 className='apex-admin-group-title' id='legacy-migration-title'>
        旧版用户迁移
      </h3>
      <div role='status'>
        {busy ? (
          <div className='flex flex-wrap items-center gap-3'>
            <progress aria-label='处理进度' />
            {operation === 'refresh'
              ? '正在刷新账号状态…'
              : '正在迁移并核验账号，请勿关闭页面…'}
          </div>
        ) : result ? (
          <p>
            本次处理 {result.total} 个账号，新建 {result.created} 个。
            {result.message}
          </p>
        ) : (
          <p>
            检测到 {count}{' '}
            个待处理账号。请先用原存储的备份功能保存数据库及配置。下方站点导出仅包含新版账号，无法单独恢复旧账号。核验通过后才会移除对应的旧记录。
          </p>
        )}
      </div>
      {error && (
        <p role='alert' className='text-red-600 dark:text-red-400'>
          {error}
        </p>
      )}
      {result && result.failures.length > 0 && (
        <details open>
          <summary>需要处理的账号（{result.failures.length}）</summary>
          <ul className='mt-2 max-h-52 space-y-2 overflow-y-auto break-words'>
            {result.failures.map(({ username, reason }, index) => (
              <li key={index}>
                <strong>{username}</strong> · {reason}
              </li>
            ))}
          </ul>
        </details>
      )}
      {!result?.ok && (
        <label className='flex items-center gap-2'>
          <input
            type='checkbox'
            disabled={busy}
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          已备份原站用户数据及配置
        </label>
      )}
      <div className='apex-admin-action-bar'>
        {!result?.ok && (
          <ApexButton
            type='button'
            tone='primary'
            disabled={busy || !confirmed}
            onClick={migrate}
          >
            {result || error ? '重试待处理账号' : '开始迁移'}
          </ApexButton>
        )}
        <ApexButton
          type='button'
          tone={result?.ok ? 'primary' : 'surface'}
          disabled={busy}
          onClick={reload}
        >
          {result?.ok ? '完成并刷新' : '刷新状态'}
        </ApexButton>
      </div>
    </section>
  );
}
