import { IconButton, IconCheck, IconClose, IconError, IconInfo, IconWarning } from "@hollyshow/ui";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Toaster, toast } from "sonner";
import { describeError } from "../lib/errors";

export type ToastKind = "info" | "success" | "warning" | "error";

export interface ToastOptions {
  /** What it means and what to do, under the title. */
  detail?: string;
  /** Raw text of the host, for support. */
  code?: string;
  /** Buttons or menus; gets a way to dismiss the toast. */
  content?: (dismiss: () => void) => ReactNode;
  ttlMs?: number;
}

interface ToastApi {
  push: (title: string, kind?: ToastKind, options?: ToastOptions) => void;
  /** Says an error in the user's words. `title` names what was being done. */
  error: (e: unknown, title?: string) => void;
}

const ICON = {
  info: IconInfo,
  success: IconCheck,
  warning: IconWarning,
  error: IconError,
} as const;

/** What went wrong has to be read; what went well, only noticed. */
const TTL_MS: Record<ToastKind, number> = {
  info: 5000,
  success: 4000,
  warning: 12000,
  error: 12000,
};

const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const api = useMemo<ToastApi>(() => {
    const push: ToastApi["push"] = (title, kind = "info", options = {}) => {
      const Icon = ICON[kind];
      toast.custom(
        (id) => {
          const dismiss = () => toast.dismiss(id);
          return (
            <div
              className={`toast toast--${kind}`}
              role={kind === "error" || kind === "warning" ? "alert" : undefined}
            >
              <span className="toast__icon" aria-hidden="true">
                <Icon />
              </span>
              <div className="toast__text">
                <span className="toast__title">{title}</span>
                {options.detail && <span className="toast__detail">{options.detail}</span>}
                {options.code && <span className="toast__code">{options.code}</span>}
                {options.content?.(dismiss)}
              </div>
              <IconButton
                className="toast__close"
                aria-label={t("alerts.dismiss")}
                onClick={dismiss}
              >
                <IconClose />
              </IconButton>
            </div>
          );
        },
        // The same message twice is one toast, not a pile.
        { id: `${kind}:${title}`, duration: options.ttlMs ?? TTL_MS[kind] },
      );
    };
    return {
      push,
      error: (e, title) => {
        const n = describeError(e, t);
        // With a title of its own, the generic one adds nothing; a known cause does.
        const known = !n.code && n.title !== t("alerts.generic.title");
        push(title ?? n.title, "error", {
          detail: title && known ? `${n.title}. ${n.detail}` : n.detail,
          code: n.code,
        });
      },
    };
  }, [t]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Toaster
        className="toaster"
        position="bottom-center"
        offset={{ bottom: 50 }}
        gap={10}
        visibleToasts={3}
        containerAriaLabel={t("alerts.region")}
      />
    </ToastContext.Provider>
  );
}

export function useToasts(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToasts must be used inside <ToastProvider>");
  return ctx;
}
