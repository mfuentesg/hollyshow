import {
  IconSlides as SharedIconSlides,
  IconList as SharedIconList,
  IconBook as SharedIconBook,
  IconChat as SharedIconChat,
  IconLeft as SharedIconLeft,
  IconRight as SharedIconRight,
  IconSearch as SharedIconSearch,
  IconMusic as SharedIconMusic,
  IconSun as SharedIconSun,
  IconMoon as SharedIconMoon,
  IconCheck as SharedIconCheck,
  IconAlert as SharedIconAlert,
  type IconProps,
} from "@hollyshow/ui";
import type { ConnectionStatus, Cue, Role } from "@hollyshow/protocol";
import { useEffect, useState, type ReactNode } from "react";
import { useT } from "../lib/i18n";
import { slideText } from "../lib/slideText";
import { toggleTheme, useTheme } from "../lib/theme";

/** The phone draws the shared icons larger than the desktop does. */
const phone = (Glyph: (props: IconProps) => ReactNode) =>
  function PhoneIcon(props: IconProps) {
    return <Glyph size={20} {...props} />;
  };
export const IconSlides = phone(SharedIconSlides);
export const IconList = phone(SharedIconList);
export const IconBook = phone(SharedIconBook);
export const IconChat = phone(SharedIconChat);
export const IconLeft = phone(SharedIconLeft);
export const IconRight = phone(SharedIconRight);
export const IconSearch = phone(SharedIconSearch);
export const IconMusic = phone(SharedIconMusic);
export const IconSun = phone(SharedIconSun);
export const IconMoon = phone(SharedIconMoon);
export const IconCheck = phone(SharedIconCheck);
export const IconAlert = phone(SharedIconAlert);

/** Shows what a tap gives: a sun in the dark, a moon in the light (as in Holly Tracks). */
export function ThemeButton() {
  const t = useT();
  const theme = useTheme();
  return (
    <button
      type="button"
      className="icon-btn quiet"
      aria-label={t(theme === "dark" ? "theme.toLight" : "theme.toDark")}
      onClick={toggleTheme}
    >
      {theme === "dark" ? <IconSun /> : <IconMoon />}
    </button>
  );
}

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 824 824" aria-hidden="true">
      <rect width="824" height="824" rx="185" fill="#1C1E24" />
      <g transform="scale(0.8046875)">
        <rect
          x="178"
          y="236"
          width="668"
          height="456"
          rx="84"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="40"
        />
        <rect x="362" y="330" width="300" height="56" rx="28" fill="#8C7BFF" />
        <rect x="282" y="436" width="460" height="56" rx="28" fill="#F5B544" />
        <rect x="332" y="542" width="360" height="56" rx="28" fill="#FF7EB6" fillOpacity="0.5" />
        <rect x="362" y="772" width="300" height="40" rx="20" fill="#FFFFFF" />
      </g>
    </svg>
  );
}

const DOT: Record<ConnectionStatus, string> = {
  open: "dot ok",
  connecting: "dot warn",
  reconnecting: "dot warn pulse",
  closed: "dot bad",
};

export function StatusDot({ status }: { status: ConnectionStatus }) {
  const t = useT();
  return <span className={DOT[status]} role="img" aria-label={t(`conn.${status}`)} />;
}

export function Clock() {
  // Local wall-clock time (the host clock is only needed for timers).
  const [d, setD] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setD(new Date()), 15_000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="mono clock">
      {String(d.getHours()).padStart(2, "0")}:{String(d.getMinutes()).padStart(2, "0")}
    </span>
  );
}

export interface HeaderProps {
  title: string;
  status: ConnectionStatus;
  serverName: string;
  role: Role | null;
  right?: ReactNode;
}

export function Header({ title, status, serverName, role, right }: HeaderProps) {
  const t = useT();
  const parts = [t(`conn.${status}`), serverName, role ? t(`role.${role}`) : ""].filter(Boolean);
  return (
    <header className="head">
      <StatusDot status={status} />
      <div className="head-text">
        <span className="head-title">{title}</span>
        <span className="head-sub">{parts.join(" · ")}</span>
      </div>
      {right ?? <Clock />}
      <ThemeButton />
    </header>
  );
}

export function OfflineBanner({ status }: { status: ConnectionStatus }) {
  const t = useT();
  if (status === "open") return null;
  return (
    <div className="offline" role="alert">
      {t("conn.offlineBanner")}
    </div>
  );
}

/** Small 16:9 view of what is on a cue (text only; the projector renders the real thing). */
export function MiniPreview({
  cue,
  kind,
  blackout,
  clear,
  logo,
}: {
  cue: Cue | null;
  kind: "live" | "preview";
  blackout?: boolean;
  clear?: boolean;
  logo?: boolean;
}) {
  const t = useT();
  const text = blackout || clear || logo ? "" : slideText(cue?.slide);
  const size = text.length > 160 ? 12 : text.length > 50 ? 14 : 18;
  const badge = kind === "live" ? (blackout ? t("op.black") : `● ${t("op.live")}`) : "PREVIEW";
  return (
    <div className={`mini ${kind}${blackout ? " black" : ""}`} aria-label={badge}>
      <div className="mini-head">
        <span className={`badge ${kind}`}>{badge}</span>
        {cue?.slide.label && <span className="mini-label">{cue.slide.label}</span>}
      </div>
      <div className="mini-screen">
        {logo && !blackout ? (
          <Logo size={36} />
        ) : (
          <span className="mini-text" style={{ fontSize: size }}>
            {text || (cue || blackout ? "" : t("op.nothing"))}
          </span>
        )}
      </div>
    </div>
  );
}
