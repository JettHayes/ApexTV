'use client';

import { useCallback, useRef, useState } from 'react';

import { formatAppError, readJsonResponse, reportAppError } from '@/lib/app-error';

export type MagnetHealthLevel = 'good' | 'ok' | 'risk' | 'unknown';

export interface MagnetHealthView {
  health: MagnetHealthLevel;
  seeders: number;
  leechers: number;
  peers: number;
  message: string;
  infoHash?: string;
  source?: 'scrape' | 'cache';
  durationMs?: number;
}

export function getMagnetHealthBadgeClass(level: MagnetHealthLevel): string {
  switch (level) {
    case 'good':
      return 'bg-apex-selected text-apex-accent-on-soft dark:bg-apex-selected/40 dark:text-apex-accent-on-soft';
    case 'ok':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200';
    case 'risk':
      return 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300';
    default:
      return 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-300';
  }
}

export function getMagnetHealthLabel(level: MagnetHealthLevel): string {
  switch (level) {
    case 'good':
      return '健康';
    case 'ok':
      return '一般';
    case 'risk':
      return '风险';
    default:
      return '未知';
  }
}

export function useMagnetHealth(onError?: (message: string) => void) {
  const [healthMap, setHealthMap] = useState<Record<string, MagnetHealthView>>({});
  const [checkingIds, setCheckingIds] = useState<Record<string, true>>({});
  const healthMapRef = useRef(healthMap);
  healthMapRef.current = healthMap;
  const checkingIdsRef = useRef(checkingIds);
  checkingIdsRef.current = checkingIds;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const checkHealth = useCallback(async (itemId: string, url: string) => {
    const trimmedUrl = url.trim();
    if (!trimmedUrl || checkingIdsRef.current[itemId]) return;

    setCheckingIds((prev) => ({ ...prev, [itemId]: true }));
    try {
      const response = await fetch('/api/acg/health', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          url: trimmedUrl,
          // 已有结果时点「重新测活」跳过缓存
          skipCache: Boolean(healthMapRef.current[itemId]),
        }),
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = await readJsonResponse<any>(response, '测活');

      setHealthMap((prev) => ({
        ...prev,
        [itemId]: {
          health: data.health as MagnetHealthLevel,
          seeders: data.seeders ?? 0,
          leechers: data.leechers ?? 0,
          peers: data.peers ?? 0,
          message: data.message || '',
          infoHash: data.infoHash,
          source: data.source,
          durationMs: data.durationMs,
        },
      }));
    } catch (err) {
      reportAppError(err, '测活');
      onErrorRef.current?.(formatAppError(err, '测活'));
    } finally {
      setCheckingIds((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
    }
  }, []);

  const resetHealth = useCallback(() => {
    setHealthMap({});
    setCheckingIds({});
  }, []);

  return {
    healthMap,
    checkingIds,
    checkHealth,
    resetHealth,
  };
}
