import type { ServiceItem } from "@hollyshow/protocol";
import {
  EmptyState,
  IconButton,
  IconEye,
  IconKeyboard,
  IconLive,
  IconOrder,
  IconPalette,
  IconService,
  IconText,
  Select,
} from "@hollyshow/ui";
import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { cmd } from "../../lib/cmd";
import { blocksOf, scrollToShow } from "../../lib/ribbon";
import { sectionKey } from "../../lib/sections";
import { FollowBar } from "../follow/FollowBar";
import { useOperator } from "../OperatorContext";
import type { SelectedItem } from "../useSelectedItem";
import { Ribbon, Thumb } from "./Ribbon";

/** The selected moment of the service as a ribbon: a click prepares a slide, a double one shows it.
    Its head says whether Holly Tracks moves it. */
export function ServiceRibbon({ sel }: { sel: SelectedItem }) {
  const { t } = useTranslation();
  const op = useOperator();
  const { themeFor, editPlaylist, send } = op;
  const { entry, item, song, liveIdx, prevIdx, touch } = sel;
  // Whether the focused tile got the focus from the keyboard; a click leaves it there too.
  const byKeyboard = useRef(false);
  // A slide prepared with a click is under the pointer: moving it would spoil a double click.
  const clickedAt = useRef(0);
  const track = useRef<HTMLUListElement>(null);
  const slides = entry?.slides;
  const blocks = useMemo(() => blocksOf(slides ?? []), [slides]);
  const patchItem = (patch: (i: ServiceItem) => ServiceItem) =>
    editPlaylist((pl) => ({
      ...pl,
      items: pl.items.map((i) => (i.id === item?.id ? patch(i) : i)),
    }));

  // Long songs: the ribbon goes with the live slide, and with it the one that comes next.
  const at = liveIdx >= 0 ? liveIdx : prevIdx;
  useEffect(() => {
    const el = track.current;
    if (!el || at < 0) return;
    if (liveIdx < 0 && Date.now() - clickedAt.current < 600) return;
    const tiles = el.querySelectorAll<HTMLElement>("[data-slide-tile]");
    const from = tiles[at];
    const to = (liveIdx >= 0 && tiles[at + 1]) || from;
    if (!from || !to) return;
    const base = el.getBoundingClientRect().left - el.scrollLeft;
    const x = scrollToShow(
      { left: el.scrollLeft, width: el.clientWidth },
      from.getBoundingClientRect().left - base,
      to.getBoundingClientRect().right - base,
    );
    if (x === null) return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo?.({ left: x, behavior: calm ? "auto" : "smooth" });
  }, [at, liveIdx, entry?.itemId]);

  const content = item?.content;
  return (
    <section className="ribbon" aria-label={t("slides.title")}>
      <div className="ribbon__head">
        <FollowBar />
        {entry && entry.slides.length > 0 && <p className="ribbon__hint">{t("slides.howTo")}</p>}
        <div className="ribbon__tools">
          {content?.kind === "song" && song && (
            <label className="pick">
              <IconOrder />
              <Select
                className="hs-select--sm"
                aria-label={t("service.arrangement")}
                value={content.arrangementId ?? ""}
                onChange={(e) =>
                  patchItem((i) =>
                    i.content.kind === "song"
                      ? { ...i, content: { ...i.content, arrangementId: e.target.value || null } }
                      : i,
                  )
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
            </label>
          )}
          {item && (
            <label className="pick">
              <IconPalette />
              <Select
                className="hs-select--sm"
                aria-label={t("service.theme")}
                value={item.themeId ?? ""}
                onChange={(e) => patchItem((i) => ({ ...i, themeId: e.target.value || null }))}
              >
                <option value="">{t("slides.theme", { name: t("service.themeDefault") })}</option>
                {op.themes.map((th) => (
                  <option key={th.id} value={th.id}>
                    {t("slides.theme", { name: th.name })}
                  </option>
                ))}
              </Select>
            </label>
          )}
          <IconButton
            className="is-quiet"
            aria-label={t("shortcuts.title")}
            title={`${t("shortcuts.title")} (?)`}
            onClick={() => op.setHelpOpen(true)}
          >
            <IconKeyboard size={18} />
          </IconButton>
        </div>
      </div>

      {!entry ? (
        <EmptyState icon={<IconService size={20} />}>
          {t(op.playlist ? "slides.empty" : "slides.noService")}
        </EmptyState>
      ) : entry.slides.length === 0 ? (
        <EmptyState icon={<IconText size={20} />}>{t("slides.noSlides")}</EmptyState>
      ) : (
        <Ribbon
          label={t("slides.title")}
          slides={entry.slides.length}
          blocks={blocks.length}
          trackRef={track}
        >
          {blocks.map((b) => {
            const inside = (i: number) => i >= b.start && i < b.start + b.slides.length;
            return (
              <li
                key={b.id}
                className={`blk${inside(liveIdx) ? " is-on" : ""}`}
                data-section={sectionKey(b.label)?.[0] ?? "-"}
              >
                <span className="blk__name" title={b.label ?? undefined}>
                  {b.label ?? (content ? t(`service.kind.${content.kind}`) : t("slides.title"))}
                </span>
                <div className="blk__slides">
                  {b.slides.map((s, k) => {
                    const i = b.start + k;
                    const live = i === liveIdx;
                    const prev = i === prevIdx;
                    const text = s.bible.length
                      ? s.bible.map((c) => c.text).join(" / ")
                      : s.lines.join(" ");
                    return (
                      <button
                        key={s.id}
                        type="button"
                        data-slide-tile
                        className={["tile", live && "is-live", prev && "is-preview"]
                          .filter(Boolean)
                          .join(" ")}
                        aria-label={t("slides.tileLabel", {
                          n: i + 1,
                          section: s.label ?? "",
                          text,
                          state: live ? t("operator.live") : prev ? t("operator.preview") : "",
                        })}
                        title={text}
                        aria-current={live ? "true" : undefined}
                        onPointerDown={() => (byKeyboard.current = false)}
                        onKeyUp={(e) => {
                          if (e.key === "Tab") byKeyboard.current = true;
                        }}
                        onKeyDown={(e) => {
                          // Enter shows what is prepared: on a tile reached with Tab, prepare it first.
                          if (e.key !== "Enter" || !byKeyboard.current || prev) return;
                          e.preventDefault();
                          touch(i);
                          void send(cmd.goTo(entry.itemId, i, "preview"));
                        }}
                        onClick={() => {
                          clickedAt.current = Date.now();
                          touch(i);
                          void send(cmd.goTo(entry.itemId, i, "preview"));
                        }}
                        onDoubleClick={() => void send(cmd.goTo(entry.itemId, i, "live"))}
                      >
                        <Thumb slide={s} theme={themeFor(s.themeId ?? item?.themeId)} />
                        {(live || prev) && (
                          <span className="tile__state" aria-hidden="true">
                            {live ? <IconLive size={13} /> : <IconEye size={13} />}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </Ribbon>
      )}
    </section>
  );
}
