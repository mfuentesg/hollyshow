import type { Passage, Verse } from "@hollyshow/protocol";
import { IconEye, IconLive } from "@hollyshow/ui";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { inPassage } from "../../lib/reading";
import { showTiles } from "../ribbon/Ribbon";

/** The chapter as a ribbon of verses. A click only chooses: what is on screen and what is prepared
    change with their own keys, or with a double click. */
export function VerseRibbon({
  verses,
  chosen,
  current,
  live,
  prepared,
  onChoose,
  onShow,
  onEnter,
}: {
  verses: Verse[];
  chosen: Passage | null;
  /** The verse or verses the next key acts on. */
  current: Passage | null;
  live: Passage | null;
  prepared: Passage | null;
  onChoose: (verse: number, extend: boolean) => void;
  onShow: (verse: number) => void;
  onEnter: (verse: number) => void;
}) {
  const { t } = useTranslation();
  const track = useRef<HTMLUListElement>(null);
  // A verse just clicked is under the pointer: moving it would spoil a double click.
  const clickedAt = useRef(0);
  const has = (p: Passage | null, v: Verse) => !!p && inPassage(v, p);
  const first = verses.findIndex((v) => has(current, v));
  const chapter = `${verses[0]?.reference.book}.${verses[0]?.reference.chapter}`;
  useEffect(() => {
    if (track.current && first >= 0 && Date.now() - clickedAt.current >= 600)
      showTiles(track.current, first, first + 1);
  }, [first, chapter]);
  // A whole chapter is not a choice of verses.
  const range = chosen?.start.verse == null ? current : chosen;
  return (
    <ul ref={track} className="cinta cinta--verses" aria-label={t("bible.verses")}>
      {verses.map((v) => {
        const n = v.reference.verse!;
        const isLive = has(live, v);
        const isPrepared = has(prepared, v);
        const isCurrent = has(current, v);
        return (
          <li key={n} className={`blk${has(range, v) ? " is-on" : ""}`}>
            <span className="blk__name num" aria-hidden="true">
              {n}
            </span>
            <button
              type="button"
              data-slide-tile
              className={[
                "tile verse-tile",
                isCurrent && "is-current",
                isPrepared && "is-preview",
                isLive && "is-live",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-label={t("bible.tile", {
                n,
                text: v.text,
                state: isLive ? t("operator.live") : isPrepared ? t("operator.preview") : "",
              })}
              aria-pressed={has(range, v)}
              aria-current={isLive ? "true" : undefined}
              title={v.text}
              onClick={(e) => {
                clickedAt.current = Date.now();
                onChoose(n, e.shiftKey);
              }}
              onDoubleClick={() => onShow(n)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey) return;
                e.preventDefault();
                if (e.ctrlKey || e.metaKey) onShow(n);
                else onEnter(n);
              }}
            >
              <span className="verse-tile__text">{v.text}</span>
              {(isLive || isPrepared) && (
                <span className="tile__state" aria-hidden="true">
                  {isLive ? <IconLive size={13} /> : <IconEye size={13} />}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
