'use client';

import React, { type ReactNode } from 'react';

export type NoGlassSwapComponent = {
  __apexNoGlassSwap?: boolean;
};

export function markNoGlassSwap<T extends object>(component: T): T {
  (component as T & NoGlassSwapComponent).__apexNoGlassSwap = true;
  return component;
}

export function isNoGlassSwapElement(node: ReactNode): boolean {
  if (!React.isValidElement(node) || typeof node.type === 'string') {
    return false;
  }
  return Boolean(
    (node.type as unknown as NoGlassSwapComponent).__apexNoGlassSwap
  );
}

/**
 * 用于在 liquid-glass 的 GlassSwap 内部稳定承载自带动画的组件（Animated*Icon / AnimatedNumber）。
 * GlassSwap 的 sameLook() 会将 function 类型 props 视为恒等，从而避免在布尔/数值状态变化时卸载重建子组件。
 */
export function GlassStableSlot({ render }: { render: () => ReactNode }) {
  return <>{render()}</>;
}
