import { isBlack, type Cue } from "@hollyshow/protocol";
import { SlideView } from "@hollyshow/slide-renderer";
import {
  Button,
  ButtonGroup,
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
import { canMove, suggestNext, takeOffered } from "../lib/ribbon";
import { LiveEditDialog } from "./LiveEditDialog";
import { useOperator } from "./OperatorContext";
import { goNext } from "./selection";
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
export function Monitor({
  kind,
  cue,
  shown,
  aside,
  empty,
  children,
}: {
  kind: "live" | "preview";
  cue: Cue | null;
  /** Item named by the title of the stage: any other has to be named here. */
  shown: string | null;
  aside?: ReactNode;
  /** What to do when it shows nothing. */
  empty: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { p, themeFor } = useOperator();
  const { view } = p;
  const theme = themeFor(cue?.slide.themeId ?? view.outputs["main"]?.themeId);
  const live = kind === "live";
  const hide = live && (view.clear || isBlack(view));
  const other = cue?.itemId && cue.itemId !== shown;
  const label = cue
    ? [other && p.show.find((e) => e.itemId === cue.itemId)?.title, cue.slide.label]
        .filter(Boolean)
        .join(" · ")
    : t(live ? "operator.empty" : "operator.emptyPreview");
  const covered = !live
    ? null
    : isBlack(view)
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
        {!cue && !covered && <div className="monitor__empty">{empty}</div>}
        {live && isBlack(view) && (
          <div className="monitor__veil" aria-hidden="true">
            {t("operator.blackout").toUpperCase()}
          </div>
        )}
        {live && !isBlack(view) && view.logo && (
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

/** What blacks, clears or covers the live screen. */
export function PanicKeys() {
  const { t } = useTranslation();
  const { p, send } = useOperator();
  const { view } = p;
  return (
    <ButtonGroup label={t("operator.panic")}>
      <Button
        live
        icon={<IconBlack />}
        aria-pressed={isBlack(view)}
        onClick={() => void send(cmd.blackout(!isBlack(view)))}
        title={`${t("operator.blackout")} (B)`}
      >
        {t("operator.blackout")}
      </Button>
      <Button
        live
        icon={<IconNoText />}
        aria-pressed={view.clear}
        onClick={() => void send(cmd.clear(!view.clear))}
        title={`${t("operator.clear")} (X)`}
      >
        {t("operator.clear")}
      </Button>
      <Button
        live
        icon={<IconImage />}
        aria-pressed={view.logo}
        onClick={() => void send(cmd.logo(!view.logo))}
        title={`${t("operator.logo")} (L)`}
      >
        {t("operator.logo")}
      </Button>
    </ButtonGroup>
  );
}

/** Nothing is prepared: the slide that would come, one click away. The frame keeps its size, so the
    keys under it never move. */
function NextUp({ looking }: { looking: string | null }) {
  const { t } = useTranslation();
  const { p, send, themeFor } = useOperator();
  const next = suggestNext(p.show, p.view.live, looking, p.view.resume);
  if (next.kind !== "slide")
    return <p>{t(next.kind === "end" ? "operator.lastOne" : "operator.nothingYet")}</p>;
  const entry = p.show.find((e) => e.itemId === next.itemId)!;
  const slide = entry.slides[next.slideIndex]!;
  const theme = themeFor(slide.themeId ?? p.view.outputs["main"]?.themeId);
  return (
    <>
      <div className="next-up__slide" aria-hidden="true">
        <SlideView slide={slide} theme={theme} />
      </div>
      <div className="next-up__bar">
        <p className="next-up__name">
          <span>{t("operator.upNext")}</span>
          <strong>{[entry.title, slide.label].filter(Boolean).join(" · ")}</strong>
        </p>
        <Button
          size="sm"
          icon={<IconEye />}
          onClick={() => void send(cmd.goTo(next.itemId, next.slideIndex, "preview"))}
        >
          {t("operator.prepare")}
        </Button>
      </div>
    </>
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
      className={`stage-msg hs-combo${view.stageMessage ? " is-on" : ""}`}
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
          variant="ghost"
          size="sm"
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
      <Button
        type="submit"
        size="sm"
        icon={<IconSend />}
        aria-label={t("operator.sendMessage")}
        title={t("operator.sendMessage")}
        disabled={msg.trim() === remoteMsg}
      >
        {t("operator.send")}
      </Button>
    </form>
  );
}

/** The centre of the service: what people see now, large, and what comes next, with the keys that
    act on each. */
export function Stage({ sel }: { sel: SelectedItem }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const op = useOperator();
  const { p, send, themeFor } = op;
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
  const move = canMove(show, view);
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
              icon={<IconEdit />}
              onClick={() => nav(`/operator/songs/${encodeURIComponent(songId)}`)}
            >
              {t("common.edit")}
            </Button>
          )}
          {entry && (
            <Button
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
          empty={move.next && <p>{t("operator.emptyHint")}</p>}
          aside={
            view.live?.itemId &&
            liveCount > 1 && (
              <span className="monitor__count num">
                {t("slides.position", { n: view.live.slideIndex + 1, total: liveCount })}
              </span>
            )
          }
        >
          <div className="panic">
            <PanicKeys />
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
            empty={<NextUp looking={shown} />}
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
            <div className="transport" role="group" aria-label={t("operator.move")}>
              <Button
                live
                icon={<IconLeft size={18} />}
                disabled={!move.prev}
                onClick={() => void send(cmd.prev(view))}
                title={`${t("operator.prev")} (←)`}
              >
                {t("operator.prev")}
              </Button>
              <Button
                live
                variant="primary"
                disabled={!move.next}
                onClick={() => goNext(op)}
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
