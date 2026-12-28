import type { ParallelLayout, Passage } from "@hollyshow/protocol";
import { SlideView } from "@hollyshow/slide-renderer";
import {
  Button,
  EmptyState,
  IconBook,
  IconButton,
  IconEye,
  IconLeft,
  IconPlus,
  IconRight,
  IconSlides,
  IconSplit,
  Select,
} from "@hollyshow/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { usePref } from "../../hooks/usePref";
import { useToasts } from "../../hooks/useToasts";
import {
  bookByOsis,
  bookName,
  formatPassage,
  parseReference,
  shortPassage,
} from "../../lib/bibleRef";
import { composeBibleSlide } from "../../lib/bibleSlide";
import { BOOKS } from "../../lib/books";
import { cmd } from "../../lib/cmd";
import { addItem, newItem } from "../../lib/playlistOps";
import {
  follows,
  inPassage,
  isOneVerse,
  pagesOf,
  passageOf,
  shows,
  verseAt,
} from "../../lib/reading";
import { decideKey, targetKind } from "../../lib/shortcuts";
import { useOperator } from "../OperatorContext";
import { Monitor, PanicKeys } from "../Stage";
import { useBibleSelection } from "./useBibleSelection";
import { usePassage } from "./usePassage";
import { VerseRibbon } from "./VerseRibbon";
import { VersionsMenu } from "./VersionsMenu";

const LAYOUTS: ParallelLayout[] = ["columns", "stacked", "subtitle"];
const RECENT = 4;

interface HistoryEntry {
  ref: string;
  at: number;
}

/** Bible screen, laid out as the service: the reference on the left, what people see and the verse
    that comes next in the centre, and the whole chapter as a ribbon under them. */
export function BiblePage() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith("en") ? "en" : "es";
  const op = useOperator();
  const toasts = useToasts();
  const { versions, playlist } = op;
  const { view } = op.p;
  const [params, setParams] = useSearchParams();
  const [selection, setSelection] = useBibleSelection(versions);
  const [layout, setLayout] = usePref<ParallelLayout>("bible.layout", "columns");
  const [opts, setOpts] = usePref("bible.options", { versePerSlide: true });
  const [history, setHistory] = usePref<HistoryEntry[]>("bible.history", []);
  const live = passageOf(view.live);
  const [refText, setRefText] = useState(
    () =>
      params.get("ref") ?? (live && shortPassage(live, lang)) ?? history[0]?.ref ?? "Jn 3:16-18",
  );
  const [page, setPage] = useState(0);
  const anchor = useRef<number | null>(null);

  // Deep link from the command palette (?ref=...).
  const refParam = params.get("ref");
  useEffect(() => {
    if (refParam) {
      setRefText(refParam);
      setPage(0);
      setParams({}, { replace: true });
    }
  }, [refParam, setParams]);

  const parsed = useMemo(() => parseReference(refText, lang), [refText, lang]);
  // While a reference is cleared or half written, the last passage stays.
  const last = useRef(parsed ?? parseReference("Jn 3:16-18")!);
  if (parsed) last.current = parsed;
  const { book, passage } = last.current;
  const { chapter } = passage.start;

  const whole = useMemo<Passage>(() => {
    const r = { book: book.osis, chapter, verse: null };
    return { start: r, end: r };
  }, [book.osis, chapter]);
  const chapterTexts = usePassage(whole, selection);
  const long = passage.end.chapter !== chapter;
  const longTexts = usePassage(long ? passage : null, selection);
  const texts = long ? longTexts : chapterTexts;

  // The verses of the chapter: those of the first version, and any that only another one has.
  const verses = useMemo(() => {
    const byNumber = new Map(
      [...selection]
        .reverse()
        .flatMap((c) => chapterTexts?.[c] ?? [])
        .filter((v) => v.reference.verse && v.reference.chapter === chapter)
        .map((v) => [v.reference.verse!, v]),
    );
    return [...byNumber.values()].sort((a, b) => a.reference.verse! - b.reference.verse!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterTexts, chapter]);
  const numbers = new Set(verses.map((v) => v.reference.verse));

  const pages = useMemo(
    () => pagesOf(passage, Object.values(texts ?? {}).flat(), opts.versePerSlide),
    [passage, texts, opts.versePerSlide],
  );
  const at = Math.min(page, pages.length - 1);
  const current = pages[at]!;
  const slide = useMemo(() => {
    if (!texts) return null;
    const columns = selection.flatMap((c) => {
      const v = versions.find((x) => x.code === c);
      return v
        ? {
            code: c,
            language: v.language,
            copyright: v.copyrightText,
            verses: (texts[c] ?? []).filter((x) => inPassage(x, current)),
          }
        : [];
    });
    if (columns.every((c) => c.verses.length === 0)) return null;
    return composeBibleSlide("bible:next", current, columns, layout, {
      showCopyright: true,
      showVersionLabel: true,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, texts, layout, versions]);

  const choose = (p: Passage) => {
    setRefText(shortPassage(p, lang));
    setPage(0);
  };
  const chooseVerse = (n: number, extend: boolean) => {
    const from = extend && anchor.current !== null ? anchor.current : n;
    if (!extend) anchor.current = n;
    choose({
      start: { book: book.osis, chapter, verse: Math.min(from, n) },
      end: { book: book.osis, chapter, verse: Math.max(from, n) },
    });
  };
  const chooseChapter = (n: number) => {
    anchor.current = null;
    setRefText(`${book[lang][1]} ${n}`);
    setPage(0);
  };

  const remember = (p: Passage) => {
    const ref = shortPassage(p, lang);
    setHistory([{ ref, at: Date.now() }, ...history.filter((h) => h.ref !== ref)].slice(0, 8));
  };

  const ready = slide !== null && selection.length > 0;
  const isPrepared = shows(view.preview, current, selection, layout);
  const covered = view.clear || view.logo;
  const isLive = shows(view.live, current, selection, layout) && !covered;
  const isNext = !!live && follows(live, current);
  // Only from the verse on screen, and within the chapter in sight.
  const before =
    live?.start.verse &&
    live.start.book === book.osis &&
    live.start.chapter === chapter &&
    numbers.has(live.start.verse - 1)
      ? verseAt(book.osis, chapter, live.start.verse - 1)
      : null;

  const prepare = async (p = current) => {
    if (selection.length === 0) return;
    if ((await op.send(cmd.showBible(p, selection, "preview", layout)))?.ok) remember(passage);
  };
  /** Shows a passage and moves the choice to the verse after it, ready for the next press. */
  const show = async (p = current) => {
    if (selection.length === 0) return;
    if (!(await op.send(cmd.showBible(p, selection, "live", layout)))?.ok) return;
    if (!live || !follows(live, p)) remember(inPassageOf(p, passage) ? passage : p);
    if (!isOneVerse(p)) return;
    const i = pages.findIndex((x) => follows(p, x));
    const next = p.start.verse! + 1;
    if (i >= 0) setPage(i);
    else if (p.start.chapter === chapter && numbers.has(next))
      choose(verseAt(book.osis, chapter, next));
    else if (p !== current) choose(p);
  };
  const enter = () => {
    if (ready) void (isPrepared ? show() : prepare());
  };

  // The keys of the service, on this screen. The arrows only go on with a reading already on
  // screen: they never start one.
  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    const { action } = decideKey(
      {
        key: e.key,
        ctrl: e.ctrlKey,
        meta: e.metaKey,
        shift: e.shiftKey,
        alt: e.altKey,
        target: targetKind(e.target),
      },
      { buffer: "", at: 0 },
      0,
    );
    if (action?.type === "next" && isNext && ready) void show();
    else if (action?.type === "prev" && before) void show(before);
    else if (action?.type === "takePreview") enter();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const addToService = () => {
    if (!playlist) return;
    const item = newItem(
      t("service.reading", { ref: formatPassage(passage, lang) }),
      { kind: "bible", passage, versions: selection, layout },
      120,
    );
    op.editPlaylist((pl) => addItem(pl, item));
    toasts.push(t("bible.added", { ref: item.title }), "success");
    remember(passage);
    op.selectItem(item.id);
  };

  const name = bookName(book.osis, lang);
  const count = pagesOf(passage, Object.values(texts ?? {}).flat(), true).length;

  return (
    <div className="service-page bible-page">
      <aside className="panel panel--left" aria-label={t("bible.reference")}>
        <div className="refbox">
          <label className="section-label" htmlFor="bible-ref">
            {t("bible.referenceLabel")}
          </label>
          <input
            id="bible-ref"
            className="refbox__input"
            aria-describedby="bible-ref-help"
            aria-invalid={refText !== "" && !parsed}
            value={refText}
            onChange={(e) => {
              anchor.current = null;
              setRefText(e.target.value);
              setPage(0);
            }}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              if (!parsed || !ready) return;
              if (e.ctrlKey || e.metaKey) void show();
              else enter();
            }}
            spellCheck={false}
            autoComplete="off"
          />
          <span id="bible-ref-help" className="refbox__help" aria-live="polite">
            {parsed
              ? t("bible.enterHint")
              : t(refText ? "bible.invalidReference" : "bible.typeReference")}
          </span>
          {history.length > 0 && (
            <div className="refbox__recent" role="group" aria-label={t("bible.history")}>
              {history.slice(0, RECENT).map((h) => (
                <Button
                  key={h.ref}
                  size="sm"
                  onClick={() => {
                    anchor.current = null;
                    setRefText(h.ref);
                    setPage(0);
                  }}
                >
                  {h.ref}
                </Button>
              ))}
            </div>
          )}
        </div>
        <Select
          aria-label={t("bible.book")}
          value={book.osis}
          onChange={(e) => {
            anchor.current = null;
            setRefText(`${bookByOsis(e.target.value)![lang][1]} 1`);
            setPage(0);
          }}
        >
          {BOOKS.map((b) => (
            <option key={b.osis} value={b.osis}>
              {b[lang][0]}
            </option>
          ))}
        </Select>
        <div className="chapters" role="group" aria-label={t("bible.chapters", { book: name })}>
          {Array.from({ length: book.chapters }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              className={`chapter${n === chapter ? " is-on" : ""}`}
              aria-pressed={n === chapter}
              aria-label={t("bible.chapterN", { n })}
              onClick={() => chooseChapter(n)}
            >
              {n}
            </button>
          ))}
        </div>
      </aside>

      <main className="stage" aria-label={t("operator.stage")}>
        <header className="stage__head">
          <div className="stage__title">
            <h1>{formatPassage(passage, lang)}</h1>
            {count > 1 && (
              <span className="stage__credits">{t("bible.verseCount", { count })}</span>
            )}
          </div>
        </header>
        <div className="duo">
          <Monitor kind="live" cue={view.live} shown={null} empty={<p>{t("bible.emptyLive")}</p>}>
            <div className="panic">
              <PanicKeys />
            </div>
          </Monitor>
          <div className="duo__next">
            <section
              className={`monitor monitor--${isPrepared ? "preview" : "look"}`}
              aria-label={t(isPrepared ? "operator.preview" : "bible.look")}
            >
              <div className="monitor__head">
                <span className="monitor__state">
                  {isPrepared && <IconEye size={18} />}
                  <span>{t(isPrepared ? "operator.preview" : "bible.look")}</span>
                </span>
                <span className="monitor__cue">{shortPassage(current, lang)}</span>
                {!isPrepared && (
                  <Button
                    size="sm"
                    icon={<IconEye />}
                    disabled={!ready}
                    title={`${t("bible.prepareHint")} (Enter)`}
                    onClick={() => void prepare()}
                  >
                    {t("operator.prepare")}
                  </Button>
                )}
              </div>
              <div className="monitor__screen" data-testid="bible-preview">
                <SlideView slide={slide} theme={op.themeFor(null)} />
                {!slide && texts && (
                  <div className="monitor__empty">
                    <p>{t("bible.noText")}</p>
                  </div>
                )}
              </div>
              <div className="transport" role="group" aria-label={t("operator.move")}>
                <Button
                  live
                  icon={<IconLeft size={18} />}
                  disabled={!before}
                  title={`${t("bible.prevVerse")} (←)`}
                  onClick={() => before && void show(before)}
                >
                  {t("operator.prev")}
                </Button>
                <Button
                  live
                  variant="primary"
                  disabled={!ready || isLive}
                  title={
                    isNext
                      ? `${t("bible.nextVerse")} (→ / Space)`
                      : `${t("bible.showLive")} (Ctrl+Enter)`
                  }
                  onClick={() => void show()}
                >
                  {t(isLive ? "bible.isLive" : isNext ? "operator.next" : "bible.showLive")}
                  {isNext && <IconRight size={18} />}
                </Button>
              </div>
            </section>
            <Button
              variant="soft"
              icon={<IconPlus />}
              disabled={!playlist || !ready}
              title={playlist ? t("bible.addHint") : t("bible.needsService")}
              onClick={addToService}
            >
              {t("bible.addToService")}
            </Button>
          </div>
        </div>
      </main>

      <section className="ribbon" aria-label={t("bible.passageTable")}>
        <div className="ribbon__head">
          <div className="chapter-nav">
            <IconButton
              variant="ghost"
              aria-label={t("bible.prevChapter")}
              title={t("bible.prevChapter")}
              disabled={chapter <= 1}
              onClick={() => chooseChapter(chapter - 1)}
            >
              <IconLeft size={18} />
            </IconButton>
            <strong>
              {name} {book.chapters > 1 && chapter}
            </strong>
            <IconButton
              variant="ghost"
              aria-label={t("bible.nextChapter")}
              title={t("bible.nextChapter")}
              disabled={chapter >= book.chapters}
              onClick={() => chooseChapter(chapter + 1)}
            >
              <IconRight size={18} />
            </IconButton>
          </div>
          <p className="ribbon__hint">{t("bible.tableHelp")}</p>
          <div className="ribbon__tools">
            <VersionsMenu versions={versions} chosen={selection} onChange={setSelection} />
            <label className="pick">
              <IconSplit />
              <Select
                className="hs-select--sm"
                aria-label={t("bible.layout")}
                value={layout}
                onChange={(e) => setLayout(e.target.value as ParallelLayout)}
              >
                {LAYOUTS.map((l) => (
                  <option key={l} value={l}>
                    {t(`bible.layouts.${l}`)}
                  </option>
                ))}
              </Select>
            </label>
            <label className="pick">
              <IconSlides />
              <Select
                className="hs-select--sm"
                aria-label={t("bible.perSlide")}
                value={opts.versePerSlide ? "verse" : "passage"}
                onChange={(e) => {
                  setOpts({ versePerSlide: e.target.value === "verse" });
                  setPage(0);
                }}
              >
                <option value="verse">{t("bible.versePerSlide")}</option>
                <option value="passage">{t("bible.passagePerSlide")}</option>
              </Select>
            </label>
          </div>
        </div>
        {verses.length > 0 ? (
          <VerseRibbon
            verses={verses}
            chosen={passage}
            current={current}
            live={live}
            prepared={passageOf(view.preview)}
            onChoose={chooseVerse}
            onShow={(n) => void show(verseAt(book.osis, chapter, n))}
            onEnter={(n) => {
              const p = verseAt(book.osis, chapter, n);
              if (shows(view.preview, p, selection, layout)) return void show(p);
              chooseVerse(n, false);
              void prepare(p);
            }}
          />
        ) : (
          <EmptyState icon={<IconBook size={20} />}>
            {chapterTexts ? t("bible.noText") : ""}
          </EmptyState>
        )}
      </section>
    </div>
  );
}

const inPassageOf = (p: Passage, whole: Passage) =>
  inPassage({ reference: p.start, text: "", marks: [] }, whole);
