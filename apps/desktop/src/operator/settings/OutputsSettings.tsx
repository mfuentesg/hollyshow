import type { MonitorInfo, OutputId, OutputLook } from "@hollyshow/protocol";
import {
  Button,
  EmptyState,
  Field,
  IconClose,
  IconInfo,
  IconMonitor,
  IconPlus,
  Notice,
  Select,
  StatusDot,
  SwitchRow,
} from "@hollyshow/ui";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHost } from "../../api/context";
import { useHostEvents } from "../../hooks/useHostEvents";
import { useToasts } from "../../hooks/useToasts";
import { cmd } from "../../lib/cmd";
import { outputName } from "../../lib/outputs";
import { useOperator } from "../OperatorContext";

export function monitorLabel(
  m: MonitorInfo,
  t: (k: string, o?: Record<string, unknown>) => string,
): string {
  return t("settings.outputs.monitorLabel", {
    n: m.index + 1,
    name: m.name ?? t("settings.outputs.unnamed"),
    w: m.width,
    h: m.height,
    primary: m.isPrimary ? ` · ${t("settings.outputs.primary")}` : "",
  });
}

const isMac = typeof navigator !== "undefined" && /Mac/.test(navigator.platform);

/** Outputs and monitor selection, with a look (theme, blackout behavior) per output. */
export function OutputsSettings() {
  const { t } = useTranslation();
  const host = useHost();
  const op = useOperator();
  const { health, refreshHost } = op;
  const toasts = useToasts();
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [here, setHere] = useState<number | null>(null);
  const assigned = op.windows ?? {};
  const outputs = Object.entries(op.p.view.outputs) as [OutputId, OutputLook][];

  const refresh = useCallback(async () => {
    try {
      const [m, h] = await Promise.all([host.listMonitors(), host.operatorMonitor()]);
      setMonitors(m);
      setHere(h);
      await refreshHost();
    } catch (e) {
      toasts.error(e);
    }
  }, [host, refreshHost, toasts]);
  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [host]);

  useHostEvents({ monitors: () => void refresh() });
  // Screens an output may use: any but the operator's.
  const others = monitors.filter((m) => (here === null ? monitors.length > 1 : m.index !== here));
  const alone = monitors.length > 0 && others.length === 0;

  const setLook = (id: OutputId, look: OutputLook, patch: Partial<OutputLook>) =>
    void op.send(cmd.setOutputLook(id, { ...look, ...patch }));

  const open = async (id: OutputId, monitor: number | null) => {
    try {
      await host.openOutput(id, monitor);
      await refresh();
    } catch (e) {
      toasts.error(e);
    }
  };

  return (
    <div className="settings-page">
      <header>
        <h1>{t("settings.outputs.title")}</h1>
        <p>{t("settings.outputs.intro")}</p>
      </header>

      {alone && (
        <Notice tone="info" title={t("outputs.noMonitorTitle")}>
          <p>{t("outputs.noMonitorHint")}</p>
          <p>{t(isMac ? "outputs.extendMac" : "outputs.extendWindows")}</p>
        </Notice>
      )}

      <section className="card" aria-labelledby="out-health">
        <h2 id="out-health" className="card__title">
          {t("settings.outputs.healthTitle")}
        </h2>
        {health ? (
          <dl className="health">
            {(
              [
                ["fps", Math.round(health.fps)],
                ["dropped", health.droppedFrames],
                ["cpu", `${Math.round(health.cpuPercent)}%`],
                ["ram", `${Math.round(health.ramMb)} MB`],
              ] as const
            ).map(([k, v]) => (
              <div key={k}>
                <dt>{t(`settings.outputs.${k}`)}</dt>
                <dd className="num">{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <EmptyState row icon={<IconInfo />}>
            {t("settings.outputs.noHealth")}
          </EmptyState>
        )}
        <p className="muted small">{t("settings.outputs.healthHint")}</p>
      </section>

      {outputs.map(([id, look]) => {
        const win = assigned[id];
        const isOpen = id in assigned;
        const waiting = isOpen && win === null;
        return (
          <section key={id} className="card" aria-labelledby={`out-${id}`}>
            <div className="card__head">
              <span className="remote-tile" aria-hidden="true">
                <IconMonitor size={15} />
              </span>
              <h2 id={`out-${id}`} className="card__title grow">
                {outputName(op.p.view.outputs, id, t)}
              </h2>
              <span className="window-state">
                <StatusDot state={waiting ? "warn" : isOpen ? "ok" : "off"} />
                {t(
                  waiting
                    ? "settings.outputs.waiting"
                    : isOpen
                      ? "settings.outputs.windowOpen"
                      : "settings.outputs.windowClosed",
                )}
              </span>
            </div>
            <div className="song-fields">
              <Field label={t("settings.outputs.monitor")}>
                {(fid) => (
                  <Select
                    id={fid}
                    disabled={alone}
                    value={win === undefined || win === null ? "auto" : String(win)}
                    onChange={(e) =>
                      void open(id, e.target.value === "auto" ? null : Number(e.target.value))
                    }
                  >
                    <option value="auto">{t("settings.outputs.auto")}</option>
                    {others.map((m) => (
                      <option key={m.index} value={m.index}>
                        {monitorLabel(m, t)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label={t("settings.outputs.theme")}>
                {(fid) => (
                  <Select
                    id={fid}
                    value={look.themeId ?? ""}
                    onChange={(e) => setLook(id, look, { themeId: e.target.value || null })}
                  >
                    <option value="">{t("songs.themeDefault")}</option>
                    {op.themes.map((th) => (
                      <option key={th.id} value={th.id}>
                        {th.name}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <div className="switches">
              <SwitchRow
                label={t("settings.outputs.enabled")}
                checked={look.enabled}
                onChange={(v) => setLook(id, look, { enabled: v })}
              />
              <SwitchRow
                label={t("settings.outputs.followsBlackout")}
                checked={look.followsBlackout}
                onChange={(v) => setLook(id, look, { followsBlackout: v })}
              />
            </div>
            <div className="settings-actions">
              <Button
                icon={<IconMonitor />}
                size="sm"
                onClick={() =>
                  void (alone ? host.previewOutput(id).catch(toasts.error) : open(id, win ?? null))
                }
              >
                {t(
                  alone
                    ? "settings.outputs.preview"
                    : isOpen && !waiting
                      ? "settings.outputs.reopen"
                      : "settings.outputs.open",
                )}
              </Button>
              {isOpen && (
                <Button
                  icon={<IconClose />}
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    void host.closeOutput(id).then(refresh).catch(toasts.error);
                  }}
                >
                  {t(waiting ? "settings.outputs.dontOpen" : "settings.outputs.close")}
                </Button>
              )}
            </div>
          </section>
        );
      })}

      <section className="card" aria-labelledby="out-add">
        <h2 id="out-add" className="card__title">
          {t("settings.outputs.addTitle")}
        </h2>
        <div className="settings-actions">
          {(["secondary", "lowerThird", "stage"] as const)
            .filter((k) => k !== "stage" || !outputs.some(([, l]) => l.kind === "stage"))
            .map((k) => (
              <Button
                key={k}
                size="sm"
                onClick={() => {
                  const taken = new Set(outputs.map(([id]) => id));
                  let n = 1;
                  const base = k === "secondary" ? "aux" : k === "lowerThird" ? "lower" : "stage";
                  while (taken.has(k === "stage" ? base : `${base}${n}`)) n++;
                  const id = k === "stage" ? base : `${base}${n}`;
                  void op.send(
                    cmd.setOutputLook(id, {
                      kind: k,
                      themeId: null,
                      enabled: true,
                      followsBlackout: k !== "stage",
                    }),
                  );
                }}
              >
                <IconPlus />
                {t(`outputs.kind.${k}`)}
              </Button>
            ))}
        </div>
      </section>
    </div>
  );
}
