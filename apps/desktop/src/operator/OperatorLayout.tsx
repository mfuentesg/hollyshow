import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Outlet } from "react-router-dom";
import { inTauri, useHost } from "../api/context";
import { useHostEvents } from "../hooks/useHostEvents";
import { ToastProvider, useToasts } from "../hooks/useToasts";
import { THEME_KEY, isAppearance, setAppearance, useAppearance } from "../lib/appearance";
import { CapoProvider } from "./capo/CapoContext";
import { CommandPalette } from "./CommandPalette";
import { FollowProvider } from "./follow/FollowContext";
import { ReassignOutput } from "./ReassignOutput";
import { outputName } from "../lib/outputs";
import { OperatorProvider, useOperator } from "./OperatorContext";
import { ShortcutsHelp } from "./ShortcutsHelp";
import { PairingRequests } from "./remote/PairingRequests";
import { RemoteProvider } from "./remote/RemoteContext";
import { TemplateDialog } from "./TemplateDialog";
import { TopBar } from "./TopBar";
import { UnsavedProvider } from "./Unsaved";
import {
  UpdateOverlay,
  UpdateProvider,
  createMemoryUpdateApi,
  createTauriUpdateApi,
} from "./update";
import { useOperatorKeys } from "./useOperatorKeys";

/** Update flow of the desktop shell; a harmless in-memory one in a plain browser. */
function UpdateGate({ children }: { children: ReactNode }) {
  const op = useOperator();
  const api = useMemo(() => (inTauri() ? createTauriUpdateApi() : createMemoryUpdateApi().api), []);
  // The host refuses to restart during service mode or with a live output; mirror that here so
  // the banner never offers a button that cannot work.
  return (
    <UpdateProvider api={api} busy={op.p.view.serviceMode}>
      {children}
    </UpdateProvider>
  );
}

/** Output ids out of a host event payload. */
function outputIds(payload: unknown): string[] {
  return Array.isArray(payload) ? payload.filter((i): i is string => typeof i === "string") : [];
}

/** "Retomar donde estabas" and the other one-off notices the host sends. */
function useHostNotices() {
  const op = useOperator();
  const host = useHost();
  const toasts = useToasts();
  const { t } = useTranslation();
  useEffect(() => {
    let alive = true;
    void host
      .startupInfo()
      .then((info) => {
        if (!alive) return;
        if (info.dbRecovered)
          toasts.push(t("startup.dbRecoveredTitle"), "warning", {
            detail: t("startup.dbRecovered"),
          });
        if (info.crashed)
          toasts.push(t("startup.crashedTitle"), "info", {
            detail: t("startup.crashed"),
            ttlMs: 8000,
          });
        if (info.resumed) {
          const where = info.playlist ?? t("startup.noService");
          toasts.push(
            info.hadLive
              ? t("startup.resumedLive", { playlist: where })
              : t("startup.resumed", { playlist: where }),
            "success",
          );
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host]);
  useHostEvents({
    closeBlocked: () =>
      toasts.push(t("startup.closeBlockedTitle"), "warning", { detail: t("startup.closeBlocked") }),
    monitors: () => void op.refreshHost(),
    outputReturned: () =>
      toasts.push(t("startup.monitorsChangedTitle"), "warning", {
        detail: t("startup.monitorsChanged"),
      }),
    outputOpened: (ids) => {
      for (const id of outputIds(ids)) {
        if (!op.p.view.outputs[id]) continue;
        const name = outputName(op.p.view.outputs, id, t);
        toasts.push(t("outputs.openedTitle", { name }), "success", {
          detail: t("outputs.openedDetail"),
        });
      }
    },
    outputPaused: (ids) =>
      toasts.push(t("startup.outputPausedTitle"), "error", {
        detail: t("startup.outputPaused"),
        ttlMs: 30000,
        content: (dismiss) => <ReassignOutput outputs={outputIds(ids)} onDone={dismiss} />,
      }),
  });
}

function Shell() {
  const op = useOperator();
  const host = useHost();
  const appearance = useAppearance();
  useEffect(() => {
    void host.setWindowTheme(appearance === "system" ? null : appearance).catch(() => {});
  }, [host, appearance]);
  const { i18n } = useTranslation();
  useEffect(() => {
    void host
      .getSetting("ui.language")
      .then((l) => (l === "es" || l === "en") && void i18n.changeLanguage(l))
      .catch(() => {});
    void host
      .getSetting(THEME_KEY)
      .then((v) => isAppearance(v) && setAppearance(v))
      .catch(() => {});
  }, [host, i18n]);
  useHostNotices();
  const [templates, setTemplates] = useState(false);
  useOperatorKeys(op, () => op.setHelpOpen(true));
  return (
    <div className="op-shell">
      <TopBar />
      <UpdateOverlay />
      <div className="op-body">
        <Outlet />
      </div>
      <PairingRequests />
      {op.paletteOpen && (
        <CommandPalette
          onClose={() => op.setPaletteOpen(false)}
          onOpenHelp={() => op.setHelpOpen(true)}
          onOpenTemplates={() => setTemplates(true)}
        />
      )}
      {op.helpOpen && <ShortcutsHelp onClose={() => op.setHelpOpen(false)} />}
      {templates && <TemplateDialog onClose={() => setTemplates(false)} />}
    </div>
  );
}

/** Operator window: providers + the top bar over the active screen. */
export function OperatorLayout() {
  return (
    <ToastProvider>
      <OperatorProvider>
        <UpdateGate>
          <RemoteProvider>
            <CapoProvider>
              <FollowProvider>
                <UnsavedProvider>
                  <Shell />
                </UnsavedProvider>
              </FollowProvider>
            </CapoProvider>
          </RemoteProvider>
        </UpdateGate>
      </OperatorProvider>
    </ToastProvider>
  );
}
