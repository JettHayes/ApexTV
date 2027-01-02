'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react';

import {
  type Anime4KController,
  type Anime4KModeConstructor,
  createAnime4KRenderer,
} from '@/lib/anime4k';
import { formatAppError, reportAppError } from '@/lib/app-error';

export interface Anime4KSurfaceController {
  handleSurfaceClick: (event: MouseEvent) => void;
  handleSurfaceDblClick: (event: MouseEvent) => void;
  syncTransform?: (flip?: string) => void;
}

interface Anime4KInstance {
  controller: Anime4KController;
  canvas: HTMLCanvasElement;
  handleCanvasClick: (event: MouseEvent) => void;
  handleCanvasDblClick: (event: MouseEvent) => void;
}

export interface UseAnime4KOptions {
  artPlayerRef: MutableRefObject<any>;
  getSurfaceController?: () => Anime4KSurfaceController | null;
}

export interface BuildAnime4KSettingsOptions {
  webGPUSupported: boolean;
  anime4kEnabledRef: MutableRefObject<boolean>;
  anime4kModeRef: MutableRefObject<string>;
  anime4kScaleRef: MutableRefObject<number>;
  toggleAnime4K: (enabled: boolean) => Promise<boolean>;
  changeAnime4KMode: (mode: string) => Promise<void>;
  changeAnime4KScale: (scale: number) => Promise<void>;
  /** 不支持 WebGPU 时是否仍保留「环境不支持」占位项 */
  showUnsupportedPlaceholder?: boolean;
}

const ANIME4K_ICON_SVG =
  '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 2L2 7v10c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V7l-10-5zm0 18c-4 0-7-3-7-7V9l7-3.5L19 9v4c0 4-3 7-7 7z" fill="var(--ptv-media-text)"/><path d="M10 12l2 2 4-4" stroke="var(--ptv-media-text)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const ANIME4K_MODES = [
  { html: 'ModeA (快速)', value: 'ModeA' },
  { html: 'ModeB (平衡)', value: 'ModeB' },
  { html: 'ModeC (质量)', value: 'ModeC' },
  { html: 'ModeAA (增强快速)', value: 'ModeAA' },
  { html: 'ModeBB (增强平衡)', value: 'ModeBB' },
  { html: 'ModeCA (最高质量)', value: 'ModeCA' },
] as const;

const ANIME4K_SCALES = [
  { html: '1.5x', value: '1.5', numeric: 1.5 },
  { html: '2.0x', value: '2.0', numeric: 2.0 },
  { html: '3.0x', value: '3.0', numeric: 3.0 },
  { html: '4.0x', value: '4.0', numeric: 4.0 },
] as const;

let webGPUAdapterPatched = false;

function patchWebGPURequestAdapterLimits() {
  if (webGPUAdapterPatched) return;
  if (typeof navigator === 'undefined' || !('gpu' in navigator)) return;

  const gpu = (navigator as any).gpu;
  if (!gpu || typeof gpu.requestAdapter !== 'function') return;

  // 修复 anime4k-webgpu 库的 buffer size 限制问题，只打一次补丁避免重复包装
  const originalRequestAdapter = gpu.requestAdapter.bind(gpu);
  gpu.requestAdapter = async (options?: any) => {
    const adapter = await originalRequestAdapter(options);
    if (!adapter) return adapter;

    const originalRequestDevice = adapter.requestDevice.bind(adapter);
    adapter.requestDevice = async (descriptor?: any) => {
      const adapterLimits = adapter.limits;
      const enhancedDescriptor = {
        ...descriptor,
        requiredLimits: {
          ...descriptor?.requiredLimits,
          maxBufferSize: Math.min(
            adapterLimits.maxBufferSize || 2147483648,
            2147483648
          ),
          maxStorageBufferBindingSize: Math.min(
            adapterLimits.maxStorageBufferBindingSize || 1073741824,
            1073741824
          ),
        },
      };

      return originalRequestDevice(enhancedDescriptor);
    };

    return adapter;
  };
  webGPUAdapterPatched = true;
}

function restoreVideoStyles(video?: HTMLVideoElement | null) {
  if (!video) return;
  video.style.opacity = '1';
  video.style.pointerEvents = 'auto';
  video.style.position = '';
  video.style.zIndex = '';
}

export function buildAnime4KSettings({
  webGPUSupported,
  anime4kEnabledRef,
  anime4kModeRef,
  anime4kScaleRef,
  toggleAnime4K,
  changeAnime4KMode,
  changeAnime4KScale,
  showUnsupportedPlaceholder = false,
}: BuildAnime4KSettingsOptions): any[] {
  if (!webGPUSupported) {
    if (!showUnsupportedPlaceholder) return [];
    return [
      {
        name: 'Anime4K超分',
        html: 'Anime4K超分',
        icon: ANIME4K_ICON_SVG,
        tooltip: '环境不支持',
        onClick: function () {
          return '环境不支持';
        },
      },
    ];
  }

  return [
    {
      name: 'Anime4K超分',
      html: 'Anime4K超分',
      icon: ANIME4K_ICON_SVG,
      switch: anime4kEnabledRef.current,
      onSwitch: async function (item: any) {
        const newVal = !item.switch;
        return toggleAnime4K(newVal);
      },
    },
    {
      name: '超分模式',
      html: '超分模式',
      selector: ANIME4K_MODES.map((m) => ({
        html: m.html,
        value: m.value,
        default: anime4kModeRef.current === m.value,
      })),
      onSelect: async function (item: any) {
        await changeAnime4KMode(item.value);
        return item.html;
      },
    },
    {
      name: '超分倍数',
      html: '超分倍数',
      selector: ANIME4K_SCALES.map((s) => ({
        html: s.html,
        value: s.value,
        default: anime4kScaleRef.current === s.numeric,
      })),
      onSelect: async function (item: any) {
        await changeAnime4KScale(parseFloat(item.value));
        return item.html;
      },
    },
  ];
}

export function useAnime4K({
  artPlayerRef,
  getSurfaceController,
}: UseAnime4KOptions) {
  const [webGPUSupported, setWebGPUSupported] = useState<boolean>(false);
  const [anime4kEnabled, setAnime4kEnabled] = useState<boolean>(false);
  const [anime4kMode, setAnime4kMode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('anime4k_mode');
      if (v !== null) return v;
    }
    return 'ModeA';
  });
  const [anime4kScale, setAnime4kScale] = useState<number>(() => {
    if (typeof window !== 'undefined') {
      const v = localStorage.getItem('anime4k_scale');
      if (v !== null) return parseFloat(v);
    }
    return 2.0;
  });

  const anime4kRef = useRef<Anime4KInstance | null>(null);
  const anime4kEnabledRef = useRef(anime4kEnabled);
  const anime4kModeRef = useRef(anime4kMode);
  const anime4kScaleRef = useRef(anime4kScale);
  const getSurfaceControllerRef = useRef(getSurfaceController);

  useEffect(() => {
    anime4kEnabledRef.current = anime4kEnabled;
    anime4kModeRef.current = anime4kMode;
    anime4kScaleRef.current = anime4kScale;
  }, [anime4kEnabled, anime4kMode, anime4kScale]);

  useEffect(() => {
    getSurfaceControllerRef.current = getSurfaceController;
  }, [getSurfaceController]);

  useEffect(() => {
    let alive = true;
    const checkWebGPUSupport = async () => {
      if (typeof navigator === 'undefined' || !('gpu' in navigator)) {
        if (alive) setWebGPUSupported(false);
        return;
      }

      try {
        patchWebGPURequestAdapterLimits();
        const adapter = await (navigator as any).gpu.requestAdapter();
        if (!alive) return;
        setWebGPUSupported(Boolean(adapter));
      } catch (err) {
        if (alive) setWebGPUSupported(false);
        reportAppError(err, '检测 WebGPU', { level: 'warn' });
      }
    };

    checkWebGPUSupport();
    return () => {
      alive = false;
    };
  }, []);

  const syncAnime4KCanvasFlip = useCallback(
    (flip?: string) => {
      const surfaceController = getSurfaceControllerRef.current?.();
      if (surfaceController?.syncTransform) {
        surfaceController.syncTransform(flip);
        return;
      }

      const canvas = anime4kRef.current?.canvas;
      if (!canvas) return;

      const currentFlip = flip || artPlayerRef.current?.flip || 'normal';
      canvas.style.transformOrigin = 'center center';
      canvas.style.transform =
        currentFlip === 'horizontal'
          ? 'scaleX(-1)'
          : currentFlip === 'vertical'
            ? 'scaleY(-1)'
            : 'none';
    },
    [artPlayerRef]
  );

  const cleanupAnime4K = useCallback(async () => {
    const instance = anime4kRef.current;
    if (!instance) return;

    try {
      instance.controller?.stop?.();
      instance.canvas.removeEventListener('click', instance.handleCanvasClick);
      instance.canvas.removeEventListener(
        'dblclick',
        instance.handleCanvasDblClick
      );
      if (instance.canvas.parentNode) {
        instance.canvas.parentNode.removeChild(instance.canvas);
      }

      anime4kRef.current = null;
      restoreVideoStyles(artPlayerRef.current?.video);
    } catch (err) {
      reportAppError(err, '清理Anime4K时', { level: 'warn' });
    }
  }, [artPlayerRef]);

  const initAnime4K = useCallback(async () => {
    if (!artPlayerRef.current?.video) return;

    let outputCanvas: HTMLCanvasElement | null = null;
    let handleCanvasClick: ((event: MouseEvent) => void) | null = null;
    let handleCanvasDblClick: ((event: MouseEvent) => void) | null = null;

    try {
      if (anime4kRef.current) {
        await cleanupAnime4K();
        // 等待旧实例完全停止，避免双重渲染
        await new Promise((resolve) => setTimeout(resolve, 100));
      }

      const video = artPlayerRef.current.video as HTMLVideoElement;

      if (!video.videoWidth || !video.videoHeight) {
        await new Promise<void>((resolve) => {
          const handler = () => {
            video.removeEventListener('loadedmetadata', handler);
            resolve();
          };
          video.addEventListener('loadedmetadata', handler);
          if (video.videoWidth && video.videoHeight) {
            video.removeEventListener('loadedmetadata', handler);
            resolve();
          }
        });
      }

      if (!video.videoWidth || !video.videoHeight) {
        throw new Error('无法获取视频尺寸');
      }

      const scale = anime4kScaleRef.current;
      outputCanvas = document.createElement('canvas');
      const container = artPlayerRef.current.template.$video.parentElement;

      outputCanvas.width = Math.floor(video.videoWidth * scale);
      outputCanvas.height = Math.floor(video.videoHeight * scale);

      if (
        !outputCanvas.width ||
        !outputCanvas.height ||
        !Number.isFinite(outputCanvas.width) ||
        !Number.isFinite(outputCanvas.height)
      ) {
        throw new Error(
          `outputCanvas尺寸无效: ${outputCanvas.width}x${outputCanvas.height}, scale: ${scale}`
        );
      }

      outputCanvas.style.position = 'absolute';
      outputCanvas.style.top = '0';
      outputCanvas.style.left = '0';
      outputCanvas.style.width = '100%';
      outputCanvas.style.height = '100%';
      outputCanvas.style.objectFit = 'contain';
      outputCanvas.style.cursor = 'pointer';
      outputCanvas.style.zIndex = '1';
      outputCanvas.style.backgroundColor = 'transparent';

      // 保持与原播放器一致的触控/桌面点击分流委托
      handleCanvasClick = (event: MouseEvent) => {
        const controller = getSurfaceControllerRef.current?.();
        if (controller) {
          controller.handleSurfaceClick(event);
          return;
        }
        if (artPlayerRef.current) {
          artPlayerRef.current.toggle();
        }
      };
      handleCanvasDblClick = (event: MouseEvent) => {
        const controller = getSurfaceControllerRef.current?.();
        if (controller) {
          controller.handleSurfaceDblClick(event);
          return;
        }
        if (artPlayerRef.current) {
          artPlayerRef.current.fullscreen = !artPlayerRef.current.fullscreen;
        }
      };
      outputCanvas.addEventListener('click', handleCanvasClick);
      outputCanvas.addEventListener('dblclick', handleCanvasDblClick);

      // 隐藏原始 video 元素（保留解码管线，避免 display:none 导致黑屏）
      video.style.opacity = '0';
      video.style.pointerEvents = 'none';
      video.style.position = 'absolute';
      video.style.zIndex = '-1';

      container.insertBefore(outputCanvas, video);

      const { ModeA, ModeB, ModeC, ModeAA, ModeBB, ModeCA } = await import(
        /* webpackChunkName: "anime4k-webgpu" */
        /* webpackMode: "lazy" */
        'anime4k-webgpu'
      );

      const modeMap: Record<string, Anime4KModeConstructor> = {
        ModeA: ModeA as unknown as Anime4KModeConstructor,
        ModeB: ModeB as unknown as Anime4KModeConstructor,
        ModeC: ModeC as unknown as Anime4KModeConstructor,
        ModeAA: ModeAA as unknown as Anime4KModeConstructor,
        ModeBB: ModeBB as unknown as Anime4KModeConstructor,
        ModeCA: ModeCA as unknown as Anime4KModeConstructor,
      };
      const modeName = anime4kModeRef.current;
      const ModeClass = modeMap[modeName] || modeMap.ModeA;

      const controller = await createAnime4KRenderer({
        video,
        canvas: outputCanvas,
        scale,
        pipelineClass: ModeClass,
      });

      anime4kRef.current = {
        controller,
        canvas: outputCanvas,
        handleCanvasClick,
        handleCanvasDblClick,
      };
      syncAnime4KCanvasFlip();

      if (artPlayerRef.current) {
        artPlayerRef.current.notice.show = `超分已启用 (${modeName}, ${scale}x)`;
      }
    } catch (err) {
      reportAppError(err, '初始化Anime4K');

      if (outputCanvas) {
        if (handleCanvasClick) {
          outputCanvas.removeEventListener('click', handleCanvasClick);
        }
        if (handleCanvasDblClick) {
          outputCanvas.removeEventListener('dblclick', handleCanvasDblClick);
        }
        if (outputCanvas.parentNode) {
          outputCanvas.parentNode.removeChild(outputCanvas);
        }
      }

      restoreVideoStyles(artPlayerRef.current?.video);

      if (artPlayerRef.current) {
        artPlayerRef.current.notice.show = formatAppError(err, '启用超分');
      }
      throw err;
    }
  }, [artPlayerRef, cleanupAnime4K, syncAnime4KCanvasFlip]);

  const toggleAnime4K = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      try {
        if (enabled) {
          if (!artPlayerRef.current?.video) {
            if (artPlayerRef.current) {
              artPlayerRef.current.notice.show = '视频未准备好，请稍后再试';
            }
            return false;
          }
          await initAnime4K();
        } else {
          await cleanupAnime4K();
        }
        anime4kEnabledRef.current = enabled;
        setAnime4kEnabled(enabled);
        localStorage.setItem('enable_anime4k', String(enabled));
        return enabled;
      } catch (err) {
        reportAppError(err, '切换超分状态');
        return !enabled;
      }
    },
    [artPlayerRef, cleanupAnime4K, initAnime4K]
  );

  const changeAnime4KMode = useCallback(
    async (mode: string) => {
      try {
        anime4kModeRef.current = mode;
        setAnime4kMode(mode);
        localStorage.setItem('anime4k_mode', mode);

        if (anime4kEnabledRef.current) {
          if (!artPlayerRef.current?.video) {
            if (artPlayerRef.current) {
              artPlayerRef.current.notice.show = '视频未准备好，请稍后再试';
            }
            return;
          }
          await cleanupAnime4K();
          await initAnime4K();
        }
      } catch (err) {
        reportAppError(err, '更改超分模式');
      }
    },
    [artPlayerRef, cleanupAnime4K, initAnime4K]
  );

  const changeAnime4KScale = useCallback(
    async (scale: number) => {
      try {
        anime4kScaleRef.current = scale;
        setAnime4kScale(scale);
        localStorage.setItem('anime4k_scale', scale.toString());

        if (anime4kEnabledRef.current) {
          if (!artPlayerRef.current?.video) {
            if (artPlayerRef.current) {
              artPlayerRef.current.notice.show = '视频未准备好，请稍后再试';
            }
            return;
          }
          await cleanupAnime4K();
          await initAnime4K();
        }
      } catch (err) {
        reportAppError(err, '更改超分倍数');
      }
    },
    [artPlayerRef, cleanupAnime4K, initAnime4K]
  );

  const getAnime4KCanvas = useCallback(
    () => anime4kRef.current?.canvas,
    []
  );

  const buildSettings = useCallback(
    (options?: { showUnsupportedPlaceholder?: boolean }) =>
      buildAnime4KSettings({
        webGPUSupported,
        anime4kEnabledRef,
        anime4kModeRef,
        anime4kScaleRef,
        toggleAnime4K,
        changeAnime4KMode,
        changeAnime4KScale,
        showUnsupportedPlaceholder: options?.showUnsupportedPlaceholder,
      }),
    [
      webGPUSupported,
      toggleAnime4K,
      changeAnime4KMode,
      changeAnime4KScale,
    ]
  );

  return {
    webGPUSupported,
    anime4kEnabled,
    anime4kMode,
    anime4kScale,
    anime4kEnabledRef,
    anime4kModeRef,
    anime4kScaleRef,
    initAnime4K,
    cleanupAnime4K,
    toggleAnime4K,
    changeAnime4KMode,
    changeAnime4KScale,
    syncAnime4KCanvasFlip,
    getAnime4KCanvas,
    buildSettings,
  };
}
