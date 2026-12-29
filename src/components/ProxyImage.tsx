'use client';

import React, { useEffect, useRef, useState } from 'react';

import { useProcessedImageUrl } from '@/hooks/useBangumiMirror';
import {
  clearBangumiImageFallbackCacheIfFailed,
  ensureBangumiImagePrimaryProbed,
  getBangumiImageFallbackUrl,
  processImageUrl,
  tryApplyBangumiImageFallback,
  tryApplyDoubanImageFallback,
} from '@/lib/utils';

interface ProxyImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  originalSrc: string;
  displaySrc?: string;
  isAnimeImage?: boolean;
  retryDelay?: number;
  retryOnError?: boolean;
}

const ProxyImage: React.FC<ProxyImageProps> = ({
  originalSrc,
  displaySrc,
  isAnimeImage = false,
  retryDelay = 2000,
  retryOnError = true,
  loading = 'lazy',
  decoding = 'async',
  onError,
  src: _src,
  ...props
}) => {
  const processedSrc = useProcessedImageUrl(
    displaySrc ? '' : originalSrc,
    isAnimeImage
  );
  const initialSrc = displaySrc || processedSrc;
  const [prevInitialSrc, setPrevInitialSrc] = useState(initialSrc);
  const [currentSrc, setCurrentSrc] = useState(initialSrc);
  const imgRef = useRef<HTMLImageElement | null>(null);

  if (prevInitialSrc !== initialSrc) {
    setPrevInitialSrc(initialSrc);
    setCurrentSrc(initialSrc);
  }

  useEffect(() => {
    const img = imgRef.current;
    if (img) {
      delete img.dataset.bangumiBackupFailed;
      delete img.dataset.bangumiBackupTried;
      delete img.dataset.doubanBackupTried;
      delete img.dataset.retried;
    }
  }, [initialSrc]);

  useEffect(() => {
    if (displaySrc) return;
    let cancelled = false;
    void (async () => {
      const reachable = await ensureBangumiImagePrimaryProbed(originalSrc);
      if (cancelled || reachable) return;
      setCurrentSrc(
        getBangumiImageFallbackUrl(originalSrc) ||
          processImageUrl(originalSrc, isAnimeImage)
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [displaySrc, originalSrc, isAnimeImage, processedSrc]);

  const handleError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    const img = e.currentTarget;

    if (tryApplyDoubanImageFallback(img, originalSrc)) {
      setCurrentSrc(img.src);
      return;
    }
    if (
      tryApplyBangumiImageFallback(img, originalSrc, setCurrentSrc, () => {
        if (img.isConnected) {
          onError?.(e);
        }
      })
    ) {
      return;
    }

    if (clearBangumiImageFallbackCacheIfFailed(img, originalSrc)) {
      setCurrentSrc(processImageUrl(originalSrc, isAnimeImage));
      return;
    }

    if (retryOnError && !img.dataset.retried) {
      img.dataset.retried = 'true';
      const failedSrc = img.src;
      window.setTimeout(() => {
        if (img.isConnected && img.src === failedSrc) {
          const retrySrc =
            displaySrc || processImageUrl(originalSrc, isAnimeImage);
          setCurrentSrc(retrySrc);
          img.src = retrySrc;
        }
      }, retryDelay);
      return;
    }

    onError?.(e);
  };

  return (
    <img
      {...props}
      ref={imgRef}
      src={currentSrc || undefined}
      loading={loading}
      decoding={decoding}
      onError={handleError}
    />
  );
};

export default ProxyImage;
