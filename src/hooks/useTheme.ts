import {useEffect, useState} from 'react';
import type {ThemeMode} from '@/src/types/domain';

const THEME_STORAGE_KEY = 'campusflow-theme';

export function resolveDarkClass(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function applyThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // ignore storage restriction
  }
  const isDark = resolveDarkClass(mode);
  document.documentElement.classList.toggle('dark', isDark);
}

export function useThemeSync(settingsTheme: ThemeMode) {
  const [isDark, setIsDark] = useState<boolean>(() => resolveDarkClass(settingsTheme));

  useEffect(() => {
    applyThemeMode(settingsTheme);
    setIsDark(resolveDarkClass(settingsTheme));

    if (settingsTheme !== 'system' || typeof window === 'undefined') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = () => {
      applyThemeMode('system');
      setIsDark(media.matches);
    };
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [settingsTheme]);

  return {isDark};
}
