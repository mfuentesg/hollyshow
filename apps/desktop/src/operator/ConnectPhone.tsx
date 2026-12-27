import { Button, Modal } from "@hollyshow/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHost } from "../api/context";
import type { PairingInfo } from "../api/host";
import { QrCode } from "./settings/qr";

const POLL_MS = 1000;

/** "Connect phone": the code the Show tab of the Holly Tracks remote scans. */
export function ConnectPhone() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t("connectPhone.title")}</Button>
      {open && <Dialog onClose={() => setOpen(false)} />}
    </>
  );
}

function Dialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const host = useHost();
  const [pairing, setPairing] = useState<PairingInfo | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    // Polled so a used or expired code is replaced while the dialog is open.
    const refresh = async () => {
      try {
        setPairing(await host.getPhonePairing());
        setError(false);
      } catch {
        setError(true);
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [host]);

  const body = () => {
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
    if (pairing.https) return <p role="alert">{t("connectPhone.https")}</p>;
    if (pairing.networkAvailable === false || !pairing.qrUrl) {
      return <p role="alert">{t("settings.remote.noNetwork")}</p>;
    }
    return (
      <>
        <p>{t("connectPhone.scan")}</p>
        <QrCode value={pairing.qrUrl} label={t("connectPhone.qrLabel")} />
      </>
    );
  };

  return (
    <Modal
      title={t("connectPhone.title")}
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
