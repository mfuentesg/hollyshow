import {
  forwardRef,
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { IconCheck, IconError, IconInfo, IconWarning } from "./icons";

export type ButtonVariant = "primary" | "secondary" | "soft" | "ghost" | "danger";

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "md" | "sm";
  /** Work in progress: a spinner takes the place of the icon and the button waits. */
  busy?: boolean;
  /** Drawn before the label. */
  icon?: ReactNode;
  /** Acts on the projector: it answers in the same frame, without a transition. */
  live?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "secondary",
    size = "md",
    live,
    busy,
    icon,
    className,
    type = "button",
    disabled,
    children,
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        "hs-btn",
        variant !== "secondary" && `hs-btn--${variant}`,
        size === "sm" && "hs-btn--sm",
        live && "hs-btn--live",
        className,
      )}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      {...rest}
    >
      {busy ? <span className="hs-spinner" aria-hidden="true" /> : icon}
      {children}
    </button>
  );
});

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: icon-only controls need an accessible name. */
  "aria-label": string;
  variant?: ButtonVariant;
  size?: "md" | "sm";
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { variant = "secondary", size = "md", className, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx(
        "hs-iconbtn",
        variant !== "secondary" && `hs-btn--${variant}`,
        size === "sm" && "hs-iconbtn--sm",
        className,
      )}
      {...rest}
    />
  );
});

/** Keys that belong together, drawn as one. */
export function ButtonGroup({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="group" aria-label={label} className={cx("hs-group", className)}>
      {children}
    </div>
  );
}

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  pressed?: boolean;
  tone?: "default" | "blue";
}

/** Toggle pill (Bible version chips, arrangement chips). */
export const Chip = forwardRef<HTMLButtonElement, ChipProps>(function Chip(
  { pressed, tone = "default", className, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-pressed={pressed}
      className={cx("hs-chip", tone !== "default" && `hs-chip--${tone}`, className)}
      {...rest}
    />
  );
});

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  className?: string;
  style?: React.CSSProperties;
  children: (id: string, describedBy: string | undefined) => ReactNode;
}

/** Label + control with matching ids; the control comes from the render prop. */
export function Field({ label, hint, className, style, children }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  return (
    <div className={cx("hs-field", className)} style={style}>
      <label className="hs-label" htmlFor={id}>
        {label}
      </label>
      {children(id, hintId)}
      {hint && (
        <span id={hintId} className="hs-label">
          {hint}
        </span>
      )}
    </div>
  );
}

export const TextInput = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { mono?: boolean }
>(function TextInput({ className, mono, ...rest }, ref) {
  return (
    <input ref={ref} className={cx("hs-input", mono && "hs-input--mono", className)} {...rest} />
  );
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(
  function Select({ className, ...rest }, ref) {
    return <select ref={ref} className={cx("hs-select", className)} {...rest} />;
  },
);

export const TextArea = forwardRef<
  HTMLTextAreaElement,
  TextareaHTMLAttributes<HTMLTextAreaElement>
>(function TextArea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx("hs-textarea", className)} {...rest} />;
});

export interface SwitchRowProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "onChange"
> {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/** Row with a 20 px native checkbox (keyboard and screen reader friendly), as in the mockups. */
export function SwitchRow({ label, checked, onChange, ...rest }: SwitchRowProps) {
  return (
    <label className="hs-switch">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        {...rest}
      />
    </label>
  );
}

/** Nothing here yet: what goes in this place and, when there is one, the way to get it. */
export function EmptyState({
  icon,
  children,
  action,
  row,
}: {
  icon: ReactNode;
  /** One line, for a list or a card. */
  row?: boolean;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className={cx("hs-empty", row && "hs-empty--row")}>
      <span className="hs-empty__icon" aria-hidden="true">
        {icon}
      </span>
      <p>{children}</p>
      {action}
    </div>
  );
}

export type NoticeTone = "info" | "success" | "warn" | "error";

const NOTICE_ICON = {
  info: IconInfo,
  success: IconCheck,
  warn: IconWarning,
  error: IconError,
} as const;

/** A message where it happened: icon, what it is, and below what to do about it. */
export function Notice({
  tone = "info",
  title,
  children,
}: {
  tone?: NoticeTone;
  title: ReactNode;
  children?: ReactNode;
}) {
  const Icon = NOTICE_ICON[tone];
  const urgent = tone === "error" || tone === "warn";
  return (
    <div className={`hs-notice hs-notice--${tone}`} role={urgent ? "alert" : "status"}>
      <Icon />
      <div className="hs-notice__title">{title}</div>
      {children && <div className="hs-notice__body">{children}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="hs-kbd">{children}</kbd>;
}

export function StatusDot({ state = "ok" }: { state?: "ok" | "off" | "warn" }) {
  return (
    <span
      className={cx("hs-dot", state === "off" && "hs-dot--off", state === "warn" && "hs-dot--warn")}
      aria-hidden="true"
    />
  );
}

export function Pill({
  children,
  tone,
  ...rest
}: { children: ReactNode; tone?: "amber" } & React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span className={cx("hs-pill", tone === "amber" && "hs-pill--amber")} {...rest}>
      {children}
    </span>
  );
}

export function LiveBadge({ children = "EN VIVO" }: { children?: ReactNode }) {
  return <span className="hs-badge hs-badge--live">● {children}</span>;
}

export function PreviewBadge({ children = "PREVIEW" }: { children?: ReactNode }) {
  return <span className="hs-badge hs-badge--preview">{children}</span>;
}

/** Brand mark: a screen with lyric lines. Source: design/logo/hollyshow-1-screen.svg. */
export function Logo({ size = 32 }: { size?: number | string }) {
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
