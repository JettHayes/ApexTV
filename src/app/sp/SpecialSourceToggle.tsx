'use client';

import { Search } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import {
  isSpecialSourceEnabledOnDevice,
  setSpecialSourceEnabledOnDevice,
  SPECIAL_SOURCE_PATH,
} from '@/lib/special-source.client';

import { ApexButton } from '@/components/ui/ApexButton';

/**
 * /sp 页面的特殊源入口开关。
 * 本机开关：只写 cookie，任何人都能自行切换，只对自己这台设备/浏览器生效。
 */
export default function SpecialSourceToggle({
  initialEnabled,
}: {
  initialEnabled: boolean;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [error, setError] = useState<string | null>(null);

  // cookie 才是真相：服务端渲染的那份可能来自路由缓存里的旧快照
  useEffect(() => {
    setEnabled(isSpecialSourceEnabledOnDevice());
  }, [initialEnabled]);

  const handleToggle = () => {
    const next = !enabled;
    setError(null);
    try {
      setSpecialSourceEnabledOnDevice(next);
      const actual = isSpecialSourceEnabledOnDevice();
      setEnabled(actual);
      if (actual !== next) {
        setError('无法写入本机开关状态，请检查浏览器 Cookie 设置后重试。');
        return;
      }
      // 刷新后状态文案与「前往里世界」按钮一起更新
      router.refresh();
    } catch {
      setEnabled(isSpecialSourceEnabledOnDevice());
      setError('切换本机开关失败，请检查浏览器存储权限后重试。');
    }
  };

  const track = `relative inline-flex h-8 w-14 shrink-0 items-center rounded-full border transition-colors ${
    enabled
      ? 'border-transparent bg-apex-action'
      : 'border-[var(--glass-border-strong)] bg-apex-soft'
  }`;
  const thumb = `h-6 w-6 rounded-full shadow-sm transition-transform ${
    enabled
      ? 'translate-x-6 bg-apex-action-ink'
      : 'translate-x-0.5 bg-apex-panel'
  }`;

  return (
    <div className='flex flex-col items-end gap-1.5'>
      <button
        type='button'
        onClick={handleToggle}
        role='switch'
        aria-checked={enabled}
        aria-label={enabled ? '特殊源入口已开启' : '特殊源入口已关闭'}
        title='点击切换本机的特殊源入口'
        className={`${track} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-apex-accent focus-visible:ring-offset-2`}
      >
        <span className={thumb} />
      </button>
      {error && (
        <p role='alert' className='max-w-[220px] text-right text-xs text-apex-error'>
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * 特殊源入口动作区：开启时渲染真实 Link 的 ApexButton，关闭时保持禁用态且无虚假跳转。
 */
export function SpecialSourceEntryAction({ enabled }: { enabled: boolean }) {
  if (enabled) {
    return (
      <ApexButton
        asChild
        tone='primary'
        size='md'
        icon={<Search aria-hidden='true' />}
        iconPosition='start'
        className='w-full justify-center sm:flex-1'
      >
        <Link href={SPECIAL_SOURCE_PATH}>前往里世界</Link>
      </ApexButton>
    );
  }

  return (
    <ApexButton
      disabled
      aria-disabled='true'
      tone='surface'
      size='md'
      pull={false}
      icon={<Search aria-hidden='true' />}
      iconPosition='start'
      title='请先打开上方开关'
      className='w-full justify-center sm:flex-1'
    >
      前往里世界
    </ApexButton>
  );
}
