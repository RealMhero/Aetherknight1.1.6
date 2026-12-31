import { useEffect, useState } from 'react';

export type GameLanguage = 'th' | 'en';

const LANGUAGE_STORAGE_KEY = 'aetherknight_language_v1';
const listeners = new Set<(lang: GameLanguage) => void>();

/**
 * Detects initial language automatically when the player has not manually chosen one:
 * - Users in Thailand (timezone Asia/Bangkok or browser language starting with "th") get Thai ('th').
 * - All other regions automatically default to English ('en').
 */
export function detectDefaultLanguage(): GameLanguage {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'th';
  }
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    if (tz.toLowerCase() === 'asia/bangkok') {
      return 'th';
    }
  } catch {
    // ignore Intl errors
  }
  try {
    const langs =
      Array.isArray(navigator.languages) && navigator.languages.length > 0
        ? navigator.languages
        : [navigator.language || ''];
    if (langs.some((l) => typeof l === 'string' && l.toLowerCase().startsWith('th'))) {
      return 'th';
    }
    return 'en';
  } catch {
    return 'th';
  }
}

export function getActiveLanguage(): GameLanguage {
  if (typeof window === 'undefined') return 'th';
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (saved === 'th' || saved === 'en') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return detectDefaultLanguage();
}

export function setActiveLanguage(lang: GameLanguage): void {
  const next: GameLanguage = lang === 'en' ? 'en' : 'th';
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
    try {
      document.documentElement.lang = next;
    } catch {
      // ignore DOM errors
    }
  }
  for (const listener of listeners) {
    try {
      listener(next);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function subscribeLanguage(listener: (lang: GameLanguage) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useLanguage(): [GameLanguage, (lang: GameLanguage) => void] {
  const [lang, setLang] = useState<GameLanguage>(() => getActiveLanguage());
  useEffect(() => {
    const sync = (next: GameLanguage) => setLang(next);
    const unsub = subscribeLanguage(sync);
    const onStorage = (e: StorageEvent) => {
      if (e.key === LANGUAGE_STORAGE_KEY && (e.newValue === 'th' || e.newValue === 'en')) {
        setLang(e.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      unsub();
      window.removeEventListener('storage', onStorage);
    };
  }, []);
  return [lang, setActiveLanguage];
}

export function pickText(lang: GameLanguage, th: string, en: string): string {
  return lang === 'en' ? en : th;
}
