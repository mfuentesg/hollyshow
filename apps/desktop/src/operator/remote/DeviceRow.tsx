import { Button, IconPhone, IconQrCode } from "@hollyshow/ui";
import { useTranslation } from "react-i18next";
import type { RemoteDevice } from "../../api/host";

/** A paired device: who it is, whether the link is alive and the way to remove it. */
export function DeviceRow({
  device,
  detail,
  onKick,
}: {
  device: RemoteDevice;
  detail: string;
  onKick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <li className={`remote-device${device.connected ? " is-connected" : ""}`}>
      <span className="remote-tile" aria-hidden="true">
        {device.role === "source" ? <IconQrCode size={18} /> : <IconPhone size={18} />}
      </span>
      <span className="grow">
        <strong>{device.name}</strong>
        <span className="muted small">{detail}</span>
      </span>
      {/* Holly Tracks' line between two devices: a wave means the link is alive. */}
      {device.connected && (
        <svg className="remote-wave" viewBox="0 0 48 12" aria-hidden="true">
          <path d="M-24 6q6-8 12 0t12 0t12 0t12 0t12 0t12 0t12 0" />
        </svg>
      )}
      <Button
        size="sm"
        variant="ghost"
        aria-label={t("settings.remote.kickLabel", { name: device.name })}
        onClick={onKick}
      >
        {t("settings.remote.kick")}
      </Button>
    </li>
  );
}
