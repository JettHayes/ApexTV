'use client';

import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { readThemeColorAsHex } from '@/lib/theme-colors';

import {
  INITIAL_DARK_THEME_COLOR,
  INITIAL_THEME_COLOR,
  THEME_STORAGE_KEY,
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

function readStoredPreference(): ThemePreference {
  if (typeof window === 'undefined') return 'system';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // localStorage 不可用时安全回落为跟随系统
  }
  return 'system';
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

  const syncTheme = useCallback((nextPref: ThemePreference) => {
    const nextResolved: Theme =
      nextPref === 'system' ? resolveSystemTheme() : nextPref;
    applyThemeToDocument(nextResolved);
    setPreference(nextPref);
    setResolvedTheme(nextResolved);
  }, []);

  const setTheme = useCallback(
    (theme: Theme) => {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      } catch {
        // 忽略存储写入受限
      }
      syncTheme(theme);
    },
    [syncTheme]
  );

  const resetToSystem = useCallback(() => {
    try {
      window.localStorage.removeItem(THEME_STORAGE_KEY);
    } catch {
      // 忽略存储移除受限
    }
    syncTheme('system');
  }, [syncTheme]);

  useEffect(() => {
    const stored = readStoredPreference();
    syncTheme(stored);

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleMediaChange = () => {
      if (readStoredPreference() === 'system') {
        syncTheme('system');
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) {
        syncTheme(readStoredPreference());
      }
    };

    media.addEventListener('change', handleMediaChange);
    window.addEventListener('storage', handleStorage);
    return () => {
      media.removeEventListener('change', handleMediaChange);
      window.removeEventListener('storage', handleStorage);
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
