'use client';

import { useEffect, useRef, useState } from 'react';
import { ApexButton } from '@/components/ui/ApexButton';
import { reportAppError } from '@/lib/app-error';

/** iframe 的 load 仅表示页面载入，不据此宣称直播已经播放。 */
export default function OfficialLiveFrame({ url, title }: { url: string; title: string }) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState('');
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    setLoaded(false);
    setNotice('');
    timerRef.current = setTimeout(() => {
      setNotice('官方播放器页面尚未载入，可以重试；也请确认当前网络能够访问 YouTube。');
      reportAppError({ code: 'EMBED_LOAD_TIMEOUT', message: 'YouTube 官方播放器页面加载超时' }, '加载 YouTube 播放器', { level: 'warn' });
    }, 20000);
    return () => clearTimeout(timerRef.current);
  }, [url, attempt]);
  return <div className='ptv-official-live-frame relative h-full w-full'>
    <iframe key={`${url}:${attempt}`} src={url} title={title} className='h-full w-full border-0'
      referrerPolicy='strict-origin-when-cross-origin' allow='autoplay; encrypted-media; fullscreen; picture-in-picture' allowFullScreen
      onLoad={() => { clearTimeout(timerRef.current); setLoaded(true); setNotice(''); }}
      onError={() => {
        clearTimeout(timerRef.current);
        setNotice('官方播放器页面加载失败，请重试。');
        reportAppError({ code: 'EMBED_LOAD_FAILED', message: 'YouTube 官方播放器页面加载失败' }, '加载 YouTube 播放器');
      }} />
    {!loaded && !notice && <span className='ptv-embed-loading' role='status'>正在加载官方播放器…</span>}
    {notice && <div className='ptv-embed-notice' role='status'><p>{notice}</p><ApexButton tone='media' size='sm' pull={false} onClick={() => setAttempt(value => value + 1)}>重试加载</ApexButton></div>}
  </div>;
}
