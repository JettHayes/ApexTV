'use client';

import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { FEATURE_PERMISSION_OPTIONS } from '@/lib/feature-permissions';

import { ApexButton } from '@/components/ui/ApexButton';

import {
  adminBtnTone,
  type DataSource,
  DEFAULT_GROUP_PERMISSIONS,
} from './AdminShared';

// 提取URL域名的辅助函数
const extractDomain = (url: string): string => {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname;
  } catch {
    return url;
  }
};

export interface AdminModalShellProps {
  open: boolean;
  title: ReactNode;
  subtitle?: ReactNode;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
  maxWidthClassName?: string;
  zIndexClassName?: string;
  headerClassName?: string;
  bodyClassName?: string;
  footerClassName?: string;
  lockBackgroundScroll?: boolean;
}

export const AdminModalShell = ({
  open,
  title,
  subtitle,
  onClose,
  footer,
  children,
  maxWidthClassName = 'max-w-4xl',
  zIndexClassName = 'z-[10000]',
  headerClassName = 'shrink-0 flex items-center justify-between gap-3 px-6 py-4 border-b border-gray-200 dark:border-gray-700',
  bodyClassName = 'min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5',
  footerClassName = 'shrink-0 flex justify-end space-x-3 px-6 py-4 border-t border-gray-200 dark:border-gray-700',
  lockBackgroundScroll = false,
}: AdminModalShellProps) => {
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`ptv-scrim-in ptv-modal-scrim apex-admin-overlay fixed inset-0 ${zIndexClassName} flex items-center justify-center p-4`}
      onClick={onClose}
      onTouchMove={lockBackgroundScroll ? (e) => e.preventDefault() : undefined}
      onWheel={lockBackgroundScroll ? (e) => e.preventDefault() : undefined}
      style={lockBackgroundScroll ? { touchAction: 'none' } : undefined}
    >
      <div
        className={`apex-admin-dialog-shell ptv-modal-surface ptv-modal-in rounded-xl ${maxWidthClassName} w-full max-h-[85dvh] flex flex-col overflow-hidden`}
        onClick={(e) => e.stopPropagation()}
        onTouchMove={
          lockBackgroundScroll ? (e) => e.stopPropagation() : undefined
        }
        onWheel={lockBackgroundScroll ? (e) => e.stopPropagation() : undefined}
        style={lockBackgroundScroll ? { touchAction: 'auto' } : undefined}
      >
        <div className={headerClassName}>
          {subtitle ? (
            <div>
              <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
                {title}
              </h3>
              <p className='mt-1 text-sm text-gray-500 dark:text-gray-400'>
                {subtitle}
              </p>
            </div>
          ) : (
            <h3 className='text-xl font-semibold text-gray-900 dark:text-gray-100'>
              {title}
            </h3>
          )}
          <button
            type='button'
            aria-label='关闭'
            onClick={onClose}
            className='min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-apex-muted hover:text-apex-text hover:bg-apex-soft transition-colors'
          >
            <X className='w-6 h-6' aria-hidden='true' />
          </button>
        </div>

        <div className={bodyClassName}>{children}</div>

        <div className={footerClassName}>{footer}</div>
      </div>
    </div>,
    document.body
  );
};

export interface SourceApiMultiSelectProps {
  sources: DataSource[];
  selectedApis: string[];
  onChange: (next: string[]) => void;
  title?: string;
  headingAs?: 'label' | 'h4';
  gridGapClassName?: string;
  checkboxAccentClassName?: string;
  showSummaryBar?: boolean;
}

export const SourceApiMultiSelect = ({
  sources,
  selectedApis,
  onChange,
  title = '可用视频源',
  headingAs = 'label',
  gridGapClassName = 'gap-3',
  checkboxAccentClassName = 'text-blue-600',
  showSummaryBar = false,
}: SourceApiMultiSelectProps) => {
  const handleToggle = (key: string, checked: boolean) => {
    if (checked) {
      onChange(selectedApis.includes(key) ? selectedApis : [...selectedApis, key]);
    } else {
      onChange(selectedApis.filter((api) => api !== key));
    }
  };

  const handleSelectAllEnabled = () => {
    const allApis = sources
      .filter((source) => !source.disabled)
      .map((s) => s.key);
    onChange(allApis);
  };

  const heading =
    headingAs === 'h4' ? (
      <h4 className='text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
        {title}
      </h4>
    ) : (
      <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
        {title}
      </label>
    );

  const grid = (
    <div
      className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 ${gridGapClassName}`}
    >
      {sources.map((source) => (
        <label
          key={source.key}
          className='flex items-center space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
        >
          <input
            type='checkbox'
            checked={selectedApis.includes(source.key)}
            onChange={(e) => handleToggle(source.key, e.target.checked)}
            className={`rounded border-gray-300 ${checkboxAccentClassName} focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-700`}
          />
          <div className='flex-1 min-w-0'>
            <div className='text-sm font-medium text-gray-900 dark:text-gray-100 truncate'>
              {source.name}
            </div>
            {source.api && (
              <div className='text-xs text-gray-500 dark:text-gray-400 truncate'>
                {extractDomain(source.api)}
              </div>
            )}
          </div>
        </label>
      ))}
    </div>
  );

  const actionButtons = (
    <div className={showSummaryBar ? 'flex space-x-2' : 'mt-4 flex space-x-2'}>
      <ApexButton
        type='button'
        tone='surface'
        size='sm'
        pull={false}
        onClick={() => onChange([])}
        className={adminBtnTone.compact}
      >
        全不选（无限制）
      </ApexButton>
      <ApexButton
        type='button'
        tone='surface'
        size='sm'
        pull={false}
        onClick={handleSelectAllEnabled}
        className={adminBtnTone.compact}
      >
        全选
      </ApexButton>
    </div>
  );

  if (showSummaryBar) {
    return (
      <>
        <div className='mb-6'>
          {heading}
          {grid}
        </div>
        <div className='flex flex-wrap items-center justify-between p-4 bg-gray-50 dark:bg-gray-900 rounded-lg'>
          {actionButtons}
          <div className='text-sm text-gray-600 dark:text-gray-400'>
            已选择：
            <span className='font-medium text-blue-600 dark:text-blue-400'>
              {selectedApis.length > 0 ? `${selectedApis.length} 个源` : '无限制'}
            </span>
          </div>
        </div>
      </>
    );
  }

  return (
    <div>
      {heading}
      {grid}
      {actionButtons}
    </div>
  );
};

export interface FeaturePermissionSelectProps {
  selectedPermissions: string[];
  onChange: (next: string[]) => void;
  checkboxAccentClassName?: string;
}

export const FeaturePermissionSelect = ({
  selectedPermissions,
  onChange,
  checkboxAccentClassName = 'text-blue-600',
}: FeaturePermissionSelectProps) => {
  const handleToggle = (key: string, checked: boolean) => {
    if (checked) {
      onChange(
        selectedPermissions.includes(key)
          ? selectedPermissions
          : [...selectedPermissions, key]
      );
    } else {
      onChange(selectedPermissions.filter((item) => item !== key));
    }
  };

  return (
    <div>
      <label className='block text-sm font-medium text-gray-700 dark:text-gray-300 mb-4'>
        功能权限
      </label>
      <div className='grid grid-cols-1 md:grid-cols-2 gap-3'>
        {FEATURE_PERMISSION_OPTIONS.map((permission) => (
          <label
            key={permission.key}
            className='flex items-start space-x-3 p-3 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors'
          >
            <input
              type='checkbox'
              checked={selectedPermissions.includes(permission.key)}
              onChange={(e) => handleToggle(permission.key, e.target.checked)}
              className={`mt-0.5 rounded border-gray-300 ${checkboxAccentClassName} focus:ring-apex-accent dark:border-gray-600 dark:bg-gray-700`}
            />
            <div className='flex-1 min-w-0'>
              <div className='text-sm font-medium text-gray-900 dark:text-gray-100'>
                {permission.label}
              </div>
              <div className='text-xs text-gray-500 dark:text-gray-400'>
                {permission.description}
              </div>
            </div>
          </label>
        ))}
      </div>
      <div className='mt-4 flex space-x-2'>
        <ApexButton
          type='button'
          tone='surface'
          size='sm'
          pull={false}
          onClick={() => onChange([])}
          className={adminBtnTone.compact}
        >
          全不选
        </ApexButton>
        <ApexButton
          type='button'
          tone='surface'
          size='sm'
          pull={false}
          onClick={() => onChange([...DEFAULT_GROUP_PERMISSIONS])}
          className={adminBtnTone.compact}
        >
          全选
        </ApexButton>
      </div>
    </div>
  );
};
