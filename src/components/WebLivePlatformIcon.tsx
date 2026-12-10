'use client';

import { Link, Radio } from 'lucide-react';
import { useState } from 'react';

// SVG glyphs: Simple Icons (CC0-1.0); Huya/Douyu artwork: official favicons.
const platforms: Record<string, { file: string; color?: string }> = {
  huya: { file: 'huya.ico' },
  bilibili: { file: 'bilibili.svg', color: 'var(--ptv-platform-bilibili)' },
  douyin: { file: 'douyin.svg', color: 'var(--ptv-text)' },
  douyu: { file: 'douyu.ico' },
  youtube: { file: 'youtube.svg', color: 'var(--ptv-platform-youtube)' },
  twitch: { file: 'twitch.svg', color: 'var(--ptv-platform-twitch)' },
};

export default function WebLivePlatformIcon({
  platform,
  className = 'h-4 w-4',
}: {
  platform: string;
  className?: string;
}) {
  const [failed, setFailed] = useState('');
  if (platform === 'custom') {
    return (
      <span className={`f1-platform-icon inline-flex flex-shrink-0 items-center justify-center ${className}`} aria-hidden='true'>
        <Link className='h-[87.5%] w-[87.5%] text-[var(--ptv-accent)]' aria-hidden='true' />
      </span>
    );
  }
  const item = platforms[platform];
  if (!item || failed === item.file) {
    return (
      <span className={`f1-platform-icon inline-flex flex-shrink-0 items-center justify-center ${className}`} aria-hidden='true'>
        <Radio className='h-[87.5%] w-[87.5%] text-[var(--ptv-muted)]' aria-hidden='true' />
      </span>
    );
  }
  const src = `/platforms/${item.file}`;
  if (item.color) {
    return (
      <span className={`f1-platform-icon inline-flex flex-shrink-0 items-center justify-center ${className}`} aria-hidden='true'>
        <span
          className='block h-[92%] w-[92%]'
          aria-hidden='true'
          style={{
            backgroundColor: item.color,
            maskImage: `url("${src}")`,
            WebkitMaskImage: `url("${src}")`,
            maskSize: 'contain',
            WebkitMaskSize: 'contain',
            maskRepeat: 'no-repeat',
            WebkitMaskRepeat: 'no-repeat',
            maskPosition: 'center',
            WebkitMaskPosition: 'center',
          }}
        />
      </span>
    );
  }
  return (
    <span className={`f1-platform-icon inline-flex flex-shrink-0 items-center justify-center ${className}`} aria-hidden='true'>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt=''
        aria-hidden='true'
        className='h-full w-full rounded-[3px] object-contain'
        onError={() => setFailed(item.file)}
      />
    </span>
  );
}
