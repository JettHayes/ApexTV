'use client';

import { Button } from '@ui-sdk/react/button';
import {
  Children,
  cloneElement,
  type CSSProperties,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';

import { COHESION } from '@/components/liquid-glass/engine';
import {
  GlassButton,
  type GlassButtonProps,
  type GlassButtonSize,
} from '@/components/liquid-glass/glass-button';
import type { GlassMaterial } from '@/components/liquid-glass/glass-layer';
import {
  GlassStableSlot,
  isNoGlassSwapElement,
} from '@/components/motion/GlassStableSlot';

if (typeof window !== 'undefined') {
  COHESION.on = false;
}

export type ApexButtonTone = 'primary' | 'surface' | 'media';

export type ApexButtonProps = Omit<GlassButtonProps, 'material'> & {
  /** Visual semantics: primary CTA, ordinary light/dark surface, or translucent overlay on media. */
  tone?: ApexButtonTone;
  /** Square icon-only control (w-8/w-10/w-12/w-16 with zero horizontal padding). */
  iconOnly?: boolean;
  /** Expands hit area by 2px on each side inside a >=44px layout slot without altering visual bounds. */
  touchExpand?: boolean;
  /** Set to false inside blurred glass surfaces (headers, docks, dialogs) to avoid stacking WebGL glass-on-glass. */
  glass?: boolean;
  /** Optional explicit override; primary/surface default to tinted WebGL glass, media defaults to native frosted glass. */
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

const MEDIA_SIZE_CLASSES: Record<GlassButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-4 text-[13px] [&_svg]:size-3.5',
  md: 'h-10 gap-2 px-5 text-sm [&_svg]:size-4',
  lg: 'h-12 gap-2 px-6 text-[15px] [&_svg]:size-[18px]',
  xl: 'h-16 gap-2.5 px-8 text-lg [&_svg]:size-5',
};

function stabilizeGlassNode(node: ReactNode): ReactNode {
  if (
    node === null ||
    node === undefined ||
    typeof node === 'string' ||
    typeof node === 'number' ||
    typeof node === 'boolean'
  ) {
    return node;
  }

  if (Array.isArray(node)) {
    let changed = false;
    const mapped = node.map((item) => {
      const next = stabilizeGlassNode(item);
      if (next !== item) changed = true;
      return next;
    });
    return changed ? mapped : node;
  }

  if (!isValidElement<{ children?: ReactNode }>(node)) {
    return node;
  }

  if (isNoGlassSwapElement(node)) {
    return <GlassStableSlot key={node.key ?? undefined} render={() => node} />;
  }

  if (node.props.children !== undefined) {
    const nextChildren = stabilizeGlassNode(node.props.children);
    if (nextChildren !== node.props.children) {
      return Array.isArray(nextChildren)
        ? cloneElement(node, undefined, ...nextChildren)
        : cloneElement(node, undefined, nextChildren);
    }
  }

  return node;
}

const NATIVE_TONE_INTERACTION: Record<ApexButtonTone, string> = {
  primary:
    'transition-[background-color,border-color,color,filter,transform,opacity] duration-150 hover:brightness-[0.96] dark:hover:brightness-110 active:scale-[0.97] motion-reduce:active:scale-100',
  surface:
    'transition-[background-color,border-color,color,transform,opacity] duration-150 hover:bg-[var(--ptv-soft)] active:scale-[0.97] motion-reduce:active:scale-100',
  media: '',
};

export function ApexButton({
  tone = 'surface',
  size = 'md',
  iconOnly = false,
  touchExpand = false,
  glass = true,
  material,
  tint,
  pull,
  tempo,
  asChild = false,
  icon,
  iconPosition = 'end',
  children,
  className = '',
  style,
  type = 'button',
  ...rest
}: ApexButtonProps) {
  const classes = [
    TONE_CLASSES[tone],
    iconOnly ? ICON_ONLY_CLASSES[size] : '',
    touchExpand ? 'apex-touch-expand' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  // 海报/视频上方的 media 控件默认采用原生透光毛玻璃（backdrop-filter），
  // 避免跨域海报无法被 WebGL DOM 快照采样而发黑，同时真实透射背后彩色画面；
  // 当 glass={false} 时同样直接渲染非 WebGL 按钮，避免在模糊玻璃容器内叠加玻璃。
  if (glass === false || (tone === 'media' && material === undefined)) {
    const own = asChild
      ? `${(Children.only(children) as ReactElement<{ className?: string }>).props.className ?? ''} ${classes}`
      : classes;
    const corners = /(^|\s)!?rounded-/.test(own) ? '' : 'rounded-full';
    const interaction = NATIVE_TONE_INTERACTION[tone];
    const baseClasses = `inline-flex shrink-0 cursor-pointer items-center justify-center ${corners} font-semibold whitespace-nowrap select-none outline-none focus-visible:ring-2 focus-visible:ring-[var(--ptv-accent)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:opacity-40 [&_svg]:shrink-0 ${MEDIA_SIZE_CLASSES[size]} ${interaction}`.trim();

    const renderNativeContent = (label: ReactNode) => (
      <>
        {icon && iconPosition === 'start' && icon}
        {label}
        {icon && iconPosition === 'end' && icon}
      </>
    );

    if (asChild) {
      const child = Children.only(children) as ReactElement<{
        className?: string;
        style?: CSSProperties;
        children?: ReactNode;
      }>;
      const mergedChildStyle =
        style && typeof style === 'object'
          ? { ...child.props.style, ...style }
          : child.props.style;
      return cloneElement(
        child,
        {
          ...rest,
          ...(mergedChildStyle ? { style: mergedChildStyle } : {}),
          className: `${baseClasses} ${child.props.className ?? ''} ${classes}`,
        } as Record<string, unknown>,
        renderNativeContent(child.props.children)
      );
    }

    return (
      <Button
        type={type}
        className={`${baseClasses} ${classes}`}
        style={style}
        {...rest}
      >
        {renderNativeContent(children)}
      </Button>
    );
  }

  const resolvedMaterial: GlassMaterial =
    material ?? (tone === 'media' ? 'clear' : 'tinted');
  const resolvedTint =
    resolvedMaterial === 'clear'
      ? (tint ?? (tone === 'media' ? 0.16 : undefined))
      : tint;

  const mediaTint = {
    '--glass-tint': 'rgb(var(--palette-white-rgb))',
  } as CSSProperties;
  const mergedStyle: GlassButtonProps['style'] =
    tone === 'media'
      ? typeof style === 'function'
        ? (state) => ({ ...mediaTint, ...style(state) })
        : { ...mediaTint, ...style }
      : style;

  return (
    <GlassButton
      material={resolvedMaterial}
      size={size}
      tint={resolvedTint}
      pull={pull}
      tempo={tempo}
      asChild={asChild}
      icon={stabilizeGlassNode(icon)}
      iconPosition={iconPosition}
      className={classes}
      style={mergedStyle}
      type={type}
      {...rest}
    >
      {stabilizeGlassNode(children)}
    </GlassButton>
  );
}

export default ApexButton;
