import type { Transition } from 'motion/react';

/** 检测用户系统是否开启了「减少动态效果」 */
export const prefersReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 根据系统减动效偏好返回实际动画时长（开启减动效时归零） */
export const motionDuration = (ms: number): number =>
  prefersReducedMotion() ? 0 : Math.max(0, ms);

/** JS 发起的平滑滚动不受 CSS scroll-behavior 约束，需按系统「减少动态效果」自行降级 */
export const smoothScrollBehavior = (): 'auto' | 'smooth' =>
  prefersReducedMotion() ? 'auto' : 'smooth';

/** F1 2.0 标准缓动曲线（与 src/styles/theme-tokens.css 保持完全一致） */
export const F1_EASE = {
  enter: [0.16, 1, 0.3, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
  standard: [0.2, 0, 0, 1] as const,
};

/** F1 2.0 标准时长（单位：秒） */
export const F1_DUR = {
  fast: 0.14,
  base: 0.18,
  enter: 0.22,
  exit: 0.15,
} as const;

/** F1 2.0 物理弹簧参数（克制、零夸张回弹） */
export const F1_SPRING = {
  sheet: { type: 'spring', stiffness: 420, damping: 38, mass: 0.85 } as const,
  drawer: { type: 'spring', stiffness: 440, damping: 40, mass: 0.85 } as const,
  micro: { type: 'spring', stiffness: 520, damping: 30, mass: 0.65 } as const,
  snappy: { type: 'spring', stiffness: 480, damping: 34, mass: 0.75 } as const,
  bubble: { type: 'spring', stiffness: 360, damping: 30, mass: 0.8 } as const,
} satisfies Record<string, Transition>;

/** 常用过渡预设 */
export const F1_TRANSITIONS = {
  scrimEnter: { duration: F1_DUR.enter, ease: F1_EASE.enter } as Transition,
  scrimExit: { duration: F1_DUR.exit, ease: F1_EASE.exit } as Transition,
  modalEnter: { duration: F1_DUR.enter, ease: F1_EASE.enter } as Transition,
  modalExit: { duration: F1_DUR.exit, ease: F1_EASE.exit } as Transition,
  fast: { duration: F1_DUR.fast, ease: F1_EASE.standard } as Transition,
  base: { duration: F1_DUR.base, ease: F1_EASE.standard } as Transition,
  collapse: { duration: F1_DUR.enter, ease: F1_EASE.enter } as Transition,
};

/** NumberFlow 专用 WAAPI EffectTiming（与 F1 曲线对齐） */
export const F1_NUMBER_TIMING = {
  transform: {
    duration: 380,
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
  } as EffectTiming,
  spin: {
    duration: 380,
    easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
  } as EffectTiming,
  opacity: {
    duration: 180,
    easing: 'cubic-bezier(0.2, 0, 0, 1)',
  } as EffectTiming,
};
