import { create } from "zustand";

const STORAGE_KEY = "healthify.theme";
/** The key used before the project settled on the `healthify.*` prefix. */
const LEGACY_STORAGE_KEY = "nutritrack-theme";

export type Theme = "light" | "dark";

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(theme);
  // Lets the browser paint form controls, scrollbars and the address bar to
  // match. Without it a dark page keeps a white scrollbar and white date picker.
  root.style.colorScheme = theme;
}

/**
 * An explicit choice wins; otherwise follow the operating system.
 *
 * The previous version defaulted to light unconditionally, so somebody running
 * their machine in dark mode got a white screen on first load and had to find
 * the toggle. Reading `prefers-color-scheme` is the answer they already gave.
 */
function getStoredTheme(): Theme {
  if (typeof window === "undefined") return "light";

  const stored = localStorage.getItem(STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
  if (stored === "dark" || stored === "light") return stored;

  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** Call before React mounts to avoid a flash of the wrong theme. */
export function initTheme() {
  applyTheme(getStoredTheme());
}

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
  hydrate: () => void;
}

export const useThemeStore = create<ThemeState>((set, get) => ({
  // Matches `initTheme`, which has already run against the DOM by the time any
  // component subscribes — so the store and the `<html>` class agree on the
  // first render rather than after a hydrate.
  theme: typeof window === "undefined" ? "light" : getStoredTheme(),

  setTheme: (theme) => {
    localStorage.setItem(STORAGE_KEY, theme);
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    applyTheme(theme);
    set({ theme });
  },

  toggleTheme: () => {
    get().setTheme(get().theme === "light" ? "dark" : "light");
  },

  hydrate: () => {
    const theme = getStoredTheme();
    applyTheme(theme);
    set({ theme });
  },
}));
