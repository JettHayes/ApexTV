'use client';

import { Eye, EyeOff, Lock } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import AuthBrandPanel, {
  AuthAmbientStage,
  AuthBrandLockup,
} from '@/components/AuthBrandPanel';
import { ThemeToggle } from '@/components/ThemeToggle';

export function pickRandomBackgroundImage(rawBg?: string | null): string {
  if (!rawBg) return '';
  const urls = rawBg
    .split('\n')
    .map((url) => url.trim())
    .filter((url) => url !== '');
  if (urls.length === 0) return '';
  const randomIndex = Math.floor(Math.random() * urls.length);
  return urls[randomIndex];
}

export interface AuthPageShellProps {
  backgroundImage?: string;
  panelClassName?: string;
  tabs?: ReactNode;
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthPageShell({
  backgroundImage,
  panelClassName = 'ptv-auth-panel ptv-login-panel z-10 w-full max-w-md',
  tabs,
  title,
  subtitle,
  children,
  footer,
}: AuthPageShellProps) {
  return (
    <div
      className='ptv-auth f1-auth-split relative min-h-screen min-h-[100dvh] flex flex-col items-center justify-center px-4 py-16'
      style={
        backgroundImage
          ? {
              backgroundImage: `url(${backgroundImage})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }
          : undefined
      }
      data-has-bg={backgroundImage ? 'true' : undefined}
    >
      <AuthAmbientStage />
      <div className='f1-auth-theme-toggle absolute top-4 right-4 z-20'>
        <ThemeToggle size='md' />
      </div>
      <AuthBrandPanel />
      <div className={panelClassName}>
        {tabs}
        <div className='ptv-login-brand'>
          <div className='f1-auth-mobile-lockup'>
            <AuthBrandLockup />
          </div>
          <h1>{title}</h1>
          <p className='ptv-login-subtitle'>{subtitle}</p>
        </div>
        {children}
        {footer}
      </div>
    </div>
  );
}

export interface AuthPasswordFieldProps {
  id: string;
  name: string;
  stepNumber: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
  placeholder: string;
  invalid?: boolean;
  shaking?: boolean;
  describedBy?: string;
  hint?: ReactNode;
  toggleLabels?: {
    show: string;
    hide: string;
  };
}

export function AuthPasswordField({
  id,
  name,
  stepNumber,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  invalid = false,
  shaking = false,
  describedBy,
  hint,
  toggleLabels = { show: '显示密码', hide: '隐藏密码' },
}: AuthPasswordFieldProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className='ptv-field'>
      <label htmlFor={id} className='ptv-field-label'>
        <span>{stepNumber}</span>
        {label}
      </label>
      <div
        className={shaking ? 'ptv-field-control f1-shake' : 'ptv-field-control'}
        data-invalid={invalid ? 'true' : undefined}
      >
        <Lock aria-hidden='true' />
        <input
          id={id}
          name={name}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          placeholder={placeholder}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type='button'
          aria-label={visible ? toggleLabels.hide : toggleLabels.show}
          aria-pressed={visible}
          className='ptv-field-toggle'
          onClick={() => setVisible((prev) => !prev)}
        >
          {visible ? (
            <EyeOff className='h-[18px] w-[18px]' aria-hidden='true' />
          ) : (
            <Eye className='h-[18px] w-[18px]' aria-hidden='true' />
          )}
        </button>
      </div>
      {hint}
    </div>
  );
}
