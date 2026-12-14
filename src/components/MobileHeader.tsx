'use client';

import { BackButton } from './BackButton';
import BrandLogo from './BrandLogo';
import { ThemeToggle } from './ThemeToggle';
import { UserMenu } from './UserMenu';

interface MobileHeaderProps {
  showBackButton?: boolean;
  overHero?: boolean;
  isScrolled?: boolean;
}

const MobileHeader = ({
  showBackButton = false,
  overHero = false,
  isScrolled = false,
}: MobileHeaderProps) => {
  const overMedia = overHero && !isScrolled;
  const controlTone = overMedia ? 'media' : 'surface';

  return (
    <header
      className='ptv-mobile-header fixed inset-x-0 top-0 z-[80] w-full border-b md:hidden'
      data-over-hero={overHero ? 'true' : 'false'}
      data-scrolled={isScrolled ? 'true' : 'false'}
      data-compact-brand={showBackButton ? 'true' : 'false'}
      style={{ paddingTop: 'var(--safe-top)' }}
    >
      <div className='flex h-14 items-center gap-2 px-3'>
        {showBackButton && <BackButton />}
        <div className='min-w-0 flex-1'>
          <BrandLogo />
        </div>
        <div className='flex shrink-0 items-center gap-2'>
          <ThemeToggle size='md' tone={controlTone} />
          <UserMenu quickActions={!showBackButton} overMedia={overMedia} />
        </div>
      </div>
    </header>
  );
};

export default MobileHeader;
