'use client';

import type { CSSProperties } from 'react';

import {
  GlassButton,
  type GlassButtonProps,
  type GlassButtonSize,
} from '@/components/liquid-glass/glass-button';
import type { GlassMaterial } from '@/components/liquid-glass/glass-layer';

export type ApexButtonTone = 'primary' | 'surface' | 'media';

export type ApexButtonProps = Omit<GlassButtonProps, 'material'> & {
  /** Visual semantics: primary CTA, ordinary light/dark surface, or dark media overlay. */
  tone?: ApexButtonTone;
  /** Square icon-only control (w-8/w-10/w-12/w-16 with zero horizontal padding). */
  iconOnly?: boolean;
  /** Expands hit area by 2px on each side inside a >=44px layout slot without altering visual bounds. */
  touchExpand?: boolean;
  /** Optional explicit override; defaults to tinted (primary/surface) or clear (media). */
  material?: GlassMaterial;
};

const TONE_CLASSES: Record<ApexButtonTone, string> = {
  primary: 'apex-btn apex-btn-primary bg-apex-action text-apex-action-ink',
  surface: 'apex-btn apex-btn-surface',
  media: 'apex-btn apex-btn-media',
};

const ICON_ONLY_CLASSES: Record<GlassButtonSize, string> = {
  sm: 'apex-btn-icon w-8',
  md: 'apex-btn-icon w-10',
  lg: 'apex-btn-icon w-12',
  xl: 'apex-btn-icon w-16',
};

export function ApexButton({
  tone = 'surface',
  size = 'md',
  iconOnly = false,
  touchExpand = false,
  material,
  tint,
  className = '',
  style,
  ...rest
}: ApexButtonProps) {
  const resolvedMaterial: GlassMaterial =
    material ?? (tone === 'media' ? 'clear' : 'tinted');
  const resolvedTint =
    resolvedMaterial === 'clear' ? (tint ?? (tone === 'media' ? 0.4 : undefined)) : tint;

  const mediaTint = {
    '--glass-tint': 'var(--apex-control-on-media)',
  } as CSSProperties;
  const mergedStyle: GlassButtonProps['style'] =
    tone === 'media'
      ? typeof style === 'function'
        ? (state) => ({ ...mediaTint, ...style(state) })
        : { ...mediaTint, ...style }
      : style;

  const classes = [
    TONE_CLASSES[tone],
    iconOnly ? ICON_ONLY_CLASSES[size] : '',
    touchExpand ? 'apex-touch-expand' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <GlassButton
      material={resolvedMaterial}
      size={size}
      tint={resolvedTint}
      className={classes}
      style={mergedStyle}
      {...rest}
    />
  );
}

export default ApexButton;
