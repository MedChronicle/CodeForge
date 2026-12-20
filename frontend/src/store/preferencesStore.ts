import { create } from 'zustand';
import { devtools, subscribeWithSelector } from 'zustand/middleware';

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

export type Theme = 'dark' | 'light';
export type ThemeMode = Theme | 'system';

interface PreferencesState {
  /** What the user chose: 'dark', 'light' or 'system'. */
  themeMode: ThemeMode;
  /** The theme actually applied (system is resolved to dark or light). */
  theme: Theme;
  language: string;

  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  setThemeMode: (mode: ThemeMode) => void;
  setLanguage: (language: string) => void;
  resetPreferences: () => void;
}

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const THEME_KEY = 'algoforge.theme';
const LANGUAGE_KEY = 'algoforge.language';

export const SUPPORTED_LANGUAGES = ['python', 'javascript', 'typescript', 'java', 'cpp', 'go', 'rust'] as const;
const DEFAULT_LANGUAGE = 'python';
const DEFAULT_THEME_MODE: ThemeMode = 'dark'; // matches the previous default

/* -------------------------------------------------------------------------- */
/* Safe storage helpers (private mode / blocked storage / SSR)                */
/* -------------------------------------------------------------------------- */

const canUseDOM = typeof window !== 'undefined' && typeof document !== 'undefined';

function readStorage(key: string): string | null {
  if (!canUseDOM) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  if (!canUseDOM) return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Storage can be full or blocked; the preference still works for this session.
  }
}

function removeStorage(key: string) {
  if (!canUseDOM) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/* -------------------------------------------------------------------------- */
/* Theme helpers                                                              */
/* -------------------------------------------------------------------------- */

const isThemeMode = (value: unknown): value is ThemeMode =>
  value === 'dark' || value === 'light' || value === 'system';

const systemQuery = () =>
  canUseDOM && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;

function resolveTheme(mode: ThemeMode): Theme {
  if (mode !== 'system') return mode;
  return systemQuery()?.matches === false ? 'light' : 'dark';
}

function applyTheme(theme: Theme) {
  if (!canUseDOM) return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;

  // Keep the mobile browser chrome in sync with the page.
  const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'dark' ? '#080a13' : '#f6f7fb';
}

/** Runs the change with view transitions where supported, so theme switches cross-fade. */
function withThemeTransition(update: () => void) {
  const reduceMotion = canUseDOM && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const doc = canUseDOM ? (document as Document & { startViewTransition?: (cb: () => void) => unknown }) : null;

  if (!doc?.startViewTransition || reduceMotion) {
    update();
    return;
  }
  doc.startViewTransition(update);
}

/* -------------------------------------------------------------------------- */
/* Initial values                                                             */
/* -------------------------------------------------------------------------- */

function readInitialThemeMode(): ThemeMode {
  const stored = readStorage(THEME_KEY);
  return isThemeMode(stored) ? stored : DEFAULT_THEME_MODE;
}

function readInitialLanguage(): string {
  const stored = readStorage(LANGUAGE_KEY);
  return stored && stored.trim() ? stored : DEFAULT_LANGUAGE;
}

const initialMode = readInitialThemeMode();
const initialTheme = resolveTheme(initialMode);
applyTheme(initialTheme); // apply immediately so the first paint has the right theme

/* -------------------------------------------------------------------------- */
/* Store                                                                      */
/* -------------------------------------------------------------------------- */

export const usePreferencesStore = create<PreferencesState>()(
  devtools(
    subscribeWithSelector((set, get) => ({
      themeMode: initialMode,
      theme: initialTheme,
      language: readInitialLanguage(),

      setThemeMode: (mode) => {
        if (!isThemeMode(mode)) return;
        const theme = resolveTheme(mode);
        writeStorage(THEME_KEY, mode);
        withThemeTransition(() => {
          applyTheme(theme);
          set({ themeMode: mode, theme }, false, 'preferences/setThemeMode');
        });
      },

      setTheme: (theme) => get().setThemeMode(theme),

      // Same behavior as before: flips between dark and light.
      toggleTheme: () => get().setThemeMode(get().theme === 'dark' ? 'light' : 'dark'),

      setLanguage: (language) => {
        const next = language.trim().toLowerCase();
        if (!next || next === get().language) return;
        writeStorage(LANGUAGE_KEY, next);
        set({ language: next }, false, 'preferences/setLanguage');
      },

      resetPreferences: () => {
        removeStorage(THEME_KEY);
        removeStorage(LANGUAGE_KEY);
        const theme = resolveTheme(DEFAULT_THEME_MODE);
        applyTheme(theme);
        set(
          { themeMode: DEFAULT_THEME_MODE, theme, language: DEFAULT_LANGUAGE },
          false,
          'preferences/reset',
        );
      },
    })),
    { name: 'preferences-store', enabled: import.meta.env.DEV },
  ),
);

/* -------------------------------------------------------------------------- */
/* Side-effects: OS theme changes + cross-tab sync                            */
/* -------------------------------------------------------------------------- */

if (canUseDOM) {
  // 1. Follow the OS when the user picked "system".
  systemQuery()?.addEventListener('change', () => {
    const { themeMode } = usePreferencesStore.getState();
    if (themeMode !== 'system') return;
    const theme = resolveTheme('system');
    applyTheme(theme);
    usePreferencesStore.setState({ theme }, false, 'preferences/systemChange');
  });

  // 2. Keep other tabs in sync.
  window.addEventListener('storage', (event) => {
    if (event.key === THEME_KEY) {
      const mode = isThemeMode(event.newValue) ? event.newValue : DEFAULT_THEME_MODE;
      const theme = resolveTheme(mode);
      applyTheme(theme);
      usePreferencesStore.setState({ themeMode: mode, theme }, false, 'preferences/crossTab/theme');
    }
    if (event.key === LANGUAGE_KEY) {
      usePreferencesStore.setState(
        { language: event.newValue?.trim() || DEFAULT_LANGUAGE },
        false,
        'preferences/crossTab/language',
      );
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Selectors                                                                  */
/* -------------------------------------------------------------------------- */

export const selectTheme = (s: PreferencesState) => s.theme;
export const selectThemeMode = (s: PreferencesState) => s.themeMode;
export const selectIsDark = (s: PreferencesState) => s.theme === 'dark';
export const selectLanguage = (s: PreferencesState) => s.language;
