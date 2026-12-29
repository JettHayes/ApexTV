'use client';

import NumberFlow, {
  NumberFlowGroup,
  type NumberFlowProps,
} from '@number-flow/react';
import React from 'react';

import { F1_NUMBER_TIMING } from '@/lib/motion';

import { markNoGlassSwap } from './GlassStableSlot';

export interface AnimatedNumberProps
  extends Omit<NumberFlowProps, 'value'> {
  value: number;
}

/**
 * 统一封装的滚动数字组件（基于 @number-flow/react）。
 * 默认启用等宽数字 tabular-nums、F1 2.0 缓动曲线以及系统减动效偏好。
 */
export function AnimatedNumber({
  value,
  className,
  transformTiming = F1_NUMBER_TIMING.transform,
  spinTiming = F1_NUMBER_TIMING.spin,
  opacityTiming = F1_NUMBER_TIMING.opacity,
  respectMotionPreference = true,
  ...rest
}: AnimatedNumberProps) {
  const safeValue = Number.isFinite(value) ? value : 0;

  return (
    <NumberFlow
      value={safeValue}
      transformTiming={transformTiming}
      spinTiming={spinTiming}
      opacityTiming={opacityTiming}
      respectMotionPreference={respectMotionPreference}
      className={className ? `tabular-nums ${className}` : 'tabular-nums'}
      {...rest}
    />
  );
}

markNoGlassSwap(AnimatedNumber);

export { NumberFlowGroup };
