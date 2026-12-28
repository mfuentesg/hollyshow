import { useSyncExternalStore } from "react";
import { KEYS, safeStorage } from "./safeStorage";

/** Theme of this phone. Dark unless the person changes it: a white screen lights up a dark room. */
export type Theme = "dark" | "light";

const COLOR: Record<Theme, string> = { dark: "#0e1013", light: "#e8e5df" };
let current: Theme = "dark";
const listeners = new Set<() => void>();

/** Paints a theme without storing it. */
export function paintTheme(theme: Theme): void {
  current = theme;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", COLOR[theme]);
  listeners.forEach((l) => l());
}

export function savedTheme(): Theme {
  return safeStorage.get(KEYS.theme) === "light" ? "light" : "dark";
}

export function toggleTheme(): void {
  const next = current === "dark" ? "light" : "dark";
  safeStorage.set(KEYS.theme, next);
  paintTheme(next);
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
