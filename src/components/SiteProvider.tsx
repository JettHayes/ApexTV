'use client';

import { createContext, ReactNode, useContext } from 'react';

import type { AdminBranding } from '@/lib/admin-branding';
import { DEFAULT_SITE_ANNOUNCEMENT, DEFAULT_SITE_NAME, resolveSiteName } from '@/lib/site-brand';

const SiteContext = createContext<{
  siteName: string;
  branding?: AdminBranding;
  announcement?: string;
  announcementDisplayMode?: 'once' | 'every';
  tmdbEnabled: boolean;
  tmdbConfigured: boolean;
}>({
  // 默认值
  siteName: DEFAULT_SITE_NAME,
  announcement: DEFAULT_SITE_ANNOUNCEMENT,
  announcementDisplayMode: 'once',
  tmdbEnabled: false,
  tmdbConfigured: false,
});

export const useSite = () => useContext(SiteContext);

export function SiteProvider({
  children,
  branding,
  siteName,
  announcement = DEFAULT_SITE_ANNOUNCEMENT,
  announcementDisplayMode,
  tmdbEnabled = false,
}: {
  children: ReactNode;
  siteName: string;
  branding?: AdminBranding;
  announcement?: string;
  announcementDisplayMode?: 'once' | 'every';
  tmdbEnabled?: boolean;
}) {
  const configured = Boolean(tmdbEnabled);
  return (
    <SiteContext.Provider
      value={{
        siteName: resolveSiteName(siteName),
        branding,
        announcement,
        announcementDisplayMode,
        tmdbEnabled: configured,
        tmdbConfigured: configured,
      }}
    >
      {children}
    </SiteContext.Provider>
  );
}
