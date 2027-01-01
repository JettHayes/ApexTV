'use client';

import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

export function AdminSwitch({
  checked,
  onChange,
  label,
  disabled,
  ...rest
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
  'aria-describedby'?: string;
}) {
  return (
    <button
      type='button'
      role='switch'
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      className='admin-switch'
      {...rest}
      onClick={() => onChange(!checked)}
    >
      <span aria-hidden='true' />
    </button>
  );
}

export function AdminField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className='admin-field'>
      <span>{label}</span>
      <span>
        {children}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

export function AdminSecretInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return (
    <div className='admin-secret'>
      <input
        autoComplete='off'
        id={id}
        {...props}
        type={visible ? 'text' : 'password'}
      />
      <button
        type='button'
        aria-controls={props.id || id}
        aria-pressed={visible}
        onClick={() => setVisible(!visible)}
      >
        {visible ? '隐藏' : '显示'}
      </button>
    </div>
  );
}
