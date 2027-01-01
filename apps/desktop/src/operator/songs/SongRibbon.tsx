import type { Section, Slide, Song, Theme } from "@hollyshow/protocol";
import {
  Button,
  IconButton,
  IconClose,
  IconDown,
  IconGrip,
  IconLeft,
  IconPlus,
  IconRight,
  IconUp,
  useStrayEscape,
} from "@hollyshow/ui";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { moveBlock, moveSection, orderOf, updateArrangement } from "../../lib/songOps";
import { Ribbon, Thumb } from "../ribbon/Ribbon";

/** One block of the ribbon: a section as many times as it is sung. */
export interface RibbonBlock {
  section: Section;
  code: string;
  slides: Slide[];
}

/** Every section of the song, to add it once more or to order the song itself. */
function SectionMenu({
  song,
  codes,
  onAdd,
  onEdit,
  onClose,
}: {
  song: Song;
  codes: Map<string, string>;
  onAdd: ((id: string) => void) | null;
  onEdit: (song: Song) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const title = useId();
  useEffect(() => {
    root.current?.querySelector("button")?.focus();
  }, []);
  return (
    <div
      ref={root}
      className="section-menu"
      role="dialog"
      aria-labelledby={title}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onClose();
      }}
    >
      <h3 id={title} className="subhead">
        {t(onAdd ? "songs.addToArrangement" : "songs.sections")}
      </h3>
      <ul>
        {song.sections.map((s, i) => (
          <li key={s.id} data-section={codes.get(s.id)?.[0]}>
            <button
              type="button"
              className="section-menu__add"
              aria-label={t("songs.chipAdd", { label: s.label })}
              disabled={!onAdd}
              onClick={() => onAdd?.(s.id)}
            >
              <span className="sec-code">{codes.get(s.id)}</span>
              <span className="section-menu__name">{s.label}</span>
              {onAdd && <IconPlus />}
            </button>
            <IconButton
              variant="ghost"
              aria-label={t("songs.sectionUp", { label: s.label })}
              title={t("songs.sectionOrderHint")}
              disabled={i === 0}
              onClick={() => onEdit(moveSection(song, i, i - 1))}
            >
              <IconUp size={14} />
            </IconButton>
            <IconButton
              variant="ghost"
              aria-label={t("songs.sectionDown", { label: s.label })}
              title={t("songs.sectionOrderHint")}
              disabled={i === song.sections.length - 1}
              onClick={() => onEdit(moveSection(song, i, i + 1))}
            >
              <IconDown size={14} />
            </IconButton>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The arrangement as the ribbon people will see on the service screen. Here a click opens a section
    and the blocks change places: dragged, with their arrows, or with Alt + arrow. */
export function SongRibbon({
  song,
  arrangementId,
  blocks,
  codes,
  theme,
  selected,
  onSelect,
  onEdit,
}: {
  song: Song;
  /** None: the song has no arrangements and is sung in its own order. */
  arrangementId: string | null;
  blocks: RibbonBlock[];
  codes: Map<string, string>;
  theme: Theme;
  selected: number;
  onSelect: (index: number) => void;
  onEdit: (song: Song) => void;
}) {
  const { t } = useTranslation();
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);
  const [menu, setMenu] = useState(false);
  const [said, setSaid] = useState("");
  const plus = useRef<HTMLDivElement>(null);
  const plusButton = useRef<HTMLButtonElement>(null);
  const track = useRef<HTMLUListElement>(null);
  // The block that was moved keeps the focus wherever it goes.
  const [focus, setFocus] = useState<number | null>(null);
  useEffect(() => {
    if (focus === null) return;
    const el = track.current?.querySelectorAll<HTMLElement>(".blk__pick")[focus];
    el?.focus();
    el?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    setFocus(null);
  }, [focus]);
  useStrayEscape(menu, () => setMenu(false));
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (!plus.current?.contains(e.target as Node)) setMenu(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [menu]);

  const order = orderOf(song, arrangementId);
  const move = (from: number, to: number, refocus = true) => {
    const next = moveBlock(song, arrangementId, from, to);
    if (next === song) return;
    onEdit(next);
    onSelect(to);
    if (refocus) setFocus(to);
    setSaid(
      t("songs.moved", {
        label: blocks[from]!.section.label,
        n: to + 1,
        total: blocks.length,
      }),
    );
  };
  const drop = (at: number) => {
    if (!arrangementId) return;
    onEdit(updateArrangement(song, arrangementId, { sequence: order.filter((_, i) => i !== at) }));
    const next = Math.min(at, blocks.length - 2);
    onSelect(next);
    if (next >= 0) setFocus(next);
    setSaid(t("songs.dropped", { label: blocks[at]!.section.label }));
  };
  const total = blocks.reduce((n, b) => n + Math.max(1, b.slides.length), 0);

  return (
    <div className="cinta-edit">
      <Ribbon label={t("songs.sequence")} slides={total} blocks={blocks.length} trackRef={track}>
        {blocks.map((b, i) => {
          const { label } = b.section;
          const on = i === selected;
          return (
            <li
              key={`${b.section.id}-${i}`}
              className={[
                "blk",
                on && "is-on",
                drag?.from === i && "is-drag",
                drag?.over === i &&
                  drag.from !== i &&
                  (drag.from < i ? "drop-after" : "drop-before"),
              ]
                .filter(Boolean)
                .join(" ")}
              data-section={b.code[0]}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", String(i));
                setDrag({ from: i, over: null });
              }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                if (drag.over !== i) setDrag({ ...drag, over: i });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) move(drag.from, i, false);
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
            >
              <button
                type="button"
                className="blk__pick"
                aria-pressed={on}
                aria-label={t("songs.block", { label, n: i + 1, total: blocks.length })}
                aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight Delete"
                title={t("songs.blockHint")}
                onClick={() => onSelect(i)}
                onKeyDown={(e) => {
                  if (e.altKey && e.key === "ArrowLeft") move(i, i - 1);
                  else if (e.altKey && e.key === "ArrowRight") move(i, i + 1);
                  else if (e.key === "Delete" || e.key === "Backspace") drop(i);
                  else return;
                  e.preventDefault();
                }}
              >
                <span className="blk__name">
                  <IconGrip size={14} className="blk__grip" />
                  <span>{label}</span>
                </span>
                <span className="blk__slides">
                  {b.slides.map((s) => (
                    <Thumb key={s.id} slide={s} theme={theme} />
                  ))}
                  {b.slides.length === 0 && (
                    <span className="blk__thumb blk__thumb--empty">{t("songs.noLyrics")}</span>
                  )}
                </span>
              </button>
              {on && (
                <span className="blk__tools">
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label={t("songs.chipLeft", { label })}
                    title={`${t("songs.chipLeft", { label })} (Alt ←)`}
                    disabled={i === 0}
                    onClick={() => move(i, i - 1, false)}
                  >
                    <IconLeft size={14} />
                  </IconButton>
                  <IconButton
                    variant="ghost"
                    size="sm"
                    aria-label={t("songs.chipRight", { label })}
                    title={`${t("songs.chipRight", { label })} (Alt →)`}
                    disabled={i === blocks.length - 1}
                    onClick={() => move(i, i + 1, false)}
                  >
                    <IconRight size={14} />
                  </IconButton>
                  {arrangementId && (
                    <IconButton
                      variant="ghost"
                      size="sm"
                      aria-label={t("songs.chipRemove", { label })}
                      title={t("songs.chipRemove", { label })}
                      onClick={() => drop(i)}
                    >
                      <IconClose size={14} />
                    </IconButton>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </Ribbon>
      <div className="cinta-edit__plus" ref={plus}>
        <Button
          ref={plusButton}
          variant="secondary"
          aria-haspopup="dialog"
          aria-expanded={menu}
          aria-label={t("songs.addToArrangement")}
          title={t("songs.addToArrangement")}
          onClick={() => setMenu(!menu)}
        >
          <IconPlus size={18} />
        </Button>
        {menu && (
          <SectionMenu
            song={song}
            codes={codes}
            onEdit={onEdit}
            onAdd={
              arrangementId
                ? (id) => {
                    onEdit(updateArrangement(song, arrangementId, { sequence: [...order, id] }));
                    onSelect(order.length);
                  }
                : null
            }
            onClose={() => {
              setMenu(false);
              plusButton.current?.focus();
            }}
          />
        )}
      </div>
      <span className="hs-sr-only" role="status">
        {said}
      </span>
    </div>
  );
}
