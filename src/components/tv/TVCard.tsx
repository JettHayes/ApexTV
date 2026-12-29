'use client';

import { Film, Play, Star } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import ProxyImage from '@/components/ProxyImage';

import { TVItem } from './types';

export default function TVCard({ item, landscape = false }: { item: TVItem; landscape?: boolean }) {
  const router = useRouter();
  const [imgFailed, setImgFailed] = useState(false);
  const playUrl = item.href || `/tv/detail?title=${encodeURIComponent(item.title)}${
    item.year ? `&year=${encodeURIComponent(item.year)}` : ''
  }${item.type ? `&stype=${item.type}` : ''}`;

  return (
    <button
      type='button'
      data-landscape={landscape || undefined}
      onClick={() => router.push(playUrl)}
      className='f1-tv-card group shrink-0 cursor-pointer text-left outline-none transition duration-200 tv-focusable'
    >
      <div className='f1-tv-poster relative aspect-[2/3] overflow-hidden transition duration-200'>
        {item.poster && !imgFailed ? (
          <ProxyImage
            originalSrc={item.poster}
            isAnimeImage={item.type === 'anime'}
            alt={item.title}
            loading='lazy'
            decoding='async'
            onError={() => setImgFailed(true)}
            className='h-full w-full object-cover'
          />
        ) : (
          <div className='f1-tv-poster-empty flex h-full w-full flex-col items-center justify-center gap-2 px-3 text-center'>
            <Film className='h-10 w-10 opacity-75' aria-hidden='true' />
            <span className='line-clamp-2 text-sm font-semibold opacity-90'>{item.title}</span>
          </div>
        )}
        {typeof item.progress === 'number' ? (
          <div className='f1-tv-card-resume'><Play aria-hidden='true' /><span>{item.progress}%</span>
            <div className='f1-tv-card-progress' role='progressbar' aria-label='观看进度' aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.progress}>
              <span style={{ transform: 'scaleX(' + item.progress / 100 + ')' }} />
            </div>
          </div>
        ) : <div className='f1-tv-card-badge'>
          {item.rate && /^\d+(\.\d+)?$/.test(item.rate) ? <Star aria-hidden='true' /> : null}
          {item.rate || '推荐'}
        </div>}
      </div>
      <h3 className='f1-tv-card-title mt-3 line-clamp-2 break-words font-bold'>{item.title}</h3>
      <p className='f1-tv-card-meta mt-1 line-clamp-1'>{item.subtitle || item.year || '即刻播放'}</p>
    </button>
  );
}
