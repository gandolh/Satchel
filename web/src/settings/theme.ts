import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark" | "system";

const KEY = "satchel.theme";
const LEGACY_KEY = "theme";

export const THEME_COLOR = { light: "#9e4502", dark: "#eb9c6a" } as const;

function isTheme(value: unknown): value is Theme {
  return value === "light" || value === "dark" || value === "system";
}

function readLegacyTheme(): Theme | null {
  const value = localStorage.getItem(LEGACY_KEY);
  return isTheme(value) ? value : null;
}

function saved(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    if (isTheme(value)) return value;
    const legacy = readLegacyTheme();
    if (legacy === null) return "light";
    localStorage.setItem(KEY, legacy);
    return legacy;
  } catch {
    return "light";
  }
}

const query = typeof window === "undefined" ? null : window.matchMedia("(prefers-color-scheme: dark)");
let current: Theme = typeof window === "undefined" ? "light" : saved();
const listeners = new Set<() => void>();

function apply(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  const dark = theme === "dark" || (theme === "system" && query?.matches === true);
  document
    .querySelector('meta[name="color-scheme"]')
    ?.setAttribute("content", theme === "system" ? "light dark" : theme);
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", dark ? THEME_COLOR.dark : THEME_COLOR.light);
}

if (typeof window !== "undefined") {
  apply(current);
  query?.addEventListener("change", () => apply(current));
}

function getTheme(): Theme {
  return current;
}

export function setTheme(theme: Theme): void {
  current = theme;
  apply(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage is blocked (a private window): the choice lasts until the tab closes.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, getTheme, () => "light");
}
