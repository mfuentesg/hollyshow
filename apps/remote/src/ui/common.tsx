import type { ConnectionStatus, Cue, Role } from "@hollyshow/protocol";
import { useEffect, useState, type ReactNode, type SVGProps } from "react";
import { useT } from "../lib/i18n";
import { slideText } from "../lib/slideText";
import { toggleTheme, useTheme } from "../lib/theme";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };
const Svg = ({ size = 20, children, ...p }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...p}
  >
    {children}
  </svg>
);
export const IconSlides = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="5" width="18" height="12" rx="2" />
    <path d="M8 21h8" />
  </Svg>
);
export const IconList = (p: IconProps) => (
  <Svg {...p}>
    <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
  </Svg>
);
export const IconBook = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4zM20 4h-5" />
    <path d="M20 4v14h-6" />
  </Svg>
);
export const IconChat = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 5h16v11H8l-4 4z" />
  </Svg>
);
export const IconLeft = (p: IconProps) => (
  <Svg strokeWidth={2.4} {...p}>
    <path d="M15 5l-7 7 7 7" />
  </Svg>
);
export const IconRight = (p: IconProps) => (
  <Svg strokeWidth={2.4} {...p}>
    <path d="M9 5l7 7-7 7" />
  </Svg>
);
export const IconSearch = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-3.5-3.5" />
  </Svg>
);
export const IconMusic = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 18V6l11-2v12" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="17.5" cy="16" r="2.5" />
  </Svg>
);

export const IconSun = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
  </Svg>
);
export const IconMoon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
  </Svg>
);
export const IconCheck = (p: IconProps) => (
  <Svg {...p}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </Svg>
);
export const IconAlert = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7.5v5.5M12 16.2h.01" />
  </Svg>
);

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
