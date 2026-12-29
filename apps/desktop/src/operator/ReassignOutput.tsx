import type { MonitorInfo } from "@hollyshow/protocol";
import { Button, IconMonitor } from "@hollyshow/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHost } from "../api/context";
import { useToasts } from "../hooks/useToasts";
import { monitorLabel } from "./settings/OutputsSettings";

/**
 * One-click recovery for a paused output (its monitor vanished): a "Reasignar" button with a
 * small menu of the screens free to take it, never the operator's own. With no such screen there
 * is nothing to offer. The pick re-opens the output window there.
 */
export function ReassignOutput({ outputs, onDone }: { outputs: string[]; onDone: () => void }) {
  const { t } = useTranslation();
  const host = useHost();
  const toasts = useToasts();
  const [open, setOpen] = useState(false);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([host.listMonitors(), host.operatorMonitor()])
      .then(([m, here]) => alive && setMonitors(m.filter((x) => x.index !== here)))
      .catch((e) => toasts.error(e));
    return () => {
      alive = false;
    };
  }, [host, toasts]);

  if (outputs.length === 0 || monitors.length === 0) return null;

  const assign = async (monitor: number) => {
    setBusy(true);
    try {
      for (const id of outputs) await host.openOutput(id, monitor);
      toasts.push(t("startup.reassigned", { n: monitor + 1 }), "success");
      onDone();
    } catch (e) {
      toasts.error(e);
      setBusy(false);
    }
  };

  return (
    <div className="toast__actions">
      <Button
        icon={<IconMonitor />}
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {t("startup.reassign")}
      </Button>
      {open && (
        <ul className="toast__menu" role="menu" aria-label={t("startup.reassignMenu")}>
          {monitors.map((m) => (
            <li key={m.index} role="none">
              <button
                type="button"
                role="menuitem"
                className="toast__item"
                disabled={busy}
                onClick={() => void assign(m.index)}
              >
                {monitorLabel(m, t)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
