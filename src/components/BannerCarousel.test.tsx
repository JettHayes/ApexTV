import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import BannerCarousel from './BannerCarousel';

const mockPush = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock('next/image', () => ({
  __esModule: true,
  default: ({
    priority: _priority,
    unoptimized: _unoptimized,
    ...props
  }: React.ImgHTMLAttributes<HTMLImageElement> & {
    priority?: boolean;
    unoptimized?: boolean;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img {...props} alt={props.alt || ''} />
  ),
}));

jest.mock('@/components/ProxyImage', () => ({
  __esModule: true,
  default: ({ originalSrc, alt, className }: { originalSrc: string; alt: string; className?: string }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={originalSrc} alt={alt} className={className} />
  ),
}));

jest.mock('@/components/SiteProvider', () => ({
  useSite: () => ({ siteName: 'Apex TV' }),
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

jest.mock('./DetailPanel', () => ({
  __esModule: true,
  default: ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) =>
    isOpen ? (
      <div role='dialog' aria-label='影片详情面板'>
        <button type='button' onClick={onClose}>
          关闭详情
        </button>
      </div>
    ) : null,
}));

const MOCK_ITEMS = [
  {
    id: 101,
    title: '第一部测试电影',
    backdrop_path: '/backdrop-1.jpg',
    poster_path: '/poster-1.jpg',
    overview: '第一部影片简介',
    vote_average: 8.6,
    release_date: '2026-01-01',
    media_type: 'movie',
    genre_ids: [],
    tags: ['科幻', '动作'],
  },
  {
    id: 102,
    title: '第二部测试电影',
    backdrop_path: '/backdrop-2.jpg',
    poster_path: '/poster-2.jpg',
    overview: '第二部影片简介',
    vote_average: 9.1,
    release_date: '2026-02-02',
    media_type: 'movie',
    genre_ids: [],
    tags: ['悬疑'],
  },
];

describe('BannerCarousel 交互与行为保护', () => {
  beforeEach(() => {
    mockPush.mockClear();
    localStorage.clear();
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 390,
    });
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: jest.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
      })),
    });
    global.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    global.IntersectionObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
      root = null;
      rootMargin = '';
      thresholds = [];
    } as unknown as typeof IntersectionObserver;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        code: 200,
        source: 'TMDB',
        list: MOCK_ITEMS,
      }),
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('暂停/继续按钮切换有效且滑动换片后不会误触跳转播放', async () => {
    render(<BannerCarousel />);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '第一部测试电影' })).toBeInTheDocument();
    });

    const pauseBtn = screen.getByRole('button', { name: '暂停自动轮播' });
    fireEvent.click(pauseBtn);
    expect(screen.getByRole('button', { name: '继续自动轮播' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '继续自动轮播' }));
    expect(screen.getByRole('button', { name: '暂停自动轮播' })).toBeInTheDocument();

    const section = screen.getByRole('region', { name: '精选影片轮播' });
    await act(async () => {
      fireEvent.touchStart(section, {
        touches: [{ clientX: 280, clientY: 200 }],
      });
      fireEvent.touchMove(section, {
        touches: [{ clientX: 120, clientY: 205 }],
      });
      fireEvent.touchEnd(section);
      // 模拟浏览器滑动结束后可能派发的 click
      fireEvent.click(section);
    });

    expect(screen.getByRole('heading', { name: '第二部测试电影' })).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });
});
