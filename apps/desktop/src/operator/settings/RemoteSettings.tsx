import { Field, IconDown, IconPhone, Select, SwitchRow } from "@hollyshow/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useHost } from "../../api/context";
import { useNow } from "../../hooks/useNow";
import { useToasts } from "../../hooks/useToasts";
import { useOperator } from "../OperatorContext";
import { Connect, Fingerprint } from "../remote/Connect";
import { DeviceRow } from "../remote/DeviceRow";
import type { ConnectTarget } from "../remote/RemoteContext";

const TARGETS = ["phone", "tracks", "pin"] as const;

function ago(ms: number, t: (k: string, o?: Record<string, unknown>) => string): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return t("settings.remote.agoSecs", { n: s });
  if (s < 3600) return t("settings.remote.agoMins", { n: Math.round(s / 60) });
  return t("settings.remote.agoHours", { n: Math.round(s / 3600) });
}

/**
 * Remote control, laid out as in Holly Tracks: turn it on, connect something, see who is connected.
 * HTTPS, the validity of the codes and the addresses are folded under "Advanced".
 */
export function RemoteSettings() {
  const { t } = useTranslation();
  const host = useHost();
  const { pairing, devices, refreshHost } = useOperator();
  const toasts = useToasts();
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<ConnectTarget | null>(null);

  const guard = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await refreshHost();
    } catch (e) {
      toasts.error(e);
    } finally {
      setBusy(false);
    }
  };

  const enabled = pairing?.enabled ?? false;
  // With the server off nobody is connected, whatever the last poll said.
  const sorted = devices
    .map((d) => ({ ...d, connected: enabled && d.connected }))
    .sort((a, b) => Number(b.connected) - Number(a.connected));
  const addresses = pairing?.urls?.length ? pairing.urls : pairing?.url ? [pairing.url] : [];

  return (
    <div className="stack remote-settings">
      <header>
        <h1>{t("settings.remote.title")}</h1>
        <p className="muted">{t("settings.remote.intro")}</p>
      </header>

      <section className="remote-card">
        <SwitchRow
          label={
            <span className="stack gap-4">
              <strong>{t("remote.allow")}</strong>
              {!enabled && <span className="muted small">{t("remote.offHint")}</span>}
            </span>
          }
          checked={enabled}
          disabled={!pairing || busy}
          onChange={(v) => {
            if (!v) setTarget(null);
            void guard(() => host.setRemoteEnabled(v));
          }}
        />
      </section>

      {pairing && enabled && (
        <section className="remote-card" aria-labelledby="pair-h">
          <h2 id="pair-h" className="card__title">
            {t("remote.connect")}
          </h2>
          <Connect targets={TARGETS} target={target} onTarget={setTarget} />
          <p className="muted small">
            {t(pairing.https ? "settings.remote.httpsOn" : "settings.remote.cleartext")}
          </p>
        </section>
      )}

      <section className="stack" aria-labelledby="dev-h">
        <h2 id="dev-h" className="subhead">
          {t("settings.remote.devices")}
        </h2>
        {sorted.length === 0 ? (
          <div className="remote-device">
            <span className="remote-tile" aria-hidden="true">
              <IconPhone size={18} />
            </span>
            <span className="muted">{t("settings.remote.noDevices")}</span>
          </div>
        ) : (
          <ul className="remote-devices">
            {sorted.map((d) => (
              <DeviceRow
                key={d.id}
                device={d}
                detail={`${t(`settings.remote.roles.${d.role}`)} · ${
                  d.connected ? t("settings.remote.connected") : ago(now - d.lastSeenMs, t)
                }`}
                onKick={() =>
                  void guard(async () => {
                    await host.kickDevice(d.id);
                    toasts.push(t("settings.remote.kicked", { name: d.name }), "info");
                  })
                }
              />
            ))}
          </ul>
        )}
      </section>

      {pairing && enabled && (
        <details className="remote-card remote-advanced">
          <summary>
            <span className="stack gap-4">
              <strong>{t("settings.remote.advanced")}</strong>
              <span className="muted small">{t("settings.remote.advancedHint")}</span>
            </span>
            <IconDown size={18} />
          </summary>
          <div className="stack gap-16">
            <div className="stack gap-4">
              <SwitchRow
                label={t("settings.remote.httpsEnabled")}
                checked={pairing.https ?? false}
                disabled={busy}
                onChange={(v) => void guard(() => host.setRemoteHttps(v))}
              />
              <p className="muted small">{t("settings.remote.httpsHint")}</p>
            </div>
            {pairing.https && pairing.fingerprint && <Fingerprint value={pairing.fingerprint} />}
            <Field label={t("settings.remote.ttl")} hint={t("settings.remote.ttlHint")}>
              {(id) => (
                <Select
                  id={id}
                  value={String(pairing.ttlMin ?? 2)}
                  disabled={busy}
                  onChange={(e) => void guard(() => host.setPairingTtl(Number(e.target.value)))}
                >
                  {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {t("settings.remote.ttlOption", { n })}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="stack gap-4">
              <span className="muted small">{t("settings.remote.url")}</span>
              {addresses.map((url) => (
                <span key={url} className="num strong">
                  {url}
                </span>
              ))}
            </div>
          </div>
        </details>
      )}
    </div>
  );
}
