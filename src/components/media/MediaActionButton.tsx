'use client';

import { cn } from '@/lib/cn';

import { ApexButton } from '@/components/ui/ApexButton';

export type MediaActionButtonTone = 'default' | 'surface' | 'primary' | 'danger';
export type MediaActionButtonSize = 'sm' | 'md';

/**
 * 卡片下方的普通操作按钮（非开关型），与 ShelfToggleButton 同一套视觉。
 *
 * 统一走 ApexButton 液态玻璃组件，禁用拖拽 pull 防止网格卡片内拖动偏移。
 */
export default function MediaActionButton({
  tone = 'default',
  size = 'md',
  type = 'button',
  className,
  children,
  onClick,
  onTouchStart,
  onTouchEnd,
  disabled,
  id,
  name,
  value,
  title,
  tabIndex,
  style,
  'aria-label': ariaLabel,
  'aria-pressed': ariaPressed,
  'aria-expanded': ariaExpanded,
  'aria-controls': ariaControls,
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: MediaActionButtonTone;
  size?: MediaActionButtonSize;
}) {
  const apexTone = tone === 'primary' ? 'primary' : 'surface';

  return (
    <ApexButton
      tone={apexTone}
      size={size}
      pull={false}
      touchExpand
      type={type}
      disabled={disabled}
      id={id}
      name={name}
      value={value}
      title={title}
      tabIndex={tabIndex}
      style={style}
      aria-label={ariaLabel}
      aria-pressed={ariaPressed}
      aria-expanded={ariaExpanded}
      aria-controls={ariaControls}
      data-button='true'
      onClick={
        onClick
          ? (event) =>
              onClick(
                event as unknown as React.MouseEvent<HTMLButtonElement>
              )
          : undefined
      }
      onTouchStart={
        onTouchStart
          ? (event) =>
              onTouchStart(
                event as unknown as React.TouchEvent<HTMLButtonElement>
              )
          : undefined
      }
      onTouchEnd={
        onTouchEnd
          ? (event) =>
              onTouchEnd(
                event as unknown as React.TouchEvent<HTMLButtonElement>
              )
          : undefined
      }
      className={cn(
        'w-full touch-manipulation',
        tone !== 'primary' && [
          '!rounded-md px-3 text-xs font-medium',
          size === 'sm' ? 'min-h-8' : 'min-h-10',
          tone === 'danger'
            ? 'text-[var(--ptv-muted)] hover:border-red-400 hover:text-red-600 dark:hover:border-red-500/60 dark:hover:text-red-400'
            : tone === 'surface'
            ? 'hover:border-[var(--ptv-accent)] hover:text-[var(--ptv-accent)]'
            : 'text-[var(--ptv-muted)] hover:border-[var(--ptv-accent)] hover:text-[var(--ptv-accent)]',
        ],
        className
      )}
    >
      {children}
    </ApexButton>
  );
}
