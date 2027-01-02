'use client';

import {
  useEffect,
  useId,
  useState,
  type ChangeEvent,
  type InputHTMLAttributes,
  type ReactNode,
} from 'react';

import { SECRET_MASK } from '@/lib/admin-config-mask';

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
  const [uncontrolledValue, setUncontrolledValue] = useState(
    props.defaultValue ?? ''
  );
  const id = useId();
  const isControlled = props.value !== undefined;
  const currentValue = isControlled ? props.value : uncontrolledValue;
  const isPasswordType = !props.type || props.type === 'password';
  const isMasked = isPasswordType && currentValue === SECRET_MASK;
  const effectiveVisible = isMasked ? false : visible;

  useEffect(() => {
    if (isMasked) {
      setVisible(false);
    }
  }, [isMasked]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (!isControlled) {
      setUncontrolledValue(event.target.value);
    }
    props.onChange?.(event);
  };

  return (
    <div className='admin-secret'>
      <input
        autoComplete='off'
        id={id}
        {...props}
        onChange={handleChange}
        type={effectiveVisible ? 'text' : 'password'}
      />
      <button
        type='button'
        aria-controls={props.id || id}
        aria-pressed={effectiveVisible}
        disabled={isMasked}
        title={
          isMasked
            ? '已配置密钥（服务端已脱敏），输入新值后可切换明文显示'
            : undefined
        }
        style={isMasked ? { opacity: 0.45 } : undefined}
        onClick={() => {
          if (!isMasked) setVisible(!visible);
        }}
      >
        {effectiveVisible ? '隐藏' : '显示'}
      </button>
    </div>
  );
}
