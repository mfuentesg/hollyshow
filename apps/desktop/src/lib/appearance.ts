import { useSyncExternalStore } from "react";

/** Theme of the operator window. The projector and the stage display never take one. */
export type Appearance = "system" | "dark" | "light";

export const THEME_KEY = "ui.theme";
export const APPEARANCES: readonly Appearance[] = ["system", "light", "dark"];
// Dark unless asked for: services run in dark rooms, and an update must not light up the booth.
const DEFAULT: Appearance = "dark";
// A copy next to the page, so the first paint already has the right theme.
const CACHE = `hollyshow.${THEME_KEY}`;
const LIGHT = "(prefers-color-scheme: light)";

export function isAppearance(v: unknown): v is Appearance {
  return APPEARANCES.includes(v as Appearance);
}

export function resolveTheme(a: Appearance, systemIsLight: boolean): "dark" | "light" {
  return a === "system" ? (systemIsLight ? "light" : "dark") : a;
}

function cached(): Appearance {
  try {
    const v = window.localStorage.getItem(CACHE);
    return isAppearance(v) ? v : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

let current: Appearance = DEFAULT;
const listeners = new Set<() => void>();

function paint(): void {
  document.documentElement.dataset.theme = resolveTheme(
    current,
    window.matchMedia?.(LIGHT).matches ?? false,
  );
}

export function setAppearance(a: Appearance): void {
  current = a;
  try {
    window.localStorage.setItem(CACHE, a);
  } catch {
    /* storage unavailable: the host keeps the setting */
  }
  paint();
  listeners.forEach((l) => l());
}

/** Call once before the first render. Output and stage windows are left alone. */
export function startAppearance(hash: string): void {
  if (/^#\/(output|stage)(\/|$)/.test(hash)) return;
  current = cached();
  paint();
  window.matchMedia?.(LIGHT).addEventListener("change", paint);
}

export function useAppearance(): Appearance {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
