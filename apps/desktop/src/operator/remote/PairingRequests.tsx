import { Button } from "@hollyshow/ui";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useRemote } from "./RemoteContext";

/** Who is asking, the number to compare and the two answers. Nothing here takes the focus. */
export function PairingRequestCard({ floating }: { floating?: boolean }) {
  const { t } = useTranslation();
  const { request, answer } = useRemote();
  const titleId = useId();
  if (!request) return null;
  return (
    <div
      className={`pairing-request${floating ? " pairing-request--floating" : ""}`}
      role={floating ? "dialog" : "group"}
      aria-labelledby={titleId}
    >
      <strong id={titleId}>{t("pairingRequest.title")}</strong>
      <p>{t(`pairingRequest.${request.role}`, { name: request.deviceName })}</p>
      <p className="muted small">{t("pairingRequest.check")}</p>
      <p className="pin">{request.code}</p>
      <div className="pairing-request__actions">
        <Button onClick={() => answer(false)}>{t("pairingRequest.deny")}</Button>
        <Button variant="primary" onClick={() => answer(true)}>
          {t("pairingRequest.allow")}
        </Button>
      </div>
    </div>
  );
}

/**
 * Asks the operator, on whatever screen they are, about a phone that wants to connect. A card in a
 * corner, not a modal: a stranger on the network must not be able to take the keyboard from a live
 * service, and Space must never land on "Allow". With the remote panel open, the card is there.
 */
export function PairingRequests() {
  const { open } = useRemote();
  return open ? null : (
    <div aria-live="polite">
      <PairingRequestCard floating />
    </div>
  );
}
