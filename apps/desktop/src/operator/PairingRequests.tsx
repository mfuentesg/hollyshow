import { Button } from "@hollyshow/ui";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHost } from "../api/context";
import type { PairingRequest } from "../api/host";

const POLL_MS = 1000;

/** Asks the operator, on whatever screen they are, about a phone that wants to connect. */
export function PairingRequests() {
  const { t } = useTranslation();
  const host = useHost();
  const [request, setRequest] = useState<PairingRequest | null>(null);

  const refresh = useCallback(async () => {
    // With the remote off or the shell busy there is simply nothing to ask.
    const waiting = await host.listPairingRequests().catch(() => []);
    setRequest(waiting[0] ?? null);
  }, [host]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  if (!request) return null;

  const answer = (allow: boolean) =>
    void host.answerPairingRequest(request.id, allow).finally(refresh);

  // A card in a corner, not a modal: a stranger on the network must not be able to take the
  // keyboard from a live service, and Space must never land on "Allow".
  return (
    <div className="pairing-request stack gap-16" role="dialog" aria-labelledby="pairing-request">
      <strong id="pairing-request">{t("pairingRequest.title")}</strong>
      <p>{t(`pairingRequest.${request.role}`, { name: request.deviceName })}</p>
      <p>{t("pairingRequest.check")}</p>
      <p className="pin mono">{request.code}</p>
      <Button variant="primary" onClick={() => answer(true)}>
        {t("pairingRequest.allow")}
      </Button>
      <Button onClick={() => answer(false)}>{t("pairingRequest.deny")}</Button>
    </div>
  );
}
