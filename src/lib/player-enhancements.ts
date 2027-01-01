export type VideoRotation = 0 | 90 | 180 | 270;
export type VideoFitMode =
  | 'contain'
  | 'cover'
  | 'fill'
  | '21:9'
  | '16:9'
  | '16:10'
  | '4:3'
  | '1:1'
  | '9:16';
export type VideoColorPreset = 'default' | 'night' | 'vivid' | 'warm';
export type SleepTimerMode = 'off' | 'episode' | 15 | 30 | 60;

export interface PlayerEnhancementOptions {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  art: any;
  isIOS: boolean;
  getAnime4KCanvas: () => HTMLCanvasElement | undefined;
  shouldDisableSeek: () => boolean;
  initialFitMode?: VideoFitMode;
  onFitModeChange?: (mode: VideoFitMode) => void;
}

export interface TouchTapController {
  markGestureEnd: () => void;
  handleSurfaceClick: (event: MouseEvent) => void;
  handleSurfaceDblClick: (event: MouseEvent) => void;
  destroy: () => void;
}

export interface TouchTapControllerOptions {
  isLocked?: () => boolean;
  onControlsShown?: () => void;
}

/**
 * 统一接管触控设备在播放画面上的轻点/双击交互：
 * - 单击仅切换控制栏显隐（不暂停视频），避免 ArtPlayer 因 UA 盲区（如鸿蒙 OpenHarmony、桌面版 UA 手机、平板）
 *   误判为桌面端导致单击画面直接暂停；
 * - 双击切换播放/暂停；
 * - 鼠标操作完全放行，保留桌面端单击播/停、双击全屏。
 */
export function attachTouchTapController(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  art: any,
  options?: TouchTapControllerOptions
): TouchTapController {
  const $player = art?.template?.$player as HTMLElement | undefined;
  const $video = art?.video as HTMLVideoElement | undefined;

  let lastTouchStartAt = 0;
  let lastTouchEndAt = 0;
  let lastGestureEndAt = 0;
  let controlsShownAtTouchStart = false;
  let lastTapAt = 0;
  let lastTapX = 0;
  let lastTapY = 0;
  let pendingHideTimer: number | null = null;
  let destroyed = false;

  const clearPendingHide = () => {
    if (pendingHideTimer !== null) {
      window.clearTimeout(pendingHideTimer);
      pendingHideTimer = null;
    }
  };

  const isRecentTouch = (now = Date.now()): boolean =>
    now - lastTouchEndAt < 650 ||
    (lastTouchStartAt > lastTouchEndAt && now - lastTouchStartAt < 900);

  const isTouchEvent = (event: Event): boolean => {
    const pointerType = (event as PointerEvent).pointerType;
    if (pointerType === 'touch') return true;
    return isRecentTouch();
  };

  const isLocked = (): boolean => Boolean(options?.isLocked?.() || art?.isLock);

  const handleTouchTap = (event: MouseEvent) => {
    const now = Date.now();
    try {
      art.isInput = false;
      art.isFocus = true;
    } catch {
      // ignore
    }

    if (isLocked() || now - lastGestureEndAt < 450) return;

    if (art?.contextmenu?.show) {
      art.contextmenu.show = false;
      return;
    }

    if (art?.setting?.show) {
      art.setting.show = false;
      if (art.controls) {
        art.controls.isHover = false;
        art.controls.timer = now;
      }
      return;
    }

    const dbClickTime = Number(art?.constructor?.DBCLICK_TIME) || 300;
    const isDoubleTap =
      lastTapAt > 0 &&
      now - lastTapAt <= dbClickTime &&
      Math.hypot(event.clientX - lastTapX, event.clientY - lastTapY) < 60;

    if (isDoubleTap) {
      clearPendingHide();
      lastTapAt = 0;
      try {
        void Promise.resolve(art.toggle?.()).catch(() => {});
      } catch {
        // ignore
      }
      if (art?.controls) {
        art.controls.isHover = false;
        art.controls.show = true;
        art.controls.timer = now;
      }
      options?.onControlsShown?.();
      return;
    }

    lastTapAt = now;
    lastTapX = event.clientX;
    lastTapY = event.clientY;
    clearPendingHide();

    if (art?.controls) {
      art.controls.isHover = false;
    }

    if (!controlsShownAtTouchStart) {
      if (art?.controls) {
        art.controls.show = true;
        art.controls.timer = now;
      }
      options?.onControlsShown?.();
      return;
    }

    pendingHideTimer = window.setTimeout(() => {
      pendingHideTimer = null;
      if (destroyed || isLocked() || art?.setting?.show) return;
      if (art?.controls) {
        art.controls.isHover = false;
        art.controls.show = false;
      }
    }, Math.min(dbClickTime, 260));
  };

  const onPlayerTouchStartCapture = (event: TouchEvent) => {
    if (destroyed) return;
    lastTouchStartAt = Date.now();
    if (
      event.target instanceof Element &&
      event.target.closest(
        '.art-bottom, .art-settings, .art-contextmenus, .apex-side-tools, .seek-buttons-container, button, input, a'
      )
    ) {
      clearPendingHide();
      return;
    }
    controlsShownAtTouchStart = Boolean(art?.controls?.show);
  };

  const onPlayerTouchEndCapture = () => {
    if (destroyed) return;
    lastTouchEndAt = Date.now();
  };

  const suppressSyntheticTouchHover = (event: Event) => {
    if (destroyed || !isRecentTouch()) return;
    event.stopImmediatePropagation();
  };

  const onVideoClickCapture = (event: MouseEvent) => {
    if (destroyed || !isTouchEvent(event)) return;
    event.stopImmediatePropagation();
    handleTouchTap(event);
  };

  const handleSurfaceClick = (event: MouseEvent) => {
    if (destroyed || isLocked()) return;
    if (isTouchEvent(event)) {
      event.stopImmediatePropagation();
      handleTouchTap(event);
      return;
    }
    try {
      void Promise.resolve(art?.toggle?.()).catch(() => {});
    } catch {
      // ignore
    }
  };

  const handleSurfaceDblClick = (event: MouseEvent) => {
    if (destroyed || isLocked()) return;
    if (isTouchEvent(event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (art) {
      art.fullscreen = !art.fullscreen;
    }
  };

  $player?.addEventListener('touchstart', onPlayerTouchStartCapture, {
    capture: true,
    passive: true,
  });
  $player?.addEventListener('touchend', onPlayerTouchEndCapture, {
    capture: true,
    passive: true,
  });
  $player?.addEventListener('touchcancel', onPlayerTouchEndCapture, {
    capture: true,
    passive: true,
  });
  $player?.addEventListener('mousemove', suppressSyntheticTouchHover, {
    capture: true,
    passive: true,
  });
  $player?.addEventListener('mouseenter', suppressSyntheticTouchHover, {
    capture: true,
    passive: true,
  });
  $video?.addEventListener('click', onVideoClickCapture, true);

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    clearPendingHide();
    $player?.removeEventListener('touchstart', onPlayerTouchStartCapture, true);
    $player?.removeEventListener('touchend', onPlayerTouchEndCapture, true);
    $player?.removeEventListener('touchcancel', onPlayerTouchEndCapture, true);
    $player?.removeEventListener('mousemove', suppressSyntheticTouchHover, true);
    $player?.removeEventListener('mouseenter', suppressSyntheticTouchHover, true);
    $video?.removeEventListener('click', onVideoClickCapture, true);
  };

  art?.on?.('destroy', destroy);

  return {
    markGestureEnd: () => {
      lastGestureEndAt = Date.now();
      clearPendingHide();
    },
    handleSurfaceClick,
    handleSurfaceDblClick,
    destroy,
  };
}

export interface PlayerEnhancementController {
  isLocked: () => boolean;
  setLocked: (locked: boolean, silent?: boolean) => void;
  toggleLocked: () => void;
  getRotation: () => VideoRotation;
  setRotation: (deg: VideoRotation, silent?: boolean) => void;
  cycleRotation: () => void;
  handleSmartRotate: () => Promise<void>;
  getFitMode: () => VideoFitMode;
  setFitMode: (mode: VideoFitMode, silent?: boolean) => void;
  getColorPreset: () => VideoColorPreset;
  setColorPreset: (preset: VideoColorPreset, silent?: boolean) => void;
  getSleepTimer: () => SleepTimerMode;
  setSleepTimer: (mode: SleepTimerMode, silent?: boolean) => void;
  consumeEpisodeEndStop: () => boolean;
  syncTransform: (flipOverride?: string) => void;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  attachHlsQualityLevels: (hls: any, hasExternalQualities: boolean) => void;
  reorderSettings: () => void;
  handleSurfaceClick: (event: MouseEvent) => void;
  handleSurfaceDblClick: (event: MouseEvent) => void;
  destroy: () => void;
}

export const ROTATION_LABELS: Record<VideoRotation, string> = {
  0: '0° (正常)',
  90: '90°',
  180: '180°',
  270: '270°',
};

export const FIT_MODE_LABELS: Record<VideoFitMode, string> = {
  contain: '默认适应',
  cover: '铺满去黑边',
  fill: '拉伸铺满',
  '21:9': '21:9',
  '16:9': '16:9',
  '16:10': '16:10',
  '4:3': '4:3',
  '1:1': '1:1',
  '9:16': '9:16',
};

const FIT_MODE_RATIOS: Partial<Record<VideoFitMode, number>> = {
  '21:9': 21 / 9,
  '16:9': 16 / 9,
  '16:10': 16 / 10,
  '4:3': 4 / 3,
  '1:1': 1,
  '9:16': 9 / 16,
};

const FIT_MODE_OPTIONS: VideoFitMode[] = [
  'contain',
  'cover',
  'fill',
  '21:9',
  '16:9',
  '16:10',
  '4:3',
  '1:1',
  '9:16',
];

export const COLOR_PRESET_LABELS: Record<VideoColorPreset, string> = {
  default: '默认原色',
  night: '夜间提亮',
  vivid: '影院鲜艳',
  warm: '护眼柔和',
};

export const SLEEP_TIMER_LABELS: Record<string, string> = {
  off: '关闭',
  episode: '播完本集',
  '15': '15 分钟',
  '30': '30 分钟',
  '60': '60 分钟',
};

const COLOR_PRESET_FILTERS: Record<VideoColorPreset, string> = {
  default: '',
  night: 'brightness(1.22) contrast(1.06) saturate(1.06)',
  vivid: 'contrast(1.1) saturate(1.24)',
  warm: 'brightness(0.96) contrast(0.95) sepia(0.14) saturate(0.92)',
};

// 播放器齿轮设置项逻辑分组排序（高频观影 → 画面画质 → 定时与跳过 → 弹幕 → 超分 → 过滤与步进）
const SETTING_ORDER: Record<string, number> = {
  'apex-hls-quality': 10,
  '清晰度': 10,
  'playback-rate': 20,
  '播放速度': 20,
  'subtitle-selector': 30,
  '字幕': 30,
  'subtitle-size': 35,
  '字幕大小': 35,
  'apex-video-fit': 40,
  '画面比例': 40,
  'apex-video-color': 45,
  '画面观感': 45,
  'apex-video-rotation': 50,
  '画面旋转': 50,
  'flip': 55,
  '画面翻转': 55,
  'apex-sleep-timer': 60,
  '睡眠定时': 60,
  'auto-play-next': 62,
  '自动连播': 62,
  '跳过片头片尾': 70,
  '跳过配置': 75,
  '弹幕热力': 80,
  'danmaku-filter': 85,
  '弹幕过滤': 85,
  'Anime4K超分': 90,
  '超分模式': 95,
  '超分倍数': 100,
  'ad-block': 110,
  '去广告': 110,
  '快进/倒退时间': 120,
  '快捷快进配置': 125,
};

const ICON_UNLOCKED = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>`;
const ICON_LOCKED = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
const ICON_ROTATE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>`;
const ICON_BRIGHTNESS = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`;
const ICON_VOLUME = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;
const ICON_SEEK = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 19 22 12 13 5 13 19"/><polygon points="2 19 11 12 2 5 2 19"/></svg>`;

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function createPlayerEnhancements(
  options: PlayerEnhancementOptions
): PlayerEnhancementController {
  const {
    art,
    isIOS,
    getAnime4KCanvas,
    shouldDisableSeek,
    initialFitMode = 'contain',
    onFitModeChange,
  } = options;

  let locked = false;
  let rotation: VideoRotation = 0;
  let fitMode: VideoFitMode = initialFitMode;
  let colorPreset: VideoColorPreset = 'default';
  let brightness = 1;
  let sleepTimerMode: SleepTimerMode = 'off';
  let sleepTimeoutId: number | null = null;
  let lockAwakeTimeoutId: number | null = null;
  let hudFadeTimeoutId: number | null = null;
  let controlsHideTimeoutId: number | null = null;
  let destroyed = false;

  const $player = art.template?.$player as HTMLElement | undefined;
  const $video = art.video as HTMLVideoElement | undefined;

  let sideToolsEl: HTMLElement | null = null;
  let lockBtnEl: HTMLButtonElement | null = null;
  let rotateBtnEl: HTMLButtonElement | null = null;
  let rotateBadgeEl: HTMLElement | null = null;
  let shieldEl: HTMLElement | null = null;
  let hudEl: HTMLElement | null = null;
  let hudIconEl: HTMLElement | null = null;
  let hudTextEl: HTMLElement | null = null;
  let hudFillEl: HTMLElement | null = null;
  let hudBarWrapEl: HTMLElement | null = null;

  const cleanups: Array<() => void> = [];

  const showNotice = (msg: string) => {
    try {
      if (art?.notice) art.notice.show = msg;
    } catch {
      // ignore
    }
  };

  const updateSettingTooltip = (name: string, text: string) => {
    try {
      art?.setting?.update?.({ name, tooltip: text });
    } catch {
      // ignore
    }
  };

  const buildRotationSelector = (activeDeg: VideoRotation) =>
    ([0, 90, 180, 270] as VideoRotation[]).map((deg) => ({
      default: deg === activeDeg,
      html: ROTATION_LABELS[deg],
      value: deg,
    }));

  const buildSleepTimerSelector = (activeMode: SleepTimerMode) =>
    (['off', 'episode', 15, 30, 60] as SleepTimerMode[]).map((mode) => ({
      default: mode === activeMode,
      html: SLEEP_TIMER_LABELS[String(mode)],
      value: mode,
    }));

  const computeFilterString = (): string => {
    const parts: string[] = [];
    if (Math.abs(brightness - 1) > 0.015) {
      parts.push(`brightness(${brightness.toFixed(2)})`);
    }
    const presetFilter = COLOR_PRESET_FILTERS[colorPreset];
    if (presetFilter) parts.push(presetFilter);
    return parts.join(' ');
  };

  const syncTransform = (flipOverride?: string) => {
    if (destroyed || !$player || !$video) return;

    const currentFlip = flipOverride || art.flip || 'normal';
    const cw = $player.clientWidth || $video.clientWidth || 16;
    const ch = $player.clientHeight || $video.clientHeight || 9;
    const vw = $video.videoWidth || 16;
    const vh = $video.videoHeight || 9;

    const isQuarterTurn = rotation === 90 || rotation === 270;
    let objectFit: string = 'contain';
    let scaleX = 1;
    let scaleY = 1;

    if (!isQuarterTurn) {
      if (fitMode === 'cover') {
        objectFit = 'cover';
      } else if (fitMode === 'fill') {
        objectFit = 'fill';
      }
    }

    if (isQuarterTurn) {
      const baseScale = Math.min(cw / vw, ch / vh);
      const renderedW = Math.max(1, vw * baseScale);
      const renderedH = Math.max(1, vh * baseScale);
      const targetRatio = FIT_MODE_RATIOS[fitMode];

      if (fitMode === 'fill') {
        scaleX = ch / renderedW;
        scaleY = cw / renderedH;
      } else if (fitMode === 'cover') {
        const fitScale = Math.max(cw / renderedH, ch / renderedW);
        scaleX = fitScale;
        scaleY = fitScale;
      } else if (targetRatio) {
        const rotatedSourceRatio = vh / vw;
        let sx = 1;
        let sy = 1;
        if (Number.isFinite(rotatedSourceRatio) && rotatedSourceRatio > 0) {
          const stretch = targetRatio / rotatedSourceRatio;
          if (stretch > 1) {
            sy = stretch;
          } else {
            sx = 1 / stretch;
          }
        }
        const rotW = renderedH * sy;
        const rotH = renderedW * sx;
        const fitScale = Math.min(cw / Math.max(1, rotW), ch / Math.max(1, rotH));
        scaleX = sx * fitScale;
        scaleY = sy * fitScale;
      } else {
        const fitScale = Math.min(cw / renderedH, ch / renderedW);
        scaleX = fitScale;
        scaleY = fitScale;
      }
    } else if (FIT_MODE_RATIOS[fitMode]) {
      const targetRatio = FIT_MODE_RATIOS[fitMode]!;
      const sourceRatio = vw / vh;
      if (Number.isFinite(sourceRatio) && sourceRatio > 0) {
        const stretch = targetRatio / sourceRatio;
        if (stretch > 1) {
          scaleX = stretch;
        } else {
          scaleY = 1 / stretch;
        }
        // 确保拉伸后仍完整落在容器内
        const baseScale = Math.min(cw / vw, ch / vh);
        const rw = vw * baseScale * scaleX;
        const rh = vh * baseScale * scaleY;
        const clampRatio = Math.min(1, cw / Math.max(1, rw), ch / Math.max(1, rh));
        scaleX *= clampRatio;
        scaleY *= clampRatio;
      }
    }

    if (currentFlip === 'horizontal') scaleX = -scaleX;
    if (currentFlip === 'vertical') scaleY = -scaleY;

    const transformParts: string[] = [];
    if (rotation !== 0) transformParts.push(`rotate(${rotation}deg)`);
    if (Math.abs(scaleX - 1) > 0.002 || Math.abs(scaleY - 1) > 0.002) {
      transformParts.push(`scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`);
    }
    const transformValue = transformParts.length ? transformParts.join(' ') : 'none';
    const filterValue = computeFilterString() || 'none';

    const applyToElement = (el: HTMLElement | undefined) => {
      if (!el) return;
      el.style.objectFit = objectFit;
      el.style.transformOrigin = 'center center';
      el.style.transform = transformValue;
      el.style.filter = filterValue;
    };

    applyToElement($video);
    applyToElement(getAnime4KCanvas());
  };

  const syncSideButtonUI = () => {
    if (lockBtnEl) {
      lockBtnEl.innerHTML = locked ? ICON_LOCKED : ICON_UNLOCKED;
      lockBtnEl.classList.toggle('is-locked', locked);
      lockBtnEl.setAttribute('aria-pressed', String(locked));
      lockBtnEl.setAttribute('aria-label', locked ? '解锁播放器画面' : '锁定播放器画面');
      lockBtnEl.title = locked ? '点击解锁画面 (L)' : '锁定画面防误触 (L)';
    }
    if (rotateBtnEl) {
      rotateBtnEl.classList.toggle('is-active', rotation !== 0);
      rotateBtnEl.setAttribute(
        'aria-label',
        rotation === 0 ? '旋转画面' : `旋转画面（当前 ${rotation}°）`
      );
      rotateBtnEl.title =
        rotation === 0 ? '旋转画面 / 切换方向 (Shift+R)' : `当前旋转 ${rotation}°，点击继续旋转`;
    }
    if (rotateBadgeEl) {
      rotateBadgeEl.textContent = rotation === 0 ? '' : `${rotation}°`;
      rotateBadgeEl.hidden = rotation === 0;
    }
    if ($player) {
      $player.classList.toggle('apex-player-locked', locked);
    }
  };

  const wakeLockButton = () => {
    if (!sideToolsEl || !locked) return;
    sideToolsEl.classList.add('is-lock-awake');
    if (lockAwakeTimeoutId !== null) window.clearTimeout(lockAwakeTimeoutId);
    lockAwakeTimeoutId = window.setTimeout(() => {
      lockAwakeTimeoutId = null;
      sideToolsEl?.classList.remove('is-lock-awake');
    }, 3000);
  };

  const syncControlsVisibility = () => {
    if (!sideToolsEl || !$player) return;
    if (locked) {
      sideToolsEl.classList.remove('is-visible');
      return;
    }
    const controlShown =
      $player.classList.contains('art-control-show') ||
      $player.classList.contains('art-hover');
    sideToolsEl.classList.toggle('is-visible', controlShown);
  };

  const bumpSideToolsVisible = () => {
    if (!sideToolsEl || locked) return;
    sideToolsEl.classList.add('is-visible');
    if (controlsHideTimeoutId !== null) window.clearTimeout(controlsHideTimeoutId);
    controlsHideTimeoutId = window.setTimeout(() => {
      controlsHideTimeoutId = null;
      syncControlsVisibility();
    }, 3200);
  };

  const showGestureHud = (
    iconHtml: string,
    text: string,
    percent: number | null,
    autoHide = false
  ) => {
    if (!hudEl || !hudIconEl || !hudTextEl || !hudFillEl || !hudBarWrapEl) return;
    hudIconEl.innerHTML = iconHtml;
    hudTextEl.textContent = text;
    if (percent === null) {
      hudBarWrapEl.hidden = true;
    } else {
      hudBarWrapEl.hidden = false;
      hudFillEl.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }
    hudEl.classList.add('is-visible');
    if (hudFadeTimeoutId !== null) {
      window.clearTimeout(hudFadeTimeoutId);
      hudFadeTimeoutId = null;
    }
    if (autoHide) {
      hudFadeTimeoutId = window.setTimeout(() => {
        hudFadeTimeoutId = null;
        hudEl?.classList.remove('is-visible');
      }, 450);
    }
  };

  const hideGestureHudDelayed = () => {
    if (!hudEl) return;
    if (hudFadeTimeoutId !== null) window.clearTimeout(hudFadeTimeoutId);
    hudFadeTimeoutId = window.setTimeout(() => {
      hudFadeTimeoutId = null;
      hudEl?.classList.remove('is-visible');
    }, 420);
  };

  const setLocked = (next: boolean, silent = false) => {
    if (destroyed || locked === next) return;
    locked = next;
    if (lockAwakeTimeoutId !== null) {
      window.clearTimeout(lockAwakeTimeoutId);
      lockAwakeTimeoutId = null;
    }
    if (locked) {
      try {
        if (art.setting) art.setting.show = false;
        if (art.controls) art.controls.show = false;
      } catch {
        // ignore
      }
      syncSideButtonUI();
      wakeLockButton();
      if (!silent) showNotice('已锁定画面，轻点屏幕可唤出解锁');
    } else {
      sideToolsEl?.classList.remove('is-lock-awake');
      syncSideButtonUI();
      try {
        if (art.controls) art.controls.show = true;
      } catch {
        // ignore
      }
      bumpSideToolsVisible();
      if (!silent) showNotice('已解锁画面');
    }
  };

  const toggleLocked = () => setLocked(!locked);

  const setRotation = (deg: VideoRotation, silent = false) => {
    if (destroyed) return;
    rotation = deg;
    syncTransform();
    syncSideButtonUI();
    try {
      art?.setting?.update?.({
        name: 'apex-video-rotation',
        tooltip: ROTATION_LABELS[deg],
        selector: buildRotationSelector(deg),
      });
    } catch {
      updateSettingTooltip('apex-video-rotation', ROTATION_LABELS[deg]);
    }
    if (!silent) {
      showNotice(deg === 0 ? '画面已恢复正常方向' : `画面已旋转 ${deg}°`);
    }
  };

  const cycleRotation = () => {
    const next = ((rotation + 90) % 360) as VideoRotation;
    setRotation(next);
  };

  const handleSmartRotate = async () => {
    if (destroyed || locked) return;
    const isTouchOrCompact =
      window.matchMedia('(pointer: coarse), (hover: none)').matches ||
      Math.min(window.innerWidth, window.innerHeight) < 900;
    const isNativeFs = Boolean(art.fullscreen || document.fullscreenElement);
    const orientation =
      typeof screen !== 'undefined'
        ? (screen.orientation as ScreenOrientation & {
            lock?: (orientation: string) => Promise<void>;
          })
        : undefined;

    if (
      !isIOS &&
      isTouchOrCompact &&
      isNativeFs &&
      orientation &&
      typeof orientation.lock === 'function'
    ) {
      const currentlyLandscape =
        orientation.type?.startsWith('landscape') ??
        window.innerWidth > window.innerHeight;
      const target = currentlyLandscape ? 'portrait-primary' : 'landscape-primary';
      try {
        await orientation.lock(target);
        showNotice(currentlyLandscape ? '已切换为竖屏方向' : '已切换为横屏方向');
        window.setTimeout(() => syncTransform(), 120);
        return;
      } catch {
        // 浏览器拒绝或不支持系统方向锁时，无感降级为画面 90° 旋转
      }
    }

    cycleRotation();
  };

  const setFitMode = (mode: VideoFitMode, silent = false) => {
    if (destroyed) return;
    fitMode = mode;
    onFitModeChange?.(mode);
    syncTransform();
    try {
      art?.setting?.update?.({
        name: 'apex-video-fit',
        tooltip: FIT_MODE_LABELS[mode],
        selector: FIT_MODE_OPTIONS.map((item) => ({
          default: item === mode,
          html: FIT_MODE_LABELS[item],
          value: item,
        })),
      });
    } catch {
      updateSettingTooltip('apex-video-fit', FIT_MODE_LABELS[mode]);
    }
    if (!silent) showNotice(`画面比例：${FIT_MODE_LABELS[mode]}`);
  };

  const setColorPreset = (preset: VideoColorPreset, silent = false) => {
    if (destroyed) return;
    colorPreset = preset;
    syncTransform();
    updateSettingTooltip('apex-video-color', COLOR_PRESET_LABELS[preset]);
    if (!silent) showNotice(`画面观感：${COLOR_PRESET_LABELS[preset]}`);
  };

  const clearSleepTimeout = () => {
    if (sleepTimeoutId !== null) {
      window.clearTimeout(sleepTimeoutId);
      sleepTimeoutId = null;
    }
  };

  const syncSleepTimerSetting = (mode: SleepTimerMode) => {
    try {
      art?.setting?.update?.({
        name: 'apex-sleep-timer',
        tooltip: SLEEP_TIMER_LABELS[String(mode)] || '关闭',
        selector: buildSleepTimerSelector(mode),
      });
    } catch {
      updateSettingTooltip('apex-sleep-timer', SLEEP_TIMER_LABELS[String(mode)] || '关闭');
    }
  };

  const setSleepTimer = (mode: SleepTimerMode, silent = false) => {
    if (destroyed) return;
    clearSleepTimeout();
    sleepTimerMode = mode;
    syncSleepTimerSetting(mode);

    if (mode === 'off') {
      if (!silent) showNotice('已关闭睡眠定时');
      return;
    }
    if (mode === 'episode') {
      if (!silent) showNotice('睡眠定时：播完本集后自动暂停');
      return;
    }

    const ms = mode * 60 * 1000;
    sleepTimeoutId = window.setTimeout(() => {
      sleepTimeoutId = null;
      sleepTimerMode = 'off';
      syncSleepTimerSetting('off');
      if (!destroyed && art && !art.paused) {
        art.pause();
        showNotice(`睡眠定时（${mode} 分钟）已到，已自动暂停播放`);
      }
    }, ms);

    if (!silent) showNotice(`睡眠定时：${mode} 分钟后自动暂停`);
  };

  const consumeEpisodeEndStop = (): boolean => {
    if (sleepTimerMode !== 'episode') return false;
    sleepTimerMode = 'off';
    clearSleepTimeout();
    syncSleepTimerSetting('off');
    try {
      art?.pause?.();
    } catch {
      // ignore
    }
    showNotice('本集已播完，睡眠定时已暂停播放');
    return true;
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const attachHlsQualityLevels = (hls: any, hasExternalQualities: boolean) => {
    if (destroyed || hasExternalQualities || !hls?.levels || hls.levels.length <= 1) return;
    try {
      const seenHeights = new Set<number>();
      const levelItems: Array<{ html: string; levelIndex: number; height: number }> = [];
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      hls.levels.forEach((lvl: any, index: number) => {
        const height = Number(lvl?.height) || 0;
        const label = height > 0 ? `${height}P` : lvl?.name || `清晰度 ${index + 1}`;
        if (height > 0) {
          if (seenHeights.has(height)) return;
          seenHeights.add(height);
        }
        levelItems.push({ html: label, levelIndex: index, height });
      });
      if (levelItems.length <= 1) return;
      levelItems.sort((a, b) => b.height - a.height);

      const selector = [
        { default: true, html: '自动', levelIndex: -1 },
        ...levelItems.map((item) => ({
          html: item.html,
          levelIndex: item.levelIndex,
        })),
      ];

      const settingConfig = {
        name: 'apex-hls-quality',
        html: '清晰度',
        tooltip: '自动',
        icon: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="3"/><path d="M7 9v6"/><path d="M11 9v6"/><path d="M7 12h4"/><path d="M15 9h1.5a1.5 1.5 0 0 1 0 3H15v3"/></svg>`,
        selector,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        onSelect: (item: any) => {
          hls.currentLevel = item.levelIndex;
          showNotice(`清晰度已切换为：${item.html}`);
          return item.html;
        },
      };

      const existing = art.setting?.find?.('apex-hls-quality');
      if (existing) {
        art.setting.update(settingConfig);
      } else {
        art.setting.add(settingConfig);
      }
      reorderSettings();
    } catch {
      // ignore
    }
  };

  const reorderSettings = () => {
    if (destroyed) return;
    try {
      const setting = art?.setting;
      const rootOption = setting?.option;
      if (!Array.isArray(rootOption) || rootOption.length <= 1) return;

      const getRank = (item: { name?: string; html?: string }, fallbackIdx: number) => {
        if (item?.name && item.name in SETTING_ORDER) return SETTING_ORDER[item.name];
        const htmlKey = typeof item?.html === 'string' ? item.html.trim() : '';
        if (htmlKey && htmlKey in SETTING_ORDER) return SETTING_ORDER[htmlKey];
        return 500 + fallbackIdx;
      };

      const decorated = rootOption.map((item, idx) => ({
        item,
        rank: getRank(item, idx),
        idx,
      }));
      decorated.sort((a, b) => a.rank - b.rank || a.idx - b.idx);

      rootOption.splice(
        0,
        rootOption.length,
        ...decorated.map((entry) => entry.item)
      );

      const $rootPanel = setting.cache?.get?.(rootOption) as HTMLElement | undefined;
      if ($rootPanel) {
        decorated.forEach(({ item }) => {
          if (item?.$item instanceof HTMLElement) {
            $rootPanel.appendChild(item.$item);
          }
        });
      }
    } catch {
      // ignore
    }
  };

  // 直接挂载到 $player（z-index: 65），避免被 .art-mask (40) 遮挡，同时位于 .art-settings (70) 之下
  if ($player) {
    const container = document.createElement('div');
    container.className = 'apex-player-enhancements';
    container.innerHTML = `
      <div class="apex-lock-shield" aria-hidden="true"></div>
      <div class="apex-side-tools" role="group" aria-label="画面锁定与旋转">
        <button type="button" class="apex-side-btn apex-side-btn--lock" aria-label="锁定播放器画面" aria-pressed="false" title="锁定画面防误触 (L)">
          ${ICON_UNLOCKED}
        </button>
        <button type="button" class="apex-side-btn apex-side-btn--rotate" aria-label="旋转画面" title="旋转画面 / 切换方向 (Shift+R)">
          ${ICON_ROTATE}
          <span class="apex-side-badge" hidden></span>
        </button>
      </div>
      <div class="apex-gesture-hud" role="status" aria-live="polite">
        <span class="apex-gesture-hud-icon"></span>
        <span class="apex-gesture-hud-text"></span>
        <span class="apex-gesture-hud-bar" hidden><span class="apex-gesture-hud-fill"></span></span>
      </div>
    `;
    $player.appendChild(container);

    shieldEl = container.querySelector('.apex-lock-shield');
    sideToolsEl = container.querySelector('.apex-side-tools');
    lockBtnEl = container.querySelector('.apex-side-btn--lock');
    rotateBtnEl = container.querySelector('.apex-side-btn--rotate');
    rotateBadgeEl = container.querySelector('.apex-side-badge');
    hudEl = container.querySelector('.apex-gesture-hud');
    hudIconEl = container.querySelector('.apex-gesture-hud-icon');
    hudTextEl = container.querySelector('.apex-gesture-hud-text');
    hudBarWrapEl = container.querySelector('.apex-gesture-hud-bar');
    hudFillEl = container.querySelector('.apex-gesture-hud-fill');

    const stopBubble = (e: Event) => {
      e.stopPropagation();
    };

    const onLockClick = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      toggleLocked();
    };

    const onRotateClick = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      void handleSmartRotate();
    };

    lockBtnEl?.addEventListener('click', onLockClick);
    rotateBtnEl?.addEventListener('click', onRotateClick);
    sideToolsEl?.addEventListener('pointerdown', stopBubble);
    sideToolsEl?.addEventListener('dblclick', stopBubble);
    sideToolsEl?.addEventListener('touchstart', stopBubble, { passive: true });

    // 锁屏拦截罩：拦截一切交互并支持轻点唤出解锁钮
    let shieldDownX = 0;
    let shieldDownY = 0;
    const onShieldDown = (e: PointerEvent) => {
      if (!locked) return;
      e.preventDefault();
      e.stopPropagation();
      shieldDownX = e.clientX;
      shieldDownY = e.clientY;
    };
    const onShieldUp = (e: PointerEvent) => {
      if (!locked) return;
      e.preventDefault();
      e.stopPropagation();
      if (Math.hypot(e.clientX - shieldDownX, e.clientY - shieldDownY) < 14) {
        wakeLockButton();
      }
    };
    const blockWhileLocked = (e: Event) => {
      if (!locked) return;
      e.preventDefault();
      e.stopPropagation();
    };

    shieldEl?.addEventListener('pointerdown', onShieldDown);
    shieldEl?.addEventListener('pointerup', onShieldUp);
    shieldEl?.addEventListener('click', blockWhileLocked);
    shieldEl?.addEventListener('dblclick', blockWhileLocked);
    shieldEl?.addEventListener('contextmenu', blockWhileLocked);
    shieldEl?.addEventListener('touchmove', blockWhileLocked, { passive: false });

    cleanups.push(() => {
      lockBtnEl?.removeEventListener('click', onLockClick);
      rotateBtnEl?.removeEventListener('click', onRotateClick);
      sideToolsEl?.removeEventListener('pointerdown', stopBubble);
      sideToolsEl?.removeEventListener('dblclick', stopBubble);
      sideToolsEl?.removeEventListener('touchstart', stopBubble);
      shieldEl?.removeEventListener('pointerdown', onShieldDown);
      shieldEl?.removeEventListener('pointerup', onShieldUp);
      shieldEl?.removeEventListener('click', blockWhileLocked);
      shieldEl?.removeEventListener('dblclick', blockWhileLocked);
      shieldEl?.removeEventListener('contextmenu', blockWhileLocked);
      shieldEl?.removeEventListener('touchmove', blockWhileLocked);
      container.remove();
    });

    syncSideButtonUI();
    syncControlsVisibility();
  }

  // 注入 ArtPlayer 齿轮设置项：画面旋转 / 画面比例 / 画面观感 / 睡眠定时
  try {
    art.setting.add({
      name: 'apex-video-rotation',
      html: '画面旋转',
      tooltip: ROTATION_LABELS[rotation],
      icon: ICON_ROTATE,
      selector: buildRotationSelector(rotation),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onSelect: (item: any) => {
        setRotation(item.value as VideoRotation);
        return item.html;
      },
    });

    art.setting.add({
      name: 'apex-video-fit',
      html: '画面比例',
      tooltip: FIT_MODE_LABELS[fitMode],
      icon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 9H6v2"/><path d="M16 15h2v-2"/></svg>`,
      selector: FIT_MODE_OPTIONS.map(
        (mode) => ({
          default: mode === fitMode,
          html: FIT_MODE_LABELS[mode],
          value: mode,
        })
      ),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onSelect: (item: any) => {
        setFitMode(item.value as VideoFitMode);
        return item.html;
      },
    });

    art.setting.add({
      name: 'apex-video-color',
      html: '画面观感',
      tooltip: COLOR_PRESET_LABELS[colorPreset],
      icon: ICON_BRIGHTNESS,
      selector: (['default', 'night', 'vivid', 'warm'] as VideoColorPreset[]).map(
        (preset) => ({
          default: preset === 'default',
          html: COLOR_PRESET_LABELS[preset],
          value: preset,
        })
      ),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onSelect: (item: any) => {
        setColorPreset(item.value as VideoColorPreset);
        return item.html;
      },
    });

    art.setting.add({
      name: 'apex-sleep-timer',
      html: '睡眠定时',
      tooltip: SLEEP_TIMER_LABELS[String(sleepTimerMode)],
      icon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 1.5"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/></svg>`,
      selector: buildSleepTimerSelector(sleepTimerMode),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onSelect: (item: any) => {
        setSleepTimer(item.value as SleepTimerMode);
        return item.html;
      },
    });
    reorderSettings();
  } catch {
    // ignore if setting panel disabled
  }

  // 触控单击切控制栏、双击播/停（不依赖 ArtPlayer UA 判定）
  const touchTapController = attachTouchTapController(art, {
    isLocked: () => locked,
    onControlsShown: bumpSideToolsVisible,
  });
  cleanups.push(() => touchTapController.destroy());

  // 移动端 / 平板单指触控手势（左半屏亮度、右半屏音量[iOS降级亮度]、横滑进度）
  if ($player) {
    let gestureMode: 'none' | 'seek' | 'brightness' | 'volume' = 'none';
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let targetTime = 0;
    let startVolume = 0.7;
    let startBrightness = 1;
    let tracking = false;

    const isIgnoredTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof Element)) return true;
      return Boolean(
        target.closest(
          '.art-bottom, .art-settings, .art-contextmenus, .apex-side-tools, .seek-buttons-container, button, input, a'
        )
      );
    };

    const onTouchStart = (e: TouchEvent) => {
      if (destroyed || locked || e.touches.length !== 1 || isIgnoredTarget(e.target)) {
        tracking = false;
        gestureMode = 'none';
        return;
      }
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = art.currentTime || 0;
      targetTime = startTime;
      startVolume = typeof art.volume === 'number' ? art.volume : 0.7;
      startBrightness = brightness;
      gestureMode = 'none';
      tracking = true;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || destroyed || locked) return;
      if (e.touches.length !== 1) {
        tracking = false;
        gestureMode = 'none';
        hideGestureHudDelayed();
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);

      if (gestureMode === 'none') {
        if (Math.max(absX, absY) < 14) return;
        const rect = $player.getBoundingClientRect();
        if (absX > absY * 1.2) {
          if (shouldDisableSeek() || !art.duration || !Number.isFinite(art.duration)) {
            tracking = false;
            return;
          }
          gestureMode = 'seek';
        } else {
          const onLeftHalf = startX - rect.left < rect.width / 2;
          gestureMode = onLeftHalf || isIOS ? 'brightness' : 'volume';
        }
      }

      e.preventDefault();
      const rect = $player.getBoundingClientRect();

      if (gestureMode === 'seek') {
        const duration = art.duration || 0;
        const span = Math.max(30, Math.min(180, duration * 0.25));
        const deltaSec = (dx / Math.max(200, rect.width)) * span;
        targetTime = Math.max(0, Math.min(duration, startTime + deltaSec));
        const signed = Math.round(targetTime - startTime);
        const signLabel = signed >= 0 ? `+${signed}s` : `${signed}s`;
        showGestureHud(
          ICON_SEEK,
          `${formatClock(targetTime)} / ${formatClock(duration)} (${signLabel})`,
          duration > 0 ? (targetTime / duration) * 100 : null
        );
      } else if (gestureMode === 'brightness') {
        const delta = (-dy / Math.max(180, rect.height * 0.65)) * 1.05;
        brightness = Math.max(0.35, Math.min(1.4, startBrightness + delta));
        syncTransform();
        const pct = Math.round(((brightness - 0.35) / (1.4 - 0.35)) * 100);
        showGestureHud(ICON_BRIGHTNESS, `亮度 ${Math.round(brightness * 100)}%`, pct);
      } else if (gestureMode === 'volume') {
        const delta = -dy / Math.max(180, rect.height * 0.65);
        const nextVol = Math.max(0, Math.min(1, startVolume + delta));
        art.volume = Math.round(nextVol * 100) / 100;
        const pct = Math.round(art.volume * 100);
        showGestureHud(ICON_VOLUME, `音量 ${pct}%`, pct);
      }
    };

    const onTouchEnd = () => {
      if (!tracking) return;
      if (gestureMode === 'seek' && !locked && !shouldDisableSeek()) {
        try {
          art.currentTime = targetTime;
        } catch {
          // ignore
        }
      }
      if (gestureMode !== 'none') {
        touchTapController.markGestureEnd();
        hideGestureHudDelayed();
      }
      tracking = false;
      gestureMode = 'none';
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      bumpSideToolsVisible();
    };
    const onPointerLeave = () => syncControlsVisibility();

    $player.addEventListener('touchstart', onTouchStart, { passive: true });
    $player.addEventListener('touchmove', onTouchMove, { passive: false });
    $player.addEventListener('touchend', onTouchEnd);
    $player.addEventListener('touchcancel', onTouchEnd);
    $player.addEventListener('pointermove', onPointerMove, { passive: true });
    $player.addEventListener('pointerleave', onPointerLeave, { passive: true });

    const classObserver = new MutationObserver(syncControlsVisibility);
    classObserver.observe($player, {
      attributes: true,
      attributeFilter: ['class'],
    });

    // 选集面板展开/收起或影院模式切换时窗口尺寸不变，靠 ResizeObserver 实时同步画面比例
    const resizeObserver =
      typeof ResizeObserver === 'undefined'
        ? null
        : new ResizeObserver(() => {
            syncTransform();
          });
    resizeObserver?.observe($player);

    if (fitMode !== 'contain') {
      syncTransform();
    }

    const onResize = () => syncTransform();
    const onFullscreenChange = () => {
      syncTransform();
      if (locked && !document.fullscreenElement && !art.fullscreen && !art.fullscreenWeb) {
        setLocked(false, true);
      }
    };
    const onKeyEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && locked) {
        setLocked(false);
      }
    };

    window.addEventListener('resize', onResize);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('keydown', onKeyEscape);

    const onArtFullscreen = (state: boolean) => {
      window.setTimeout(() => syncTransform(), 60);
      if (!state && locked) setLocked(false, true);
    };
    const onArtControl = (state: boolean) => {
      if (!locked && sideToolsEl) {
        sideToolsEl.classList.toggle('is-visible', Boolean(state));
      }
    };
    const onArtMetadata = () => syncTransform();
    const onArtFlip = (flip: string) => syncTransform(flip);

    art.on('fullscreen', onArtFullscreen);
    art.on('fullscreenWeb', onArtFullscreen);
    art.on('control', onArtControl);
    art.on('video:loadedmetadata', onArtMetadata);
    art.on('flip', onArtFlip);

    cleanups.push(() => {
      $player.removeEventListener('touchstart', onTouchStart);
      $player.removeEventListener('touchmove', onTouchMove);
      $player.removeEventListener('touchend', onTouchEnd);
      $player.removeEventListener('touchcancel', onTouchEnd);
      $player.removeEventListener('pointermove', onPointerMove);
      $player.removeEventListener('pointerleave', onPointerLeave);
      classObserver.disconnect();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('keydown', onKeyEscape);
      art.off?.('fullscreen', onArtFullscreen);
      art.off?.('fullscreenWeb', onArtFullscreen);
      art.off?.('control', onArtControl);
      art.off?.('video:loadedmetadata', onArtMetadata);
      art.off?.('flip', onArtFlip);
    });
  }

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    clearSleepTimeout();
    if (lockAwakeTimeoutId !== null) window.clearTimeout(lockAwakeTimeoutId);
    if (hudFadeTimeoutId !== null) window.clearTimeout(hudFadeTimeoutId);
    if (controlsHideTimeoutId !== null) window.clearTimeout(controlsHideTimeoutId);
    $player?.classList.remove('apex-player-locked');
    cleanups.forEach((fn) => fn());
    cleanups.length = 0;
  };

  art.on('destroy', destroy);

  return {
    isLocked: () => locked,
    setLocked,
    toggleLocked,
    getRotation: () => rotation,
    setRotation,
    cycleRotation,
    handleSmartRotate,
    getFitMode: () => fitMode,
    setFitMode,
    getColorPreset: () => colorPreset,
    setColorPreset,
    getSleepTimer: () => sleepTimerMode,
    setSleepTimer,
    consumeEpisodeEndStop,
    syncTransform,
    attachHlsQualityLevels,
    reorderSettings,
    handleSurfaceClick: touchTapController.handleSurfaceClick,
    handleSurfaceDblClick: touchTapController.handleSurfaceDblClick,
    destroy,
  };
}
