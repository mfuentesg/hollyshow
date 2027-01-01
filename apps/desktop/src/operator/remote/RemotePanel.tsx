import {
  Button,
  IconButton,
  IconClose,
  IconQrCode,
  SwitchRow,
  useStrayEscape,
} from "@hollyshow/ui";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useHost } from "../../api/context";
import { useToasts } from "../../hooks/useToasts";
import { useOperator } from "../OperatorContext";
import { Connect } from "./Connect";
import { DeviceRow } from "./DeviceRow";
import { PairingRequestCard } from "./PairingRequests";
import { useRemote } from "./RemoteContext";

const TARGETS = ["phone", "tracks"] as const;

/**
 * Everything about remote control in one place (Holly Tracks' `RemotePopover`): the switch that
 * starts the server, the devices connected, the one waiting for an answer and the two codes.
 */
export function RemotePanel({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const host = useHost();
  const nav = useNavigate();
  const toasts = useToasts();
  const { pairing, devices, refreshHost } = useOperator();
  const { request, target, setTarget, closePanel } = useRemote();
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const enabled = pairing?.enabled ?? false;
  const connected = enabled ? devices.filter((d) => d.connected) : [];
  const waiting = request !== null;

  useEffect(() => panel.current?.focus(), []);
  useStrayEscape(true, onClose);
  // The request takes the place of the buttons and the code. If one of them had the focus, the
  // panel itself keeps it: never the page (Space would move the slide) and never "Allow".
  useEffect(() => {
    if (document.activeElement === document.body) panel.current?.focus();
  }, [waiting, enabled, connected.length]);

  // Pairing is over once a new device is connected: the panel gets out of the way. Only devices
  // that were not paired before count, so one that just reconnects does not close it.
  const pairingNow = target !== null || waiting;
  const pairedBefore = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (pairedBefore.current === null) {
      if (pairingNow) pairedBefore.current = new Set(devices.map((d) => d.id));
      return;
    }
    const fresh = devices.find((d) => d.connected && !pairedBefore.current?.has(d.id));
    if (!fresh) return;
    toasts.push(t("remote.paired", { name: fresh.name }), "success");
    onClose();
  }, [devices, pairingNow, onClose, toasts, t]);
  // The usual refresh is slow; while a device is being paired the answer should be immediate.
  useEffect(() => {
    if (!pairingNow) return;
    const timer = setInterval(() => void refreshHost(), 1000);
    return () => clearInterval(timer);
  }, [pairingNow, refreshHost]);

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

  return (
    <div
      ref={panel}
      className="remote-panel"
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
    >
      <header className="remote-panel__head">
        <span className="remote-tile remote-tile--accent" aria-hidden="true">
          <IconQrCode size={18} />
        </span>
        <div className="grow">
          <h2 id={titleId}>{t("remote.title")}</h2>
          <p className="muted small">{t("remote.subtitle")}</p>
        </div>
        <IconButton aria-label={t("remote.close")} onClick={onClose}>
          <IconClose />
        </IconButton>
      </header>

      <SwitchRow
        label={<strong>{t("remote.allow")}</strong>}
        checked={enabled}
        // Not `busy`: a disabled control would drop the keyboard focus.
        disabled={!pairing}
        onChange={(on) => {
          if (!on) setTarget(null);
          if (!busy) void guard(() => host.setRemoteEnabled(on));
        }}
      />

      {!enabled && <p className="remote-panel__note">{t("remote.offHint")}</p>}

      {connected.length > 0 && (
        <section className="stack gap-8">
          <h3 className="subhead">{t("remote.connected", { count: connected.length })}</h3>
          <ul className="remote-devices">
            {connected.map((d) => (
              <DeviceRow
                key={d.id}
                device={d}
                detail={t(`settings.remote.roles.${d.role}`)}
                onKick={() =>
                  void guard(async () => {
                    await host.kickDevice(d.id);
                    toasts.push(t("settings.remote.kicked", { name: d.name }), "info");
                  })
                }
              />
            ))}
          </ul>
        </section>
      )}

      {request ? (
        <PairingRequestCard />
      ) : (
        enabled && (
          <section className="stack gap-8">
            <h3 className="subhead">{t("remote.connect")}</h3>
            <Connect targets={TARGETS} target={target} onTarget={setTarget} />
            <dl className="remote-address">
              <div>
                <dt>{t("remote.address")}</dt>
                <dd>{pairing!.url.replace(/^https?:\/\//, "")}</dd>
              </div>
              <div>
                <dt>PIN</dt>
                <dd className="num">{pairing!.pin.replace(/^(\d{3})(\d{3})$/, "$1 $2")}</dd>
              </div>
            </dl>
          </section>
        )
      )}

      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          closePanel();
          nav("/operator/settings/remote");
        }}
      >
        {t("remote.more")}
      </Button>
    </div>
  );
}
