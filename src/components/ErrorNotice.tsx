'use client';

import { AlertCircle, ChevronDown, RefreshCw, X } from 'lucide-react';

import { ApexButton } from '@/components/ui/ApexButton';
import { normalizeAppError } from '@/lib/app-error';

export default function ErrorNotice({
  error,
  context = '操作',
  onRetry,
  onDismiss,
}: {
  error: unknown;
  context?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}) {
  const info = normalizeAppError(error, context);
  if (!error || info.cancelled) return null;

  const badgeText = info.status
    ? `HTTP ${info.status}`
    : info.upstreamStatus
      ? `上游 ${info.upstreamStatus}`
      : info.code;

  const diagnosticMeta = [
    info.code,
    info.status ? `HTTP ${info.status}` : '',
    info.upstreamStatus ? `上游 HTTP ${info.upstreamStatus}` : '',
    info.originalCode ? `原始代码 ${info.originalCode}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const rawDetails = info.details?.trim() || '';
  const hasDistinctDetails =
    Boolean(rawDetails) &&
    rawDetails !== info.reason &&
    rawDetails !== `${info.context}失败`;

  return (
    <section role='alert' className='apex-error-notice'>
      <div className='apex-error-head'>
        <span className='apex-error-icon' aria-hidden='true'>
          <AlertCircle size={17} />
        </span>
        <div className='apex-error-title-group'>
          <strong>{info.context}失败</strong>
          {badgeText && <span className='apex-error-badge'>{badgeText}</span>}
        </div>
        {onDismiss && (
          <button
            className='apex-error-dismiss'
            type='button'
            onClick={onDismiss}
            aria-label='关闭错误提示'
            title='关闭'
          >
            <X size={16} aria-hidden='true' />
          </button>
        )}
      </div>

      <div className='apex-error-copy'>
        <p className='apex-error-reason'>{info.reason}</p>
        {info.hint && <p className='apex-error-hint'>{info.hint}</p>}

        {(diagnosticMeta || hasDistinctDetails) && (
          <details className='apex-error-details'>
            <summary>
              <span>查看诊断详情</span>
              <ChevronDown size={13} className='apex-error-chevron' aria-hidden='true' />
            </summary>
            <div className='apex-error-details-body'>
              {diagnosticMeta && <div className='apex-error-code-line'>{diagnosticMeta}</div>}
              {hasDistinctDetails && <p>{rawDetails}</p>}
            </div>
          </details>
        )}
      </div>

      {onRetry && (
        <div className='apex-error-actions'>
          <ApexButton
            tone='surface'
            size='md'
            pull={false}
            icon={<RefreshCw size={14} aria-hidden='true' />}
            iconPosition='start'
            onClick={onRetry}
          >
            重试
          </ApexButton>
        </div>
      )}
    </section>
  );
}
