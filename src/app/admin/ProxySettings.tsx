'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ApexButton } from '@/components/ui/ApexButton';
import type { AdminConfig } from '@/lib/admin.types';

export function NetworkOptions({
  addresses,
  children,
}: {
  addresses: Array<string | undefined>;
  children: ReactNode;
}) {
  const count = addresses.filter((value) => value?.trim()).length;
  return (
    <details className='space-y-4 border-t border-apex-line pt-2'>
      <summary>
        高级网络设置
        <span className='ml-2 text-xs font-normal text-apex-muted'>
          已填 {count} 个地址
        </span>
      </summary>
      {children}
    </details>
  );
}

// 固定站内只读接口，不传递草稿中的地址、密钥或用户输入。
const services = {
  douban: {
    name: '豆瓣',
    url: '/api/douban?type=movie&tag=热门&pageSize=1&pageStart=0',
    hint: '检查站内豆瓣数据接口，可能命中缓存或备用源。浏览器代理和图片需在前台验证。',
    valid: (value: unknown) =>
      !!value &&
      typeof value === 'object' &&
      'code' in value &&
      value.code === 200 &&
      'list' in value &&
      Array.isArray(value.list),
  },
  tmdb: {
    name: 'TMDB',
    url: '/api/tmdb/search?query=Earth',
    hint: '使用已保存的密钥和代理搜索一次 TMDB，会占用接口配额。',
    valid: (value: unknown) =>
      !!value &&
      typeof value === 'object' &&
      'success' in value &&
      value.success === true &&
      'results' in value &&
      Array.isArray(value.results),
  },
  bangumi: {
    name: 'Bangumi',
    url: '/api/bangumi/calendar',
    hint: '使用已保存的服务器设置读取放送日历，可能命中缓存。不检测图片与 LiveChart。',
    valid: (value: unknown) =>
      Array.isArray(value) &&
      value.some(
        (item) => item && typeof item === 'object' && Array.isArray(item.items)
      ),
  },
};

export function ServiceCheck({
  service,
  saved,
  changed = false,
}: {
  service: keyof typeof services;
  saved: AdminConfig['SiteConfig'];
  changed?: boolean;
}) {
  const spec = services[service];
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const active = useRef<AbortController | null>(null);
  useEffect(() => {
    setBusy(false);
    setResult('');
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [saved, changed, service]);
  const blocked = changed
    ? '请先保存修改，再测试连接。'
    : service === 'tmdb' &&
        !saved.TMDBApiKey?.split(',').some((key) => key.trim())
      ? '请先填写并保存 TMDB API Key。'
      : '';

  async function check() {
    if (blocked || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    const started = performance.now();
    const timeout = window.setTimeout(() => controller.abort(), 32000);
    setBusy(true);
    setResult('检测中…');
    let message: string;
    try {
      const response = await fetch(spec.url, {
        cache: 'no-store',
        mode: 'same-origin',
        redirect: 'error',
        signal: controller.signal,
      });
      if (!response.ok) {
        message =
          response.status === 401 || response.status === 403
            ? '访问被拒绝，请检查登录状态或服务授权'
            : response.status === 429
              ? '请求过于频繁，请稍后再试'
              : '请求失败（HTTP ' +
                response.status +
                '），请检查服务和代理设置';
      } else {
        const data: unknown = await response.json();
        message = spec.valid(data) ? '接口响应正常' : '接口返回的数据格式异常';
      }
    } catch (error) {
      message = controller.signal.aborted
        ? '请求超时，请检查代理和网络连接'
        : error instanceof SyntaxError
          ? '接口未返回有效 JSON'
          : '无法连接，请检查登录状态和网络';
    } finally {
      window.clearTimeout(timeout);
    }
    if (active.current !== controller) return;
    active.current = null;
    setBusy(false);
    setResult(
      message + ' · ' + Math.round(performance.now() - started) + ' ms'
    );
  }

  return (
    <div className='flex flex-wrap items-center gap-3' data-admin-ignore>
      <ApexButton
        type='button'
        tone='surface'
        size='sm'
        pull={false}
        disabled={busy || Boolean(blocked)}
        onClick={() => void check()}
      >
        测试{spec.name}连接
      </ApexButton>
      <div className='min-w-0 flex-1 basis-48 space-y-1'>
        <p className='text-xs text-apex-muted'>{blocked || spec.hint}</p>
        <p role='status' className='text-sm text-apex-text'>
          {result}
        </p>
      </div>
    </div>
  );
}
