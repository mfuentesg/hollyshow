import { Button, Field, IconPhone, IconQrCode, IconSync, Notice, Select } from "@hollyshow/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useApi, useHost } from "../../api/context";
import type { PairingInfo, PairingRole } from "../../api/host";
import { useNow } from "../../hooks/useNow";
import { useToasts } from "../../hooks/useToasts";
import { useOperator } from "../OperatorContext";
import { QrCode } from "../settings/qr";
import type { ConnectTarget } from "./RemoteContext";

const POLL_MS = 1000;
const ROLES: readonly PairingRole[] = ["stage", "musician", "pastor", "operator", "source"];
const LABEL: Record<ConnectTarget, string> = {
  phone: "connectPhone.title",
  tracks: "connectTracks.title",
  pin: "connectPin.title",
};

/** The ways to connect a device. No code is on screen until its button is pressed. */
export function Connect({
  targets,
  target,
  onTarget,
}: {
  targets: readonly ConnectTarget[];
  target: ConnectTarget | null;
  onTarget: (target: ConnectTarget | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <div className="remote-connect">
        {targets.map((id) => (
          <Button
            key={id}
            aria-pressed={target === id}
            onClick={() => onTarget(target === id ? null : id)}
          >
            {id === "tracks" ? <IconQrCode /> : <IconPhone />}
            {t(LABEL[id])}
          </Button>
        ))}
      </div>
      {target === "pin" ? <PinCode /> : target && <Code key={target} target={target} />}
    </>
  );
}

function clock(totalSecs: number): string {
  const s = Math.max(0, totalSecs);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function Fingerprint({ value }: { value: string }) {
  const { t } = useTranslation();
  return (
    <div className="stack gap-4">
      <span className="muted small">{t("settings.remote.fingerprint")}</span>
      <code className="mono small fingerprint" data-testid="fingerprint">
        {value}
      </code>
      <span className="muted small">{t("settings.remote.fingerprintHint")}</span>
    </div>
  );
}

/** Any other role (pastor, musician, stage...), from the browser of the device: QR or PIN. */
function PinCode() {
  const { t } = useTranslation();
  const host = useHost();
  const toasts = useToasts();
  const { pairing, refreshHost } = useOperator();
  const now = useNow(1000);
  const [busy, setBusy] = useState(false);
  const [role, setRole] = useState<PairingRole>("stage");

  useEffect(() => {
    void host
      .getSetting("remote.pairingRole")
      .then((r) => {
        const saved = ROLES.find((x) => x === r);
        if (saved) setRole(saved);
      })
      .catch(() => {});
  }, [host]);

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

  if (!pairing?.enabled) return null;
  const { pin } = pairing;
  return (
    <div className="remote-pin">
      <Field label={t("settings.remote.pairingRole")} hint={t("settings.remote.pairingRoleHint")}>
        {(id) => (
          <Select
            id={id}
            value={role}
            disabled={busy}
            onChange={(e) => {
              const next = e.target.value as PairingRole;
              setRole(next);
              void guard(() => host.setPairingRole(next));
            }}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`settings.remote.roles.${r}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {role === "operator" && (
        <Notice
          tone="warn"
          title={t("settings.remote.operatorWarning", { min: pairing.ttlMin ?? 2 })}
        />
      )}
      <div className="remote-pin__code">
        {pairing.networkAvailable === false ? (
          <Notice tone="warn" title={t("settings.remote.noNetwork")} />
        ) : (
          <QrCode
            value={pairing.qrUrl ?? pairing.url}
            label={t("settings.remote.qrLabel", { url: pairing.url })}
          />
        )}
        <div className="stack gap-8">
          <p>{t("connectPin.scan")}</p>
          <span className="num strong">{pairing.url}</span>
          <span className="pin" aria-label={`PIN ${pin.split("").join(" ")}`}>
            {pin.length === 6 ? `${pin.slice(0, 3)} ${pin.slice(3)}` : pin}
          </span>
          {pairing.pinExpiresMs !== null && (
            <span className="muted small" role="timer" aria-live="off">
              {pairing.pinExpiresMs <= now
                ? t("settings.remote.expired")
                : t("settings.remote.expires", {
                    time: clock(Math.ceil((pairing.pinExpiresMs - now) / 1000)),
                  })}
            </span>
          )}
          <Button
            icon={<IconSync />}
            size="sm"
            disabled={busy}
            onClick={() => void guard(() => host.regeneratePin())}
          >
            {t("settings.remote.regenerate")}
          </Button>
        </div>
      </div>
      {/* What to compare with the warning of the phone's browser: next to the code it belongs to. */}
      {pairing.https && pairing.fingerprint && <Fingerprint value={pairing.fingerprint} />}
    </div>
  );
}

/** One code. Asked for again every second, so a used or expired one is replaced on its own. */
function Code({ target }: { target: "phone" | "tracks" }) {
  const { t } = useTranslation();
  const api = useApi();
  const host = useHost();
  const [pairing, setPairing] = useState<PairingInfo | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(false);
  const ns = target === "phone" ? "connectPhone" : "connectTracks";

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        if (target === "phone") {
          const next = await host.getPhonePairing();
          if (!alive) return;
          setPairing(next);
        } else {
          const [next, follow] = await Promise.all([
            host.getTracksPairing(),
            api.query({ kind: "getFollow", songId: null }),
          ]);
          if (!alive) return;
          setPairing(next);
          setConnected(follow.status.connected);
        }
        setError(false);
      } catch {
        if (alive) setError(true);
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [api, host, target]);

  if (error) return <Notice tone="error" title={t("connectTracks.error")} />;
  if (connected) return <Notice tone="success" title={t("connectTracks.connected")} />;
  if (!pairing?.enabled) return null;
  if (pairing.https) return <Notice tone="warn" title={t(`${ns}.https`)} />;
  if (pairing.networkAvailable === false || !pairing.qrUrl) {
    return <Notice tone="warn" title={t("settings.remote.noNetwork")} />;
  }
  return (
    <div className="remote-code">
      <QrCode value={pairing.qrUrl} label={t(`${ns}.qrLabel`)} size={184} />
      <p className="small">{t(`${ns}.scan`)}</p>
    </div>
  );
}
