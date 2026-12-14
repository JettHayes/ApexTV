import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import ContinueWatching from './ContinueWatching';

const mockClearAllPlayRecords = jest.fn();
const mockGetAllPlayRecords = jest.fn();
const mockGetCachedPlayRecordsSnapshot = jest.fn();

jest.mock('@/lib/db.client', () => ({
  clearAllPlayRecords: (...args: unknown[]) => mockClearAllPlayRecords(...args),
  getAllPlayRecords: (...args: unknown[]) => mockGetAllPlayRecords(...args),
  getCachedPlayRecordsSnapshot: (...args: unknown[]) =>
    mockGetCachedPlayRecordsSnapshot(...args),
  subscribeToDataUpdates: () => () => {},
}));

jest.mock('@/components/VideoCard', () => ({
  __esModule: true,
  default: ({ title }: { title: string }) => <div data-testid='video-card'>{title}</div>,
}));

jest.mock('@/components/VirtualScrollableRow', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/components/PlayRecordsPanel', () => ({
  __esModule: true,
  default: ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) =>
    isOpen ? (
      <div role='dialog' aria-label='播放记录面板'>
        <button type='button' onClick={onClose}>
          关闭播放记录
        </button>
      </div>
    ) : null,
}));

jest.mock('@/components/ui/ApexButton', () => ({
  ApexButton: React.forwardRef<
    HTMLButtonElement,
    React.ButtonHTMLAttributes<HTMLButtonElement> & {
      icon?: React.ReactNode;
      tone?: string;
      iconOnly?: boolean;
      size?: string;
      iconPosition?: string;
    }
  >(function MockApexButton(
    { children, icon, tone: _tone, iconOnly: _iconOnly, size: _size, iconPosition: _pos, ...rest },
    ref
  ) {
    return (
      <button ref={ref} type={rest.type || 'button'} {...rest}>
        {icon}
        {children}
      </button>
    );
  }),
}));

jest.mock('@/components/liquid-glass', () => ({
  GlassSlideToConfirm: ({
    children,
    onConfirm,
  }: {
    children: React.ReactNode;
    onConfirm: () => Promise<void>;
  }) => (
    <button type='button' onClick={() => void onConfirm()}>
      {children}
    </button>
  ),
}));

jest.mock('@/components/liquid-glass/glass-dialog', () => ({
  GlassDialog: ({ open, children }: { open?: boolean; children: React.ReactNode }) =>
    open ? <div role='alertdialog'>{children}</div> : null,
  GlassDialogContent: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  GlassDialogIcon: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  GlassDialogTitle: ({ children }: { children: React.ReactNode }) => <h3>{children}</h3>,
  GlassDialogDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
  GlassDialogFooter: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  GlassDialogClose: ({ children }: { children: React.ReactNode }) => (
    <button type='button'>{children}</button>
  ),
}));

jest.mock('@/components/liquid-glass/glass-toast', () => ({
  toast: { success: jest.fn(), error: jest.fn() },
}));

describe('ContinueWatching 操作保护', () => {
  const sampleRecords = {
    'src1+vid1': {
      title: '测试剧集',
      source_name: '测试源',
      cover: '/cover.jpg',
      index: 2,
      total_episodes: 12,
      play_time: 600,
      total_time: 2400,
      save_time: Date.now(),
      year: '2026',
    },
  };

  beforeEach(() => {
    mockClearAllPlayRecords.mockReset();
    mockGetAllPlayRecords.mockResolvedValue(sampleRecords);
    mockGetCachedPlayRecordsSnapshot.mockReturnValue(sampleRecords);
  });

  it('点击“查看全部”打开播放记录面板且绝不触发清空；点击“清空”仅打开二次确认', async () => {
    render(<ContinueWatching />);

    await waitFor(() => {
      expect(screen.getByText('测试剧集')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '查看全部播放记录' }));
    expect(screen.getByRole('dialog', { name: '播放记录面板' })).toBeInTheDocument();
    expect(mockClearAllPlayRecords).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: '关闭播放记录' }));

    fireEvent.click(screen.getByRole('button', { name: '清空全部播放记录' }));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(mockClearAllPlayRecords).not.toHaveBeenCalled();

    mockClearAllPlayRecords.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: '滑动以清空全部播放记录' }));
    await waitFor(() => {
      expect(mockClearAllPlayRecords).toHaveBeenCalledTimes(1);
    });
  });
});
