import { Button, Modal } from "@hollyshow/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useApi, useHost } from "../api/context";
import type { PairingInfo } from "../api/host";
import { QrCode } from "./settings/qr";

const POLL_MS = 1000;

/** "Connect Holly Tracks": the code its remote panel scans, without going through settings. */
export function ConnectTracks() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t("connectTracks.title")}</Button>
      {open && <Dialog onClose={() => setOpen(false)} />}
    </>
  );
}

function Dialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const api = useApi();
  const host = useHost();
  const [pairing, setPairing] = useState<PairingInfo | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    const refresh = async () => {
      try {
        const [next, follow] = await Promise.all([
          host.getTracksPairing(),
          api.query({ kind: "getFollow", songId: null }),
        ]);
        setPairing(next);
        setConnected(follow.status.connected);
        setError(false);
      } catch {
        setError(true);
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [api, host]);

  const body = () => {
    if (connected) return <p role="status">{t("connectTracks.connected")}</p>;
    if (!pairing) return null;
    if (!pairing.enabled) {
      return (
        <>
          <p>{t("connectTracks.off")}</p>
          <Button
            variant="primary"
            onClick={() => void host.setRemoteEnabled(true).catch(() => setError(true))}
          >
            {t("connectTracks.turnOn")}
          </Button>
        </>
      );
    }
    if (pairing.https) return <p role="alert">{t("connectTracks.https")}</p>;
    if (pairing.networkAvailable === false || !pairing.qrUrl) {
      return <p role="alert">{t("settings.remote.noNetwork")}</p>;
    }
    return (
      <>
        <p>{t("connectTracks.scan")}</p>
        <QrCode value={pairing.qrUrl} label={t("connectTracks.qrLabel")} />
      </>
    );
  };

  return (
    <Modal
      title={t("connectTracks.title")}
      onClose={onClose}
      closeLabel={t("connectTracks.close")}
      width={420}
      align="center"
    >
      <div className="stack gap-16">
        {body()}
        {error && <p role="alert">{t("connectTracks.error")}</p>}
      </div>
    </Modal>
  );
}
