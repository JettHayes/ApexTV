'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

import { GlassLayer } from '@/components/liquid-glass/glass-layer';

export default function LiveTabs({ active }: { active: 'live' | 'web-live' }) {
  const [enabled, setEnabled] = useState({ live: false, webLive: false });

  useEffect(() => {
    const config = window.RUNTIME_CONFIG || {};
    setEnabled({ live: !!config.LIVE_ENABLED, webLive: !!config.WEB_LIVE_ENABLED });
  }, []);

  if (!enabled.live && !enabled.webLive) return null;
  const isLive = active === 'live';
  const isWebLive = active === 'web-live';

  return (
    <nav className='ptv-live-tabs ptv-fade-in' aria-label='直播类型'>
      {enabled.live && (
        <Link
          href='/live'
          prefetch={false}
          aria-current={isLive ? 'page' : undefined}
          data-glass-host={isLive ? '' : undefined}
          className={isLive ? 'ptv-live-tab ptv-live-tab--active' : 'ptv-live-tab'}
        >
          {isLive && <GlassLayer material='tinted' pull={false} />}
          <span className='relative z-[1]'>电视直播</span>
        </Link>
      )}
      {enabled.webLive && (
        <Link
          href='/web-live'
          prefetch={false}
          aria-current={isWebLive ? 'page' : undefined}
          data-glass-host={isWebLive ? '' : undefined}
          className={isWebLive ? 'ptv-live-tab ptv-live-tab--active' : 'ptv-live-tab'}
        >
          {isWebLive && <GlassLayer material='tinted' pull={false} />}
          <span className='relative z-[1]'>网络直播</span>
        </Link>
      )}
    </nav>
  );
}
