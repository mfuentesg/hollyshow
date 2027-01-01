import {
  isBlack,
  type BibleHit,
  type Passage,
  type SongSummary,
  type Verse,
} from "@hollyshow/protocol";
import { IconSearch, Modal } from "@hollyshow/ui";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { useApi } from "../api/context";
import {
  bookName,
  formatPassage,
  parseReference,
  shortPassage,
  suggestBook,
} from "../lib/bibleRef";
import { cmd } from "../lib/cmd";
import { addItem, newItem } from "../lib/playlistOps";
import { matchesAll } from "../lib/text";
import { useOperator } from "./OperatorContext";
import { goNext } from "./selection";
import { useCheckForUpdatesEntry } from "./update";
import { useBibleSelection } from "./bible/useBibleSelection";

type Mode = "primary" | "live" | "alt";

interface Entry {
  id: string;
  group: "actions" | "songs" | "bible" | "chapters" | "service";
  label: string;
  hint?: string;
  /** What Ctrl+Enter / Alt+Enter do, shown next to the row. */
  modes?: string;
  run: (mode: Mode) => void | Promise<void>;
  /** A step towards something: it completes the search box and the palette stays open. */
  fill?: string;
}

/** Order on screen, and of the arrow keys. */
const GROUPS: Entry["group"][] = ["bible", "songs", "chapters", "service", "actions"];

export interface PaletteProps {
  onClose: () => void;
  onOpenTemplates: () => void;
  onOpenHelp: () => void;
}

/** Cmd/Ctrl+K: songs, Bible references (and verse text) and actions in one box. */
export function CommandPalette({ onClose, onOpenTemplates, onOpenHelp }: PaletteProps) {
  const { t, i18n } = useTranslation();
  const api = useApi();
  const nav = useNavigate();
  const { pathname } = useLocation();
  const inSongs = pathname.startsWith("/operator/songs");
  // Where what is prepared can be seen.
  const seesPreview = pathname === "/operator" || pathname.startsWith("/operator/bible");
  const op = useOperator();
  const { p, playlist, versions } = op;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  // The songs on screen and what was searched to get them: they lag behind the typing.
  const [found, setFound] = useState<{ q: string | null; items: SongSummary[] }>({
    q: null,
    items: [],
  });
  const songs = found.items;
  /** Enter pressed before the results for what is typed arrived. */
  const [pending, setPending] = useState<Mode | null>(null);
  const [hits, setHits] = useState<BibleHit[]>([]);
  const [selection] = useBibleSelection(versions);
  // The list of versions is a new one on every render; effects follow the version itself.
  const version = selection[0];
  const listId = useId();
  const updateEntry = useCheckForUpdatesEntry();
  const lang = i18n.language.startsWith("en") ? "en" : "es";
  const q = query.trim();
  const ref = useMemo(() => (q ? parseReference(q, lang) : null), [q, lang]);

  // «juan» offers its chapters; «juan 3», the verses of that chapter.
  const book = useMemo(() => (q && !ref ? suggestBook(q, lang) : null), [q, ref, lang]);
  const chapter =
    ref && ref.passage.start.verse === null && ref.passage.end.chapter === ref.passage.start.chapter
      ? ref.passage.start.chapter
      : null;
  const [chapterVerses, setChapterVerses] = useState<{ key: string; verses: Verse[] }>({
    key: "",
    verses: [],
  });
  const chapterKey = ref && chapter !== null ? `${ref.book.osis} ${chapter}` : "";
  useEffect(() => {
    if (!ref || chapter === null || !version) return;
    let alive = true;
    void api
      .query({ kind: "getPassage", version, passage: ref.passage })
      .then((r) => alive && setChapterVerses({ key: chapterKey, verses: r.verses }));
    return () => {
      alive = false;
    };
    // `ref` is derived from `chapterKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, chapterKey, version]);

  useEffect(() => {
    let alive = true;
    const id = setTimeout(() => {
      void api
        .query({ kind: "searchSongs", text: q, limit: q ? 6 : 4 })
        .then((r) => alive && setFound({ q, items: r.items }));
      if (q.length >= 3 && !ref && !book) {
        void api
          .query({ kind: "searchBible", text: q, version: version ?? null, limit: 4 })
          .then((r) => alive && setHits(r.items));
      } else setHits([]);
    }, 120);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [api, q, ref, book, version]);

  const entries = useMemo<Entry[]>(() => {
    const out: Entry[] = [];
    const go = (to: string) => () => nav(to);
    const versionsLabel = selection.join(" + ");

    const passageEntry = (
      id: string,
      passage: Passage,
      label: string,
      hint: string,
      title: string,
      seconds: number,
    ): Entry => ({
      id,
      group: "bible",
      label,
      hint,
      modes: t("palette.refModes"),
      run: async (mode) => {
        if (mode === "alt") {
          if (!playlist) return;
          const item = newItem(
            title,
            { kind: "bible", passage, versions: selection, layout: "columns" },
            seconds,
          );
          op.editPlaylist((pl) => addItem(pl, item));
          op.selectItem(item.id);
          return nav("/operator");
        }
        await op.send(cmd.showBible(passage, selection, mode === "live" ? "live" : "preview"));
        if (mode === "primary" && !seesPreview)
          nav(`/operator/bible?ref=${encodeURIComponent(shortPassage(passage, lang))}`);
      },
    });

    if (ref) {
      const label = formatPassage(ref.passage, lang);
      out.push(
        passageEntry(
          "ref",
          ref.passage,
          label,
          versionsLabel,
          t("service.reading", { ref: label }),
          120,
        ),
      );
      out.push({
        id: "ref-open",
        group: "bible",
        label: t("palette.openInBible", { ref: label }),
        run: () =>
          nav(`/operator/bible?ref=${encodeURIComponent(shortPassage(ref.passage, lang))}`),
      });
      for (const v of chapterVerses.key === chapterKey ? chapterVerses.verses : []) {
        const passage = { start: v.reference, end: v.reference };
        const name = formatPassage(passage, lang);
        out.push(passageEntry(`verse:${v.reference.verse}`, passage, name, v.text, name, 60));
      }
    }

    if (book) {
      const name = bookName(book.osis, lang);
      for (let n = 1; n <= book.chapters; n++) {
        out.push({
          id: `chapter:${book.osis}.${n}`,
          group: "chapters",
          label: `${name} ${n}`,
          fill: `${name} ${n} `,
          run: () => {},
        });
      }
    }

    for (const s of songs) {
      out.push({
        id: `song:${s.id}`,
        group: "songs",
        label: s.title,
        hint: [s.author, s.key, s.snippet ? `…${s.snippet}…` : null].filter(Boolean).join(" · "),
        modes: t(inSongs ? "palette.songModesInSongs" : "palette.songModes"),
        run: (mode) => {
          // Enter opens what you were looking for, where you are looking for it.
          if (mode === "alt" || (inSongs && mode === "primary"))
            return nav(`/operator/songs/${encodeURIComponent(s.id)}`);
          if (!playlist) {
            return void op.projectSong(s).then((ok) => ok && nav("/operator"));
          }
          const there = playlist.items.find(
            (i) => i.content.kind === "song" && i.content.songId === s.id,
          );
          const item =
            there ??
            newItem(
              s.title,
              { kind: "song", songId: s.id, arrangementId: null, transpose: 0 },
              240,
            );
          if (!there) op.editPlaylist((pl) => addItem(pl, item));
          op.selectItem(item.id);
          return nav("/operator");
        },
      });
    }

    for (const h of hits) {
      const passage = { start: h.reference, end: h.reference };
      const name = formatPassage(passage, lang);
      const id = `hit:${h.version}:${h.reference.book}.${h.reference.chapter}.${h.reference.verse}`;
      out.push(passageEntry(id, passage, `${name} · ${h.version}`, h.text, name, 60));
    }

    if (q) {
      for (const it of playlist?.items ?? []) {
        if (it.content.kind === "header" || !matchesAll(it.title, q)) continue;
        out.push({
          id: `item:${it.id}`,
          group: "service",
          label: it.title,
          modes: t("palette.itemModes"),
          run: async (mode) => {
            op.selectItem(it.id);
            await op.send(cmd.showItem(it.id, mode === "live" ? "live" : "preview"));
          },
        });
      }
    }

    const view = p.view;
    const actions: Entry[] = [
      {
        id: "a:next",
        group: "actions",
        label: t("operator.next"),
        hint: "→",
        run: () => goNext(op),
      },
      {
        id: "a:prev",
        group: "actions",
        label: t("operator.prev"),
        hint: "←",
        run: () => void op.send(cmd.prev(view)),
      },
      {
        id: "a:take",
        group: "actions",
        label: t("operator.takePreview"),
        hint: "Enter",
        run: () => void op.send(cmd.takePreview()),
      },
      {
        id: "a:black",
        group: "actions",
        label: isBlack(view) ? t("palette.blackoutOff") : t("palette.blackoutOn"),
        hint: "B",
        run: () => void op.send(cmd.blackout(!isBlack(view))),
      },
      {
        id: "a:clear",
        group: "actions",
        label: view.clear ? t("palette.clearOff") : t("palette.clearOn"),
        hint: "X",
        run: () => void op.send(cmd.clear(!view.clear)),
      },
      {
        id: "a:logo",
        group: "actions",
        label: view.logo ? t("palette.logoOff") : t("palette.logoOn"),
        hint: "L",
        run: () => void op.send(cmd.logo(!view.logo)),
      },
      {
        id: "a:mode",
        group: "actions",
        label: view.serviceMode ? t("palette.serviceModeOff") : t("palette.serviceModeOn"),
        run: () => void op.send(cmd.serviceMode(!view.serviceMode)),
      },
      { id: "a:undo", group: "actions", label: t("common.undo"), hint: "Ctrl+Z", run: op.undo },
      {
        id: "a:redo",
        group: "actions",
        label: t("common.redo"),
        hint: "Ctrl+Shift+Z",
        run: op.redo,
      },
      { id: "a:service", group: "actions", label: t("palette.goService"), run: go("/operator") },
      { id: "a:songs", group: "actions", label: t("palette.goSongs"), run: go("/operator/songs") },
      {
        id: "a:newsong",
        group: "actions",
        label: t("palette.newSong"),
        run: go("/operator/songs/new"),
      },
      { id: "a:bible", group: "actions", label: t("palette.goBible"), run: go("/operator/bible") },
      {
        id: "a:themes",
        group: "actions",
        label: t("palette.goThemes"),
        run: go("/operator/themes"),
      },
      {
        id: "a:outputs",
        group: "actions",
        label: t("palette.goOutputs"),
        run: go("/operator/settings/outputs"),
      },
      {
        id: "a:remote",
        group: "actions",
        label: t("palette.goRemote"),
        run: go("/operator/settings/remote"),
      },
      {
        id: "a:versions",
        group: "actions",
        label: t("palette.goVersions"),
        run: go("/operator/settings/bible"),
      },
      {
        id: "a:lang",
        group: "actions",
        label: t("palette.goLanguage"),
        run: go("/operator/settings/language"),
      },
      { id: "a:templates", group: "actions", label: t("palette.templates"), run: onOpenTemplates },
      ...(updateEntry.disabled
        ? []
        : [
            {
              id: updateEntry.id,
              group: "actions" as const,
              label: updateEntry.label,
              run: () => void updateEntry.run(),
            },
          ]),
      { id: "a:help", group: "actions", label: t("shortcuts.title"), hint: "?", run: onOpenHelp },
    ];
    const shownActions = q ? actions.filter((a) => matchesAll(a.label, q)) : actions.slice(0, 9);
    const all = [...out, ...shownActions];
    return GROUPS.flatMap((g) => all.filter((e) => e.group === g));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    ref,
    book,
    chapterVerses,
    songs,
    hits,
    q,
    p.view,
    playlist,
    selection,
    lang,
    op.send,
    t,
    updateEntry,
    seesPreview,
  ]);

  useEffect(() => setActive(0), [q]);
  const activeIdx = Math.min(active, Math.max(0, entries.length - 1));
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>("[aria-selected=true]")
      ?.scrollIntoView?.({ block: "nearest" });
  }, [activeIdx]);

  const run = (e: Entry | undefined, mode: Mode) => {
    if (!e) return;
    if (e.fill) return setQuery(e.fill);
    onClose();
    void e.run(mode);
  };

  const fresh = found.q === q || ref !== null;
  useEffect(() => {
    if (!pending || !fresh) return;
    setPending(null);
    run(entries[activeIdx], pending);
    // Only the Enter that waited and the results it waited for matter here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, fresh, entries]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(entries.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const mode = e.ctrlKey || e.metaKey ? "live" : e.altKey ? "alt" : "primary";
      if (fresh) run(entries[activeIdx], mode);
      else setPending(mode);
    }
  };

  let n = -1;
  return (
    <Modal
      title={t("palette.title")}
      closeLabel={t("common.close")}
      onClose={onClose}
      bare
      width={640}
    >
      {/* A click on a row, a heading or the foot must not take the focus off the search box. */}
      <div
        className="palette"
        onMouseDown={(e) => {
          const on = e.target as HTMLElement;
          // The list itself is its scrollbar.
          if (on.tagName !== "INPUT" && on !== listRef.current) e.preventDefault();
        }}
      >
        <label className="palette__input">
          <IconSearch size={16} />
          <input
            data-autofocus
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={entries[activeIdx] ? `${listId}-${activeIdx}` : undefined}
            aria-autocomplete="list"
            aria-label={t("palette.title")}
            placeholder={t("palette.placeholder")}
            value={query}
            onChange={(e) => {
              setPending(null);
              setQuery(e.target.value);
            }}
            onKeyDown={onKey}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <ul
          id={listId}
          role="listbox"
          aria-label={t("palette.results")}
          ref={listRef}
          className="palette__list"
        >
          {GROUPS.map((g) => {
            const rows = entries.filter((e) => e.group === g);
            if (rows.length === 0) return null;
            return (
              <li key={g} role="presentation">
                <div className="palette__group" role="presentation">
                  {t(`palette.groups.${g}`)}
                </div>
                <ul role="presentation" className="palette__sub">
                  {rows.map((e) => {
                    n += 1;
                    const idx = n;
                    return (
                      <li
                        key={e.id}
                        id={`${listId}-${idx}`}
                        role="option"
                        aria-selected={idx === activeIdx}
                        className={`palette__row${idx === activeIdx ? " is-active" : ""}`}
                        onMouseMove={() => setActive(idx)}
                        onClick={(ev) =>
                          run(e, ev.ctrlKey || ev.metaKey ? "live" : ev.altKey ? "alt" : "primary")
                        }
                      >
                        <span className="palette__label">{e.label}</span>
                        {e.hint && <span className="palette__hint">{e.hint}</span>}
                        {idx === activeIdx && e.modes && (
                          <span className="palette__modes">{e.modes}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
          {entries.length === 0 && (
            <li className="muted pad" role="presentation">
              {t("palette.noResults")}
            </li>
          )}
        </ul>
        <div className="palette__foot muted small">
          <span>↑↓ {t("palette.navigate")}</span>
          <span>Enter {t("palette.run")}</span>
          <span>Esc {t("common.close")}</span>
        </div>
      </div>
    </Modal>
  );
}
