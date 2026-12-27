'use client';

import { Ellipsis, Home, Library, Search, TvMinimalPlay } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { GlassLayer } from '@/components/liquid-glass/glass-layer';
import { SPECIAL_SOURCE_PATH } from '@/lib/special-source.client';

import { useNavigationItems } from './NavigationItems';

const MobileBottomNav = ({ activePath }: { activePath?: string }) => {
  const pathname = usePathname();
  const { config, primary } = useNavigationItems();
  if (pathname === '/watch-room/screen') return null;
  const path = pathname || activePath || '/';
  const items = [
    { icon: Home, label: primary[0].label, href: '/', active: path === '/' },
    { icon: Search, label: primary[1].label, href: path.startsWith(SPECIAL_SOURCE_PATH) ? SPECIAL_SOURCE_PATH : '/search', active: path.startsWith('/search') || path.startsWith(SPECIAL_SOURCE_PATH) },
    ...(config.PRIVATE_LIBRARY_ENABLED ? [{ icon: Library, label: '私人影库', href: '/private-library', active: path.startsWith('/private-library') }] : []),
    ...(config.LIVE_ENABLED || config.WEB_LIVE_ENABLED ? [{ icon: TvMinimalPlay, label: '直播', href: config.LIVE_ENABLED ? '/live' : '/web-live', active: path.startsWith('/live') || path.startsWith('/web-live') }] : []),
    { icon: Ellipsis, label: '更多', href: '/more', active: path === '/more' || path.startsWith('/my/') || path.startsWith('/douban') || path.startsWith('/duanju') || path.startsWith('/music') || path.startsWith('/manga') || path.startsWith('/books') || path.startsWith('/advanced-recommendation') || path.startsWith('/watch-room') },
  ];
  return (
    <nav
      aria-label='移动端导航'
      className='ptv-mobile-nav fixed inset-x-0 bottom-0 z-[80] pointer-events-none md:hidden'
    >
      <div
        data-glass-host=''
        className='ptv-mobile-nav-shell pointer-events-auto relative mx-auto rounded-full'
      >
        <GlassLayer
          material='clear'
          blur={10}
          tint={0.76}
          swell={false}
          pull={false}
          optics={{
            saturation: 1.4,
            refraction: 1.15,
            rimShine: 0.35,
            dark: { tint: 0.58 },
          }}
        />
        <ul className='relative z-[1] flex h-full items-center gap-1'>
          {items.map(({ icon: Icon, label, href, active }) => (
            <li key={href} className='min-w-0 flex-1'>
              <Link
                href={href}
                prefetch={false}
                aria-current={active ? 'page' : undefined}
                data-active={active ? 'true' : 'false'}
                className={`ptv-mobile-nav-link ptv-nav-link relative flex flex-col items-center justify-center gap-0.5 rounded-full text-[10.5px] font-medium transition-[color,background-color,transform] duration-150 [&_svg]:transition-transform [&_svg]:duration-[180ms] [&_svg]:ease-[cubic-bezier(0.16,1,0.3,1)] data-[active=true]:[&_svg]:-translate-y-[0.5px] ${
                  active ? 'ptv-mobile-nav-link--active' : 'active:scale-95'
                }`}
              >
                <Icon className='relative z-[1] h-[19px] w-[19px]' aria-hidden='true' />
                <span className='relative z-[1] max-w-full truncate leading-tight'>{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </nav>
  );
};
export default MobileBottomNav;
