import type { Slide } from "@hollyshow/protocol";
import { SlideView } from "@hollyshow/slide-renderer";
import {
  Button,
  EmptyState,
  IconEdit,
  IconList,
  IconPlay,
  IconText,
  Kbd,
  Select,
} from "@hollyshow/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useApi } from "../api/context";
import { cmd } from "../lib/cmd";
import { sectionKey } from "../lib/sections";
import { LiveEditDialog } from "./LiveEditDialog";
import { useOperator } from "./OperatorContext";
import { selectedEntry } from "./selection";
import type { Song } from "@hollyshow/protocol";

/** Slides of the selected service item with live / preview states and section keys. */
export function SlideGrid() {
  const { t } = useTranslation();
  const api = useApi();
  const nav = useNavigate();
  const op = useOperator();
  const { p, playlist, songs, themeFor, editPlaylist, send } = op;
  const { view } = p;
  const [editing, setEditing] = useState(false);
  // Whether the focused tile got the focus from the keyboard; a click leaves it there too.
  const byKeyboard = useRef(false);
  const [focusIdx, setFocusIdx] = useState<number | null>(null);

  const entry = selectedEntry(op);
  const item = playlist?.items.find((i) => i.id === entry?.itemId) ?? null;
  const songId = item?.content.kind === "song" ? item.content.songId : null;
  const summary = songId ? songs.find((s) => s.id === songId) : undefined;
  const [song, setSong] = useState<Song | null>(null);

  useEffect(() => {
    setSong(null);
    if (!songId) return;
    let alive = true;
    void api.query({ kind: "getSong", id: songId }).then((r) => alive && setSong(r.song));
    return () => {
      alive = false;
    };
  }, [api, songId, op.p.view.showRevision]);

  useEffect(() => setFocusIdx(null), [entry?.itemId]);

  if (!entry) {
    return (
      <main className="center" aria-label={t("slides.title")}>
        <EmptyState icon={<IconList size={20} />}>{t("slides.empty")}</EmptyState>
      </main>
    );
  }

  const liveIdx = view.live?.itemId === entry.itemId ? view.live.slideIndex : -1;
  const prevIdx = view.preview?.itemId === entry.itemId ? view.preview.slideIndex : -1;
  const editIdx = focusIdx ?? (liveIdx >= 0 ? liveIdx : prevIdx >= 0 ? prevIdx : 0);
  const editSlide: Slide | undefined = entry.slides[editIdx];
  const content = item?.content;
  const credits = [summary?.author, song?.copyright].filter(Boolean).join(" · ");
  // Next / Enter / arrows act on the live (else preview) cursor, not on the browsed item.
  const actingId = view.live?.itemId ?? view.preview?.itemId ?? null;
  const actingEntry = actingId ? (op.p.show.find((e) => e.itemId === actingId) ?? null) : null;

  return (
    <main className="center" aria-label={t("slides.title")}>
      <header className="item-head">
        <div className="item-head__title">
          <h1>{entry.title}</h1>
          {credits && <p className="muted small">{credits}</p>}
        </div>
        <div className="item-head__actions">
          {songId && (
            <Button size="sm" onClick={() => nav(`/operator/songs/${encodeURIComponent(songId)}`)}>
              <IconEdit size={15} />
              {t("common.edit")}
            </Button>
          )}
          <Button
            icon={<IconText />}
            size="sm"
            disabled={view.serviceMode || !editSlide}
            title={view.serviceMode ? t("alerts.locked.detail") : t("slides.liveEditHint")}
            onClick={() => setEditing(true)}
          >
            {t("slides.liveEdit")}
          </Button>
        </div>
        <div className="item-head__options">
          {content?.kind === "song" && song && (
            <Select
              className="hs-select--sm"
              aria-label={t("service.arrangement")}
              value={content.arrangementId ?? ""}
              onChange={(e) =>
                editPlaylist((pl) => ({
                  ...pl,
                  items: pl.items.map((i) =>
                    i.id === item!.id && i.content.kind === "song"
                      ? { ...i, content: { ...i.content, arrangementId: e.target.value || null } }
                      : i,
                  ),
                }))
              }
            >
              <option value="">
                {t("slides.arrangement", { name: t("service.arrangementDefault") })}
              </option>
              {song.arrangements.map((a) => (
                <option key={a.id} value={a.id}>
                  {t("slides.arrangement", { name: a.name })}
                </option>
              ))}
            </Select>
          )}
          {item && (
            <Select
              className="hs-select--sm"
              aria-label={t("service.theme")}
              value={item.themeId ?? ""}
              onChange={(e) =>
                editPlaylist((pl) => ({
                  ...pl,
                  items: pl.items.map((i) =>
                    i.id === item.id ? { ...i, themeId: e.target.value || null } : i,
                  ),
                }))
              }
            >
              <option value="">{t("slides.theme", { name: t("service.themeDefault") })}</option>
              {op.themes.map((th) => (
                <option key={th.id} value={th.id}>
                  {t("slides.theme", { name: th.name })}
                </option>
              ))}
            </Select>
          )}
        </div>
      </header>

      {actingEntry && actingEntry.itemId !== entry.itemId && (
        <div className="browse-banner" role="status">
          <span>
            {t("slides.browsing", { name: entry.title })} ·{" "}
            <strong>{t("slides.actingOn", { name: actingEntry.title })}</strong>
          </span>
          <Button
            icon={<IconPlay />}
            size="sm"
            onClick={() => void send(cmd.goTo(entry.itemId, 0, "preview"))}
          >
            {t("slides.loadPreview")}
          </Button>
        </div>
      )}

      {entry.slides.length > 0 && <p className="slides-hint">{t("slides.howTo")}</p>}

      {entry.slides.length === 0 ? (
        <EmptyState icon={<IconText size={20} />}>{t("slides.noSlides")}</EmptyState>
      ) : (
        <ul className="grid" aria-label={t("slides.title")}>
          {entry.slides.map((s, i) => {
            const live = i === liveIdx;
            const prev = i === prevIdx;
            const key = sectionKey(s.label);
            const text = s.bible.length
              ? s.bible.map((c) => c.text).join(" / ")
              : s.lines.join(" ");
            return (
              <li key={s.id}>
                <button
                  type="button"
                  data-slide-tile
                  data-section={key?.[0]}
                  className={["tile", live && "is-live", prev && "is-preview"]
                    .filter(Boolean)
                    .join(" ")}
                  aria-label={t("slides.tileLabel", {
                    n: i + 1,
                    section: s.label ?? "",
                    text,
                    state: live ? t("operator.live") : prev ? t("operator.preview") : "",
                  })}
                  aria-current={live ? "true" : undefined}
                  onPointerDown={() => (byKeyboard.current = false)}
                  onKeyUp={(e) => {
                    if (e.key === "Tab") byKeyboard.current = true;
                  }}
                  onKeyDown={(e) => {
                    // Enter shows what is prepared: on a tile reached with Tab, prepare it first.
                    if (e.key !== "Enter" || !byKeyboard.current || prev) return;
                    e.preventDefault();
                    setFocusIdx(i);
                    void send(cmd.goTo(entry.itemId, i, "preview"));
                  }}
                  onClick={() => {
                    setFocusIdx(i);
                    void send(cmd.goTo(entry.itemId, i, "preview"));
                  }}
                  onDoubleClick={() => void send(cmd.goTo(entry.itemId, i, "live"))}
                >
                  <span className="tile__thumb">
                    <SlideView slide={s} theme={themeFor(s.themeId ?? item?.themeId)} />
                  </span>
                  <span className="tile__meta">
                    {key && <span className="sec-code">{key}</span>}
                    <span className="tile__label">
                      {s.label ?? t("slides.slideN", { n: i + 1 })}
                    </span>
                    <span className="tile__state">
                      {live
                        ? t("slides.stateLive")
                        : prev
                          ? t("operator.preview").toUpperCase()
                          : i + 1}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="hints" role="group" aria-label={t("shortcuts.title")}>
        <span>
          <Kbd>←</Kbd> <Kbd>→</Kbd> {t("shortcuts.slide")}
        </span>
        <span>
          <Kbd>V1</Kbd> <Kbd>C</Kbd> <Kbd>P</Kbd> {t("shortcuts.jump")}
        </span>
        <span>
          <Kbd>Enter</Kbd> {t("shortcuts.previewToLive")}
        </span>
        <span>
          <Kbd>B</Kbd> {t("shortcuts.black")}
        </span>
        <span>
          <Kbd>?</Kbd> {t("shortcuts.title")}
        </span>
      </div>

      {editing && editSlide && (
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
