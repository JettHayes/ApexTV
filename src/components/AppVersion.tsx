'use client';

import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

import { reportAppError } from '@/lib/app-error';
import { CURRENT_VERSION } from '@/lib/version';

import styles from './AppVersion.module.css';

interface AppVersionProps {
  variant?: 'menu' | 'badge' | 'quiet';
  copyable?: boolean;
}

export default function AppVersion({ variant = 'quiet', copyable = false }: AppVersionProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const version = `v${CURRENT_VERSION}`;
  const label = `Apex TV ${version}`;

  useEffect(() => {
    if (status === 'idle') return;
    const timer = setTimeout(() => setStatus('idle'), 2500);
    return () => clearTimeout(timer);
  }, [status]);

  const copyVersion = async () => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('浏览器不支持复制，请手动选择版本号');
      await navigator.clipboard.writeText(label);
      setStatus('copied');
    } catch (error) {
      setStatus('failed');
      reportAppError(error, '复制应用版本');
    }
  };

  const content = (
    <>
      {variant !== 'badge' && (
        <span className={styles.brand}>
          {status === 'copied' ? '已复制版本' : status === 'failed' ? '请手动复制' : 'Apex TV'}
        </span>
      )}
      {variant === 'quiet' && <span className={styles.separator} aria-hidden='true'>·</span>}
      <span className={styles.value}>
        <span className={styles.number}>{version}</span>
        {copyable && (status === 'copied' ? <Check size={14} aria-hidden='true' /> : <Copy size={14} aria-hidden='true' />)}
      </span>
    </>
  );

  const className = `${styles.version} ${styles[variant]}`;
  if (!copyable) return <span className={className} title={`当前应用版本：${label}`}>{content}</span>;

  return (
    <button type='button' className={`${className} ${styles.copyable}`} onClick={copyVersion}
      aria-label={`复制应用版本：${label}`} title='复制版本信息'>
      {content}
      <span className={styles.announcement} role='status'>
        {status === 'copied' ? '版本信息已复制' : status === 'failed' ? '复制失败，请手动复制版本号' : ''}
      </span>
    </button>
  );
}
