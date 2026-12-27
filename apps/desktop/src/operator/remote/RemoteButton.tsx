import { IconQrCode, StatusDot } from "@hollyshow/ui";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useOperator } from "../OperatorContext";
import { useRemote } from "./RemoteContext";
import { RemotePanel } from "./RemotePanel";

/**
 * The way into remote control, always in the top bar (as in Holly Tracks): plain while it is off,
 * tinted with the number of devices connected, solid amber while one waits for an answer.
 */
export function RemoteButton() {
  const { t } = useTranslation();
  const { pairing, devices } = useOperator();
  const { request, open, openPanel, closePanel } = useRemote();
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  const enabled = pairing?.enabled ?? false;
  const connected = enabled ? devices.filter((d) => d.connected).length : 0;
  const status = request
    ? t("remote.waiting")
    : !enabled
      ? t("remote.off")
      : connected > 0
        ? t("remote.connected", { count: connected })
        : t("remote.on");
  const look = request ? " is-waiting" : connected > 0 ? " is-connected" : "";

  // A click anywhere else closes it, like any popover.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) closePanel();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, closePanel]);

  return (
    <div className="remote" ref={root}>
      <button
        ref={button}
        type="button"
        className={`hs-pill hs-pill--button remote__button${look}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${t("remote.title")}: ${status}`}
        title={`${t("remote.title")}: ${status}`}
        onClick={() => (open ? closePanel() : openPanel())}
      >
        <IconQrCode size={16} />
        <span>{t("remote.short")}</span>
        {request ? (
          <span className="remote__count">1</span>
        ) : connected > 0 ? (
          <span className="remote__count">{connected}</span>
        ) : (
          <StatusDot state={enabled ? "ok" : "off"} />
        )}
      </button>
      {open && (
        <RemotePanel
          onClose={() => {
            closePanel();
            button.current?.focus();
          }}
        />
      )}
    </div>
  );
}
