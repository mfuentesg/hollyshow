import type { TFunction } from "i18next";

export interface ErrorNotice {
  title: string;
  /** What to do about it. */
  detail: string;
  /** As the host reported it, for whoever gives support. */
  code?: string;
}

/** Codes of the host with words of their own under `alerts.<key>`. */
const KEYS: Record<string, string> = {
  locked: "locked",
  not_found: "notFound",
  busy: "busy",
  not_ready: "notReady",
  unauthorized: "forbidden",
  forbidden: "forbidden",
  invalid: "invalid",
  window: "window",
  invalid_window: "window",
  invalid_output_id: "window",
  monitor: "window",
};

export function errorCode(e: unknown): string | null {
  return e && typeof e === "object" && "code" in e && typeof e.code === "string" ? e.code : null;
}

export function errorText(e: unknown): string {
  if (typeof e === "string") return e;
  if (e && typeof e === "object" && "message" in e && typeof e.message === "string") {
    return e.message;
  }
  return "";
}

/** An error in the user's words: what happened, what to do. The raw text (English) goes last. */
export function describeError(e: unknown, t: TFunction): ErrorNotice {
  const code = errorCode(e);
  const key = code ? KEYS[code] : undefined;
  if (key) return { title: t(`alerts.${key}.title`), detail: t(`alerts.${key}.detail`) };
  const raw = [code, errorText(e)].filter(Boolean).join(": ");
  return {
    title: t("alerts.generic.title"),
    detail: t("alerts.generic.detail"),
    ...(raw && { code: raw }),
  };
}
