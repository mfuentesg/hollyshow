import type { Cue } from "@hollyshow/protocol";
import { SlideView } from "@hollyshow/slide-renderer";
import {
  Button,
  IconBlack,
  IconButton,
  IconChat,
  IconClose,
  IconEdit,
  IconEye,
  IconFixText,
  IconImage,
  IconLeft,
  IconLive,
  IconNoText,
  IconPlay,
  IconRight,
  IconSend,
  Logo,
  TextInput,
} from "@hollyshow/ui";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { transposeKey } from "../lib/chords";
import { cmd } from "../lib/cmd";
import { takeOffered } from "../lib/ribbon";
import { LiveEditDialog } from "./LiveEditDialog";
import { useOperator } from "./OperatorContext";
import { TimersPanel } from "./TimersPanel";
import type { SelectedItem } from "./useSelectedItem";

function transitionLabel(
  t: ReturnType<typeof useTranslation>["t"],
  kind: string,
  ms: number,
): string {
  const secs = (ms / 1000).toLocaleString(undefined, { maximumFractionDigits: 1 });
  return `${t(`themes.transitions.${kind}`, { defaultValue: kind })} ${secs} s`;
}

/** One screen and what it shows. */
function Monitor({
  kind,
  cue,
  shown,
  aside,
  children,
}: {
  kind: "live" | "preview";
  cue: Cue | null;
  /** Item named by the title of the stage: any other has to be named here. */
  shown: string | null;
  aside?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { p, themeFor } = useOperator();
  const { view } = p;
  const theme = themeFor(cue?.slide.themeId ?? view.outputs["main"]?.themeId);
  const live = kind === "live";
  const hide = live && (view.clear || view.blackout);
  const other = cue?.itemId && cue.itemId !== shown;
  const label = cue
    ? [other && p.show.find((e) => e.itemId === cue.itemId)?.title, cue.slide.label]
        .filter(Boolean)
        .join(" · ")
    : t(live ? "operator.empty" : "operator.emptyPreview");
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
        <span className="monitor__state">
          {live ? <IconLive size={18} /> : <IconEye size={18} />}
          <span>{live ? t("operator.live") : t("operator.preview")}</span>
        </span>
        <span className="monitor__cue" title={label}>
          {label}
        </span>
        {aside}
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
            <Logo size={96} />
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

/** A line for whoever is on the platform. */
function StageMessage() {
  const { t } = useTranslation();
  const { p, send } = useOperator();
  const { view } = p;
  const [msg, setMsg] = useState(view.stageMessage?.text ?? "");
  const remoteMsg = view.stageMessage?.text ?? "";
  useEffect(() => setMsg(remoteMsg), [remoteMsg]);
  return (
    <form
      className={`stage-msg${view.stageMessage ? " is-on" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        void send(cmd.stageMessage(msg.trim() ? msg.trim() : null));
      }}
    >
      <label htmlFor="stagemsg" className="stage-msg__label">
        <IconChat />
        <span className="hs-sr-only">{t("operator.stageMessage")}</span>
      </label>
      <TextInput
        id="stagemsg"
        value={msg}
        maxLength={280}
        onChange={(e) => setMsg(e.target.value)}
        placeholder={t("operator.stageMessage")}
      />
      {view.stageMessage && (
        <IconButton
          className="is-quiet"
          aria-label={t("operator.clearMessage")}
          title={t("operator.clearMessage")}
          onClick={() => {
            setMsg("");
            void send(cmd.stageMessage(null));
          }}
        >
          <IconClose />
        </IconButton>
      )}
      <IconButton
        type="submit"
        className="is-quiet"
        aria-label={t("operator.sendMessage")}
        title={t("operator.sendMessage")}
      >
        <IconSend />
      </IconButton>
    </form>
  );
}

/** The centre of the service: what people see now, large, and what comes next, with the keys that
    act on each. */
export function Stage({ sel }: { sel: SelectedItem }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { p, send, themeFor } = useOperator();
  const { view, show } = p;
  const [editing, setEditing] = useState(false);
  const { entry, item, songId, song, summary, editIdx, editSlide } = sel;
  const shown = entry?.itemId ?? null;

  const songKey =
    item?.content.kind === "song"
      ? transposeKey(summary?.key ?? null, item.content.transpose)
      : null;
  const credits = [summary?.author, song?.copyright].filter(Boolean).join(" · ");
  // Next / Enter / arrows act on the live (else preview) cursor, not on the browsed item.
  const actingId = view.live?.itemId ?? view.preview?.itemId ?? null;
  const acting = actingId ? (show.find((e) => e.itemId === actingId) ?? null) : null;
  const liveCount = show.find((e) => e.itemId === view.live?.itemId)?.slides.length ?? 0;
  const { transition } = themeFor(view.live?.slide.themeId ?? view.outputs["main"]?.themeId);

  return (
    <main className="stage" aria-label={t("operator.stage")}>
      <header className="stage__head">
        <div className="stage__title">
          <h1>{entry?.title ?? t("operator.empty")}</h1>
          {songKey && <span className="stage__key num">{songKey}</span>}
          {credits && <span className="stage__credits">{credits}</span>}
        </div>
        {entry && acting && acting.itemId !== entry.itemId && (
          <div className="browse-banner" role="status">
            <span>{t("slides.actingOn", { name: acting.title })}</span>
            <Button
              icon={<IconPlay />}
              variant="ghost"
              size="sm"
              onClick={() => void send(cmd.goTo(entry.itemId, 0, "preview"))}
            >
              {t("slides.loadPreview")}
            </Button>
          </div>
        )}
        <div className="stage__actions">
          {songId && (
            <Button
              variant="ghost"
              icon={<IconEdit />}
              onClick={() => nav(`/operator/songs/${encodeURIComponent(songId)}`)}
            >
              {t("common.edit")}
            </Button>
          )}
          {entry && (
            <Button
              variant="ghost"
              icon={<IconFixText />}
              disabled={view.serviceMode || !editSlide}
              title={view.serviceMode ? t("alerts.locked.detail") : t("slides.liveEditHint")}
              onClick={() => setEditing(true)}
            >
              {t("slides.liveEdit")}
            </Button>
          )}
        </div>
      </header>

      <div className="duo">
        <Monitor
          kind="live"
          cue={view.live}
          shown={shown}
          aside={
            view.live?.itemId &&
            liveCount > 1 && (
              <span className="monitor__count num">
                {t("slides.position", { n: view.live.slideIndex + 1, total: liveCount })}
              </span>
            )
          }
        >
          <div className="panic" role="group" aria-label={t("operator.panic")}>
            <Button
              variant="ghost"
              icon={<IconBlack />}
              aria-pressed={view.blackout}
              onClick={() => void send(cmd.blackout(!view.blackout))}
              title={`${t("operator.blackout")} (B)`}
            >
              {t("operator.blackout")}
            </Button>
            <Button
              variant="ghost"
              icon={<IconNoText />}
              aria-pressed={view.clear}
              onClick={() => void send(cmd.clear(!view.clear))}
              title={`${t("operator.clear")} (X)`}
            >
              {t("operator.clear")}
            </Button>
            <Button
              variant="ghost"
              icon={<IconImage />}
              aria-pressed={view.logo}
              onClick={() => void send(cmd.logo(!view.logo))}
              title={`${t("operator.logo")} (L)`}
            >
              {t("operator.logo")}
            </Button>
            {view.live && (
              <span className="monitor__transition">
                {transitionLabel(t, transition.kind, transition.durationMs)}
              </span>
            )}
          </div>
        </Monitor>

        <div className="duo__next">
          <Monitor
            kind="preview"
            cue={view.preview}
            shown={shown}
            aside={
              takeOffered(show, view) && (
                <Button
                  size="sm"
                  className="monitor__take"
                  onClick={() => void send(cmd.takePreview())}
                  title={`${t("operator.takePreview")} (Enter)`}
                >
                  {t("operator.takePreview")}
                </Button>
              )
            }
          >
            <div className="transport">
              <Button
                variant="outline"
                icon={<IconLeft />}
                onClick={() => void send(cmd.prev(view))}
                title={`${t("operator.prev")} (←)`}
              >
                {t("operator.prev")}
              </Button>
              <Button
                variant="primary"
                onClick={() => void send(cmd.next(view))}
                title={`${t("operator.next")} (→ / Space)`}
              >
                {t("operator.next")}
                <IconRight size={18} />
              </Button>
            </div>
          </Monitor>
          <StageMessage />
          {/* TODO(post-v1): «Sugerencia por voz» (AI voice assistant) is out of scope for v1. */}
          <TimersPanel />
        </div>
      </div>

      {editing && entry && editSlide && (
        <LiveEditDialog
          itemId={entry.itemId}
          slideIndex={editIdx}
          slide={editSlide}
          onClose={() => setEditing(false)}
        />
      )}
    </main>
  );
}
