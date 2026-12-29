'use client';

import { useEffect, useSyncExternalStore } from 'react';

import {
  getCachedBangumiMirror,
  loadBangumiMirrors,
  subscribeBangumiMirrors,
} from '@/lib/bangumi-mirrors.client';
import { LOCAL_SETTINGS_CHANGED } from '@/lib/local-settings';
import {
  BANGUMI_IMAGE_SOURCE_CHANGE_EVENT,
  isBangumiImageUrl,
  isBangumiImageWaitingForMirror,
  processImageUrl,
  usesBangumiMirrorForImage,
} from '@/lib/utils';

const noMirror = () => undefined;
const noSubscription = () => () => undefined;

type BangumiRuntimeConfig = {
  BANGUMI_DATA_SOURCE?: string;
  BANGUMI_IMAGE_BASE_URL?: string;
  BANGUMI_CUSTOM_BASE_URL?: string;
  BANGUMI_CUSTOM_IMAGE_BASE_URL?: string;
};

function getBangumiImageSourceSnapshot(): string {
  if (typeof window === 'undefined') return 'hydrating';
  const runtimeConfig = (
    window as Window & {
      RUNTIME_CONFIG?: BangumiRuntimeConfig;
    }
  ).RUNTIME_CONFIG;
  return JSON.stringify([
    localStorage.getItem('animeDataSource'),
    localStorage.getItem('animeDataSourceBackup'),
    localStorage.getItem('animeCustomBaseUrl'),
    localStorage.getItem('animeImageBaseUrl'),
    runtimeConfig?.BANGUMI_DATA_SOURCE,
    runtimeConfig?.BANGUMI_IMAGE_BASE_URL,
    runtimeConfig?.BANGUMI_CUSTOM_BASE_URL,
    runtimeConfig?.BANGUMI_CUSTOM_IMAGE_BASE_URL,
  ]);
}

function subscribeBangumiImageSource(onChange: () => void) {
  window.addEventListener(BANGUMI_IMAGE_SOURCE_CHANGE_EVENT, onChange);
  window.addEventListener(LOCAL_SETTINGS_CHANGED, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(BANGUMI_IMAGE_SOURCE_CHANGE_EVENT, onChange);
    window.removeEventListener(LOCAL_SETTINGS_CHANGED, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function useBangumiImageSourceSnapshot(): string {
  return useSyncExternalStore(
    subscribeBangumiImageSource,
    getBangumiImageSourceSnapshot,
    () => 'hydrating'
  );
}

export function useBangumiMirror(enabled: boolean) {
  const mirror = useSyncExternalStore(
    enabled ? subscribeBangumiMirrors : noSubscription,
    enabled ? getCachedBangumiMirror : noMirror,
    noMirror
  );
  useEffect(() => {
    if (enabled && !mirror) void loadBangumiMirrors();
  }, [enabled, mirror]);
  return mirror;
}

export function useProcessedImageUrl(
  imageUrl: string,
  isAnimeImage = false
): string {
  const imageSourceSnapshot = useBangumiImageSourceSnapshot();
  const mirror = useBangumiMirror(usesBangumiMirrorForImage(imageUrl));
  if (
    (isBangumiImageUrl(imageUrl) || isAnimeImage) &&
    imageSourceSnapshot === 'hydrating'
  ) {
    return '';
  }
  if (!mirror && isBangumiImageWaitingForMirror(imageUrl)) {
    return '';
  }
  return processImageUrl(imageUrl, isAnimeImage);
}
