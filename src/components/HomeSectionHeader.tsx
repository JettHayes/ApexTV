'use client';

import type { ReactNode } from 'react';

export interface HomeSectionHeaderProps {
  title: ReactNode;
  kicker?: string;
  actions?: ReactNode;
  filters?: ReactNode;
  headingId?: string;
  className?: string;
}

/**
 * Shared responsive section header for homepage rails & curated blocks.
 * Row 1 keeps title (left) and primary actions (right) on one line (`minmax(0,1fr) auto`).
 * Row 2 hosts optional complex filters (e.g. ranking tabs or weekday switcher) with safe horizontal scrolling.
 */
export function HomeSectionHeader({
  title,
  kicker,
  actions,
  filters,
  headingId,
  className = '',
}: HomeSectionHeaderProps) {
  return (
    <div
      className={`f1-sh ${filters ? 'f1-sh--has-filters' : ''} ${className}`.trim()}
    >
      <div className='f1-sh-top'>
        <div className='f1-section-heading'>
          {kicker && <span className='f1-section-kicker'>{kicker}</span>}
          <h2 id={headingId}>{title}</h2>
        </div>
        {actions && <div className='f1-sh-actions'>{actions}</div>}
      </div>
      {filters && <div className='f1-sh-filters'>{filters}</div>}
    </div>
  );
}

export default HomeSectionHeader;
