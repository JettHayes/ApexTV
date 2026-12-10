'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { readThemeColorAsHex } from '@/lib/theme-colors';

import {
  INITIAL_DARK_THEME_COLOR,
  INITIAL_THEME_COLOR,
} from '@/styles/theme-meta';

type Theme = 'light' | 'dark';
type ThemePreference = Theme | 'system';

type ThemeContextValue = {
  resolvedTheme: Theme;
  preference: ThemePreference;
  setTheme: (theme: Theme) => void;
  resetToSystem: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within ThemeProvider');
  return context;
}

function resolveSystemTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function applyThemeToDocument(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('light', theme === 'light');
  root.style.colorScheme = theme;
  const fallbackHex =
    theme === 'dark' ? INITIAL_DARK_THEME_COLOR : INITIAL_THEME_COLOR;
  const resolvedHex = readThemeColorAsHex('--ptv-page') || fallbackHex;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', resolvedHex);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [resolvedTheme, setResolvedTheme] = useState<Theme>('light');
  const preferenceRef = useRef<ThemePreference>('system');

  const syncTheme = useCallback((nextPref: ThemePreference) => {
    preferenceRef.current = nextPref;
    const nextResolved: Theme =
      nextPref === 'system' ? resolveSystemTheme() : nextPref;
    applyThemeToDocument(nextResolved);
    setPreference(nextPref);
    setResolvedTheme(nextResolved);
  }, []);

  const setTheme = useCallback(
    (theme: Theme) => {
      syncTheme(theme);
    },
    [syncTheme]
  );

  const resetToSystem = useCallback(() => {
    syncTheme('system');
  }, [syncTheme]);

  useEffect(() => {
    syncTheme('system');

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      if (preferenceRef.current === 'system') {
        syncTheme('system');
      }
    };

    media.addEventListener('change', handleMediaChange);
    return () => {
      media.removeEventListener('change', handleMediaChange);
    };
  }, [syncTheme]);

  const value = useMemo(
    () => ({ resolvedTheme, preference, setTheme, resetToSystem }),
    [resolvedTheme, preference, setTheme, resetToSystem]
  );
  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}
