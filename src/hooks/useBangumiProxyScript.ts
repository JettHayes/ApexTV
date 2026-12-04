'use client';

import { type SyntheticEvent, useEffect, useRef, useState } from 'react';

import { readJsonResponse, reportAppError } from '@/lib/app-error';

const SCRIPT_URL = '/scripts/bangumi-proxy.worker.js';
let scriptRequest: Promise<string> | undefined;

export function loadBangumiProxyScript(): Promise<string> {
  scriptRequest ??= fetch(SCRIPT_URL)
    .then(async (response) => {
      if (!response.ok) await readJsonResponse(response, '加载 Bangumi 代理脚本');
      const text = await response.text();
      if (!text.trim()) throw new Error('Bangumi 代理脚本为空');
      return text;
    })
    .catch((error) => {
      scriptRequest = undefined;
      reportAppError(error, '加载 Bangumi 代理脚本');
      throw error;
    });
  return scriptRequest;
}

export function useBangumiProxyScript() {
  const [script, setScript] = useState('');
  const [failed, setFailed] = useState(false);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');
  const mounted = useRef(false);
  const copying = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (copyStatus !== 'copied') return;
    const timer = setTimeout(() => setCopyStatus('idle'), 2000);
    return () => clearTimeout(timer);
  }, [copyStatus]);

  const loadScript = () => {
    setFailed(false);
    const request = loadBangumiProxyScript();
    void request.then(
      (value) => { if (mounted.current) setScript(value); },
      () => { if (mounted.current) setFailed(true); }
    );
    return request;
  };

  const handleToggle = (event: SyntheticEvent<HTMLDetailsElement>) => {
    if (event.currentTarget.open && !script) void loadScript();
  };

  const copyScript = async () => {
    if (copying.current) return false;
    copying.current = true;
    setCopyStatus('copying');
    try {
      if (!navigator.clipboard) throw new Error('浏览器不支持剪贴板，请手动选择脚本复制');
      if (script) {
        await navigator.clipboard.writeText(script);
      } else {
        const request = loadScript();
        if (navigator.clipboard.write && typeof ClipboardItem === 'function') {
          // 等待网络之前调用剪贴板，保留 Safari 的用户激活状态。
          const content = request.then((value) => new Blob([value], { type: 'text/plain' }));
          await Promise.all([content, navigator.clipboard.write([new ClipboardItem({ 'text/plain': content })])]);
        } else {
          await navigator.clipboard.writeText(await request);
        }
      }
      if (mounted.current) setCopyStatus('copied');
      return true;
    } catch (error) {
      if (mounted.current) setCopyStatus('failed');
      reportAppError(error, '复制 Bangumi 代理脚本');
      throw error;
    } finally {
      copying.current = false;
    }
  };

  return {
    preview: script || (failed ? '脚本加载失败，可重新展开或点击复制重试。' : '展开后读取代理脚本…'),
    handleToggle,
    copyScript,
    copyLabel: { idle: '复制脚本', copying: '复制中…', copied: '已复制', failed: '重试复制' }[copyStatus],
  };
}
