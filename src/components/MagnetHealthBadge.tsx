'use client';

import {
  getMagnetHealthBadgeClass,
  getMagnetHealthLabel,
  type MagnetHealthView,
} from '@/hooks/useMagnetHealth';

interface MagnetHealthBadgeProps {
  health: MagnetHealthView;
}

export function MagnetHealthBadge({ health }: MagnetHealthBadgeProps) {
  return (
    <>
      <span
        className={`inline-flex items-center rounded-full px-2 py-0.5 font-medium ${getMagnetHealthBadgeClass(
          health.health
        )}`}
      >
        {getMagnetHealthLabel(health.health)}
      </span>
      <span className='text-gray-600 dark:text-gray-300'>
        Seeder {health.seeders}
        {' · '}
        Leecher {health.leechers}
        {' · '}
        Peer {health.peers}
      </span>
      {typeof health.durationMs === 'number' && (
        <span className='text-gray-400 dark:text-gray-500'>
          {health.source === 'cache' ? '缓存' : `${health.durationMs}ms`}
        </span>
      )}
    </>
  );
}
