'use client';

import { createContext, ReactNode, useContext } from 'react';

import { DEFAULT_SITE_ANNOUNCEMENT, DEFAULT_SITE_NAME, resolveSiteName } from '@/lib/site-brand';

const SiteContext = createContext<{
  siteName: string;
  announcement?: string;
  announcementDisplayMode?: 'once' | 'every';
  tmdbApiKey?: string;
  tmdbEnabled?: boolean;
}>({
  // 默认值
  siteName: DEFAULT_SITE_NAME,
  announcement: DEFAULT_SITE_ANNOUNCEMENT,
  announcementDisplayMode: 'once',
  tmdbApiKey: '',
  tmdbEnabled: false,
});

export const useSite = () => useContext(SiteContext);

export function SiteProvider({
  children,
  siteName,
  announcement = DEFAULT_SITE_ANNOUNCEMENT,
  announcementDisplayMode,
  tmdbApiKey,
  tmdbEnabled = Boolean(tmdbApiKey?.trim()),
}: {
  children: ReactNode;
  siteName: string;
  announcement?: string;
  announcementDisplayMode?: 'once' | 'every';
  tmdbApiKey?: string;
  tmdbEnabled?: boolean;
}) {
  return (
    <SiteContext.Provider
      value={{ siteName: resolveSiteName(siteName), announcement, announcementDisplayMode, tmdbApiKey, tmdbEnabled }}
    >
      {children}
    </SiteContext.Provider>
  );
}
