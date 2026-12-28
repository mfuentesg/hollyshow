import type { Cue } from "@hollyshow/protocol";
import { SlideView } from "@hollyshow/slide-renderer";
import { Button, IconLeft, IconRight, IconSend, Logo, TextInput } from "@hollyshow/ui";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cmd } from "../lib/cmd";
import { TimersPanel } from "./TimersPanel";
import { useOperator } from "./OperatorContext";

function transitionLabel(
  t: ReturnType<typeof useTranslation>["t"],
  kind: string,
  ms: number,
): string {
  const secs = (ms / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 });
  return `${t(`themes.transitions.${kind}`, { defaultValue: kind })} ${secs} s`;
}

/** One screen with its own controls: what they act on is the screen they are attached to. */
function Monitor({
  kind,
  cue,
  children,
}: {
  kind: "live" | "preview";
  cue: Cue | null;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { p, themeFor } = useOperator();
  const { view } = p;
  const theme = themeFor(cue?.slide.themeId ?? view.outputs["main"]?.themeId);
  const live = kind === "live";
  const hide = live && (view.clear || view.blackout);
  const label =
    cue?.slide.label ?? (cue ? "" : t(live ? "operator.empty" : "operator.emptyPreview"));
  const covered = !live
    ? null
    : view.blackout
      ? "blackout"
      : view.logo
        ? "logo"
        : view.clear
          ? "clear"
          : null;
  return (
    <section
      className={`monitor monitor--${kind}${cue ? "" : " is-empty"}`}
      aria-label={live ? t("operator.live") : t("operator.preview")}
    >
      <div className="monitor__head">
        <span className={`hs-badge hs-badge--${kind}`}>
          {live ? `● ${t("operator.live").toUpperCase()}` : t("operator.preview").toUpperCase()}
        </span>
        <span className="monitor__cue">{label}</span>
        {live && cue && (
          <span className="monitor__transition">
            {transitionLabel(t, theme.transition.kind, theme.transition.durationMs)}
          </span>
        )}
      </div>
      <div className="monitor__screen" data-testid={`monitor-${kind}`}>
        <SlideView slide={cue?.slide ?? null} theme={theme} hideText={hide} />
        {live && view.blackout && (
          <div className="monitor__veil" aria-hidden="true">
            {t("operator.blackout").toUpperCase()}
          </div>
        )}
        {live && !view.blackout && view.logo && (
          <div className="monitor__veil monitor__veil--logo" aria-hidden="true">
            <Logo size={64} />
          </div>
        )}
        {live && (
          <p className="monitor__back" role="status">
            {covered && t(`operator.back.${covered}`)}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

/** Right column: the live screen and what acts on it, the preview under it, message and timers. */
export function MonitorsColumn() {
  const { t } = useTranslation();
  const { p, send } = useOperator();
  const { view } = p;
  const [msg, setMsg] = useState(view.stageMessage?.text ?? "");
  const remoteMsg = view.stageMessage?.text ?? "";
  useEffect(() => setMsg(remoteMsg), [remoteMsg]);

  return (
    <aside className="panel panel--right monitors" aria-label={t("operator.monitors")}>
      <Monitor kind="live" cue={view.live}>
        <div className="panic" role="group" aria-label={t("operator.panic")}>
          <Button
            panic
            className="hs-btn--black"
            aria-pressed={view.blackout}
            onClick={() => void send(cmd.blackout(!view.blackout))}
            title={`${t("operator.blackout")} (B)`}
          >
            {t("operator.blackout")}
          </Button>
          <Button
            panic
            aria-pressed={view.clear}
            onClick={() => void send(cmd.clear(!view.clear))}
            title={`${t("operator.clear")} (X)`}
          >
            {t("operator.clear")}
          </Button>
          <Button
            panic
            aria-pressed={view.logo}
            onClick={() => void send(cmd.logo(!view.logo))}
            title={`${t("operator.logo")} (L)`}
          >
            {t("operator.logo")}
          </Button>
        </div>
      </Monitor>

      <div className="transport">
        <Button onClick={() => void send(cmd.prev(view))} title={`${t("operator.prev")} (←)`}>
          <IconLeft size={16} />
          {t("operator.prev")}
        </Button>
        <Button
          variant="primary"
          onClick={() => void send(cmd.next(view))}
          title={`${t("operator.next")} (→ / Space)`}
        >
          {t("operator.next")}
          <IconRight size={16} />
        </Button>
      </div>

      <Monitor kind="preview" cue={view.preview}>
        <Button
          className="monitor__take"
          disabled={!view.preview}
          onClick={() => void send(cmd.takePreview())}
          title={`${t("operator.takePreview")} (Enter)`}
        >
          {t("operator.takePreview")}
        </Button>
      </Monitor>

      <form
        className="side-section"
        onSubmit={(e) => {
          e.preventDefault();
          void send(cmd.stageMessage(msg.trim() ? msg.trim() : null));
        }}
      >
        <div className="side-section__head">
          <label htmlFor="stagemsg" className="section-label">
            {t("operator.stageMessage")}
          </label>
          {view.stageMessage && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setMsg("");
                void send(cmd.stageMessage(null));
              }}
            >
              {t("common.clear")}
            </Button>
          )}
        </div>
        <div className={`stage-msg${view.stageMessage ? " is-on" : ""}`}>
          <TextInput
            id="stagemsg"
            value={msg}
            maxLength={280}
            onChange={(e) => setMsg(e.target.value)}
            placeholder={t("operator.stageMessagePlaceholder")}
          />
          <Button icon={<IconSend />} type="submit">
            {t("operator.send")}
          </Button>
        </div>
      </form>

      {/* TODO(post-v1): «Sugerencia por voz» (AI voice assistant) is out of scope for v1. */}
      <TimersPanel />
    </aside>
  );
}
