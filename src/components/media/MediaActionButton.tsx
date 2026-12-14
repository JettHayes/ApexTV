'use client';

import { cn } from '@/lib/cn';

import { ApexButton } from '@/components/ui/ApexButton';

import { LIBRARY_FOCUS } from './library';

export type MediaActionButtonTone = 'default' | 'surface' | 'primary' | 'danger';
export type MediaActionButtonSize = 'sm' | 'md';

/**
 * 卡片下方的普通操作按钮（非开关型），与 ShelfToggleButton 同一套视觉。
 *
 * 主操作（tone='primary'）走统一 ApexButton 液态主色调；高密度书架/历史卡片内的
 * 默认/表面/危险操作保持轻量统一 token，避免在列表中成批挂载折射层。
 */
export default function MediaActionButton({
  tone = 'default',
  size = 'md',
  type = 'button',
  className,
  children,
  onClick,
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
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: MediaActionButtonTone;
  size?: MediaActionButtonSize;
}) {
  if (tone === 'primary') {
    return (
      <ApexButton
        tone='primary'
        size={size}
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
        className={cn('w-full', className)}
      >
        {children}
      </ApexButton>
    );
  }

  return (
    <button
      type={type}
      data-button='true'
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
      onClick={onClick}
      className={cn(
        'inline-flex w-full touch-manipulation items-center justify-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50',
        size === 'sm' ? 'min-h-8 py-1.5' : 'min-h-10 py-2',
        LIBRARY_FOCUS,
        tone === 'danger'
          ? 'border-[var(--glass-border)] bg-[var(--ptv-panel)] text-[var(--ptv-muted)] hover:border-red-400 hover:text-red-600 dark:hover:border-red-500/60 dark:hover:text-red-400'
          : tone === 'surface'
          ? 'border-[var(--glass-border-strong)] bg-[var(--ptv-panel)] text-[var(--ptv-text)] hover:border-[var(--ptv-accent)] hover:text-[var(--ptv-accent)]'
          : 'border-[var(--glass-border)] bg-[var(--ptv-panel)] text-[var(--ptv-muted)] hover:border-[var(--ptv-accent)] hover:text-[var(--ptv-accent)]',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
