'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const TV_VOLUME_KEY = 'tv_player_volume';
const TV_MUTED_KEY = 'tv_player_muted';

export const REMOTE_KEY_DEDUPE_MS = 350;

function loadTVVolumeState() {
  if (typeof window === 'undefined') return { volume: 1, muted: false };

  const savedVolume = localStorage.getItem(TV_VOLUME_KEY);
  const parsedVolume = savedVolume === null ? NaN : Number(savedVolume);
  const volume = Number.isFinite(parsedVolume)
    ? Math.max(0, Math.min(1, parsedVolume))
    : 1;
  const savedMuted = localStorage.getItem(TV_MUTED_KEY);

  return {
    volume,
    muted: savedMuted === null ? volume <= 0 : savedMuted === 'true',
  };
}

export function useTVPlayerMediaControls(videoUrl: string) {
  const [initialVolumeState] = useState(loadTVVolumeState);
  const [muted, setMuted] = useState(initialVolumeState.muted);
  const [volume, setVolume] = useState(initialVolumeState.volume);
  const [showVolumeHint, setShowVolumeHint] = useState(false);

  const volumeHintTimerRef = useRef<number | null>(null);
  const menuKeyTimeRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    localStorage.setItem(TV_VOLUME_KEY, String(volume));
    localStorage.setItem(TV_MUTED_KEY, String(muted));
  }, [muted, volume]);

  useEffect(() => {
    if (!videoUrl) return;
    const raf = window.requestAnimationFrame(() => {
      const video = document.querySelector<HTMLVideoElement>(
        '[data-tv-player-root] video'
      );
      if (!video) return;
      video.volume = volume;
      video.muted = muted;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [muted, videoUrl, volume]);

  useEffect(() => {
    return () => {
      if (volumeHintTimerRef.current) {
        window.clearTimeout(volumeHintTimerRef.current);
      }
    };
  }, []);

  const setVideoVolume = useCallback((next: number) => {
    const safe = Math.max(0, Math.min(1, next));
    const video = document.querySelector<HTMLVideoElement>(
      '[data-tv-player-root] video'
    );
    if (video) {
      video.volume = safe;
      video.muted = safe <= 0;
    }
    setVolume(safe);
    setMuted(safe <= 0);
    setShowVolumeHint(true);
    if (volumeHintTimerRef.current) {
      window.clearTimeout(volumeHintTimerRef.current);
    }
    volumeHintTimerRef.current = window.setTimeout(
      () => setShowVolumeHint(false),
      1200
    );
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      const video = document.querySelector<HTMLVideoElement>(
        '[data-tv-player-root] video'
      );
      if (video) video.muted = next;
      return next;
    });
  }, []);

  const toggleFullscreen = useCallback(() => {
    const root = document.querySelector<HTMLElement>('[data-tv-player-root]');
    if (!root) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      root.requestFullscreen?.().catch(() => undefined);
    }
  }, []);

  const tryConsumeMenuKey = useCallback(() => {
    const now = Date.now();
    if (now - menuKeyTimeRef.current < REMOTE_KEY_DEDUPE_MS) return false;
    menuKeyTimeRef.current = now;
    return true;
  }, []);

  return {
    volume,
    muted,
    showVolumeHint,
    setVideoVolume,
    toggleMute,
    toggleFullscreen,
    tryConsumeMenuKey,
  };
}
