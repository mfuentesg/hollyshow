import type { Section, Slide, Song } from "@hollyshow/protocol";
import { SlideView } from "@hollyshow/slide-renderer";
import {
  Button,
  IconButton,
  IconCheck,
  IconCopy,
  IconMinus,
  IconPlay,
  IconPlus,
  IconRedo,
  IconSplit,
  IconTrash,
  IconUndo,
  Modal,
  Select,
} from "@hollyshow/ui";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useHost } from "../../api/context";
import { useToasts } from "../../hooks/useToasts";
import { transposeKey, transposeText } from "../../lib/chords";
import { useHistory } from "../../lib/history";
import {
  addSection,
  duplicateSection,
  orderOf,
  patchSong,
  removeSection,
  songSlides,
  unusedSections,
  updateArrangement,
  updateSection,
} from "../../lib/songOps";
import { SECTION_KINDS, sectionCodes, suggestSections } from "../../lib/songText";
import { useOperator } from "../OperatorContext";
import { useUnsaved } from "../Unsaved";
import { ArrangementTabs } from "./ArrangementTabs";
import { LyricsField } from "./LyricsField";
import { SongRibbon, type RibbonBlock } from "./SongRibbon";
import { SplitDialog } from "./SplitDialog";

/** A fact about the song, written where it is read. */
function Fact({
  label,
  value,
  placeholder,
  className,
  onChange,
}: {
  label: string;
  value: string;
  placeholder: string;
  className?: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className={`fact ${className ?? ""}`}>
      <span>{label}</span>
      <input
        value={value}
        placeholder={placeholder}
        size={Math.min(34, Math.max(placeholder.length, value.length, 6))}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/** Editor for one song: its facts in one line, the arrangement as the ribbon of the service screen,
    and under it the section that is open, next to how it looks projected. */
export function SongEditor({
  initial,
  isNew,
  onDirty,
}: {
  initial: Song;
  isNew: boolean;
  /** Whether it holds edits that are not saved yet. */
  onDirty?: (dirty: boolean) => void;
}) {
  const { t } = useTranslation();
  const host = useHost();
  const nav = useNavigate();
  const op = useOperator();
  const toasts = useToasts();
  const h = useHistory<Song>(initial);
  const [saved, setSaved] = useState<Song>(isNew ? { ...initial, id: "" } : initial);
  const [arrId, setArrId] = useState<string | null>(initial.arrangements[0]?.id ?? null);
  const [open, setOpen] = useState<{ id: string | null; at: number }>({ id: null, at: 0 });
  const [dialog, setDialog] = useState<null | "delete" | "split" | "project">(null);
  const [saving, setSaving] = useState(false);
  const song = h.value;
  const dirty = isNew || JSON.stringify(song) !== JSON.stringify(saved);
  useEffect(() => {
    onDirty?.(dirty);
  }, [dirty, onDirty]);
  const codes = useMemo(() => sectionCodes(song.sections), [song.sections]);
  const theme = op.themeFor(song.themeId);
  const arrangement = song.arrangements.find((a) => a.id === arrId) ?? song.arrangements[0] ?? null;
  const slidesOf = useMemo(() => {
    const of = new Map<string, Slide[]>();
    for (const sec of song.sections)
      of.set(
        sec.id,
        songSlides(
          { ...song, sections: [sec], arrangements: [] },
          {
            arrangementId: null,
            maxLines: theme.maxLinesPerSlide,
            copyright: "none",
            idPrefix: sec.id,
          },
        ),
      );
    return of;
  }, [song, theme.maxLinesPerSlide]);
  const order = orderOf(song, arrangement?.id ?? null);
  const blocks: RibbonBlock[] = order.flatMap((sid) => {
    const section = song.sections.find((x) => x.id === sid);
    return section
      ? [{ section, code: codes.get(sid) ?? "?", slides: slidesOf.get(sid) ?? [] }]
      : [];
  });
  const unused = unusedSections(song, arrangement?.id ?? null);

  // What is open: a section, and which of the times it is sung. It survives moves, undo and removals.
  const section: Section | undefined =
    song.sections.find((x) => x.id === open.id) ?? blocks[0]?.section ?? song.sections[0];
  const at =
    blocks[open.at]?.section.id === section?.id
      ? open.at
      : blocks.findIndex((b) => b.section.id === section?.id);
  const times = blocks.filter((b) => b.section.id === section?.id).length;
  const slides = section ? (slidesOf.get(section.id) ?? []) : [];
  const total = blocks.reduce((n, b) => n + b.slides.length, 0);
  // The licence closes the song, on its last slide.
  const closes = at === blocks.length - 1 && at >= 0;

  const edit = (next: Song, key?: string) => h.set(next, key);

  /** The saved song, or null when it could not be saved. */
  const save = async (): Promise<Song | null> => {
    if (!song.title.trim()) {
      toasts.push(t("songs.titleRequired"), "error", { detail: t("songs.titleRequiredHint") });
      return null;
    }
    setSaving(true);
    try {
      const out = await host.saveSong({ ...song, title: song.title.trim() });
      h.reset(out);
      setSaved(out);
      settled();
      await op.reloadLibrary();
      toasts.push(t("songs.savedToast", { title: out.title }), "success");
      if (isNew) nav(`/operator/songs/${encodeURIComponent(out.id)}`, { replace: true });
      return out;
    } catch (e) {
      toasts.error(e);
      return null;
    } finally {
      setSaving(false);
    }
  };

  const { settled } = useUnsaved(dirty && h.canUndo, async () => (await save()) !== null);

  const { live } = op.p.view;
  const onScreen =
    live && (op.p.show.find((e) => e.itemId === live.itemId)?.title ?? live.slide.label);

  /** To the service screen, with the song on screen or only prepared; edits are saved first, so none
      is lost. */
  const project = async (target: "preview" | "live") => {
    setDialog(null);
    const out = dirty ? await save() : song;
    if (out && (await op.projectSong(out, target))) nav("/operator");
  };

  const remove = async () => {
    try {
      await host.deleteSong(song.id);
      settled();
      await op.reloadLibrary();
      nav("/operator/songs", { replace: true });
    } catch (e) {
      toasts.error(e);
    }
  };

  const transpose = (n: number) =>
    edit({
      ...song,
      key: transposeKey(song.key, n),
      sections: song.sections.map((s) => ({ ...s, lyrics: transposeText(s.lyrics, n, n < 0) })),
    });

  return (
    <div
      className="editor"
      onKeyDown={(e) => {
        const mod = e.ctrlKey || e.metaKey;
        if (!mod || e.altKey) return;
        const k = e.key.toLowerCase();
        if (k === "z") {
          e.preventDefault();
          if (e.shiftKey) h.redo();
          else h.undo();
        } else if (k === "y") {
          e.preventDefault();
          h.redo();
        } else if (k === "s") {
          e.preventDefault();
          void save();
        }
      }}
    >
      <header className="editor__bar">
        <h1 className="hs-sr-only">
          {isNew ? t("songs.newSong") : song.title || t("songs.untitled")}
        </h1>
        <input
          className="editor__title"
          aria-label={t("songs.title")}
          placeholder={t("songs.titlePlaceholder")}
          autoFocus={isNew}
          value={song.title}
          onChange={(e) => edit(patchSong(song, { title: e.target.value }), "title")}
        />
        <div className="editor__actions">
          <IconButton
            variant="ghost"
            aria-label={t("common.undo")}
            title={t("common.undo")}
            disabled={!h.canUndo}
            onClick={() => h.undo()}
          >
            <IconUndo />
          </IconButton>
          <IconButton
            variant="ghost"
            aria-label={t("common.redo")}
            title={t("common.redo")}
            disabled={!h.canRedo}
            onClick={() => h.redo()}
          >
            <IconRedo />
          </IconButton>
          <Button
            variant="ghost"
            icon={<IconSplit />}
            aria-label={t("songs.splitText")}
            title={t("songs.splitText")}
            onClick={() => setDialog("split")}
          >
            <span className="btn-text">{t("songs.splitShort")}</span>
          </Button>
          {!isNew && (
            <IconButton
              variant="ghost"
              aria-label={t("songs.deleteTitle")}
              title={t("songs.deleteTitle")}
              onClick={() => setDialog("delete")}
            >
              <IconTrash />
            </IconButton>
          )}
          <Button
            icon={<IconCheck />}
            variant={isNew ? "primary" : "secondary"}
            disabled={!dirty || saving}
            onClick={() => void save()}
          >
            {dirty ? t("common.save") : t("songs.upToDate")}
          </Button>
          {!isNew && (
            <Button
              className="editor__project"
              icon={<IconPlay />}
              variant="primary"
              disabled={saving || total === 0}
              title={t("songs.projectHint")}
              // With people reading something else, one press is not enough.
              onClick={() => (live ? setDialog("project") : void project("live"))}
            >
              {t("songs.project")}
            </Button>
          )}
        </div>
      </header>

      <div className="facts">
        <div className="fact fact--key" role="group" aria-label={t("songs.key")}>
          <span aria-hidden="true">{t("songs.key")}</span>
          <div className="stepper">
            <IconButton
              variant="ghost"
              aria-label={t("songs.transposeDown")}
              title={t("songs.transposeDown")}
              onClick={() => transpose(-1)}
            >
              <IconMinus />
            </IconButton>
            <input
              className="num"
              aria-label={t("songs.key")}
              placeholder="—"
              value={song.key ?? ""}
              onChange={(e) => edit(patchSong(song, { key: e.target.value || null }), "key")}
            />
            <IconButton
              variant="ghost"
              aria-label={t("songs.transposeUp")}
              title={t("songs.transposeUp")}
              onClick={() => transpose(1)}
            >
              <IconPlus />
            </IconButton>
          </div>
        </div>
        <Fact
          label={t("songs.author")}
          placeholder={t("songs.addFact")}
          value={song.author ?? ""}
          onChange={(v) => edit(patchSong(song, { author: v || null }), "author")}
        />
        <Fact
          label={t("songs.copyright")}
          placeholder={t("songs.addFact")}
          value={song.copyright ?? ""}
          onChange={(v) => edit(patchSong(song, { copyright: v || null }), "copyright")}
        />
        <Fact
          label={t("songs.ccli")}
          placeholder={t("songs.addFact")}
          value={song.ccli ?? ""}
          onChange={(v) => edit(patchSong(song, { ccli: v || null }), "ccli")}
        />
        <label className="fact">
          <span>{t("songs.theme")}</span>
          <Select
            className="hs-select--sm hs-select--plain"
            value={song.themeId ?? ""}
            onChange={(e) => edit(patchSong(song, { themeId: e.target.value || null }))}
          >
            <option value="">{t("songs.themeDefault")}</option>
            {op.themes.map((th) => (
              <option key={th.id} value={th.id}>
                {th.name}
              </option>
            ))}
          </Select>
        </label>
      </div>

      <section className="arrange" aria-label={t("songs.arrangement")}>
        <div className="arrange__head">
          <ArrangementTabs
            song={song}
            current={arrangement?.id ?? null}
            onPick={setArrId}
            onEdit={(s) => edit(s)}
          />
          <span className="arrange__hint">
            {arrangement ? t("songs.arrangementHint") : t("songs.noArrangement")} ·{" "}
            {t("songs.slideCount", { count: total })}
          </span>
        </div>
        {blocks.length === 0 && <p className="arrange__empty">{t("songs.emptyArrangement")}</p>}
        <SongRibbon
          song={song}
          arrangementId={arrangement?.id ?? null}
          blocks={blocks}
          codes={codes}
          theme={theme}
          selected={at}
          onSelect={(i) => setOpen((o) => ({ id: blocks[i]?.section.id ?? o.id, at: i }))}
          onEdit={(s) => edit(s)}
        />
        {unused.length > 0 && (
          <div className="arrange__unused">
            <span>{t("songs.unused")}</span>
            {unused.map((s) => (
              <button
                key={s.id}
                type="button"
                className="unused"
                data-section={codes.get(s.id)?.[0]}
                aria-pressed={s.id === section?.id}
                onClick={() => setOpen({ id: s.id, at: -1 })}
              >
                <span className="sec-code">{codes.get(s.id)}</span>
                {s.label}
              </button>
            ))}
          </div>
        )}
      </section>

      {section && (
        <div className="work">
          <section className="work__text" aria-label={section.label}>
            <div className="work__head" data-section={codes.get(section.id)?.[0]}>
              <span className="sec-tag num">{codes.get(section.id)}</span>
              <input
                className="work__name"
                aria-label={t("songs.sectionLabel")}
                value={section.label}
                size={Math.min(20, Math.max(5, section.label.length))}
                onChange={(e) =>
                  edit(
                    updateSection(song, section.id, { label: e.target.value }),
                    `l-${section.id}`,
                  )
                }
              />
              <Select
                className="hs-select--sm hs-select--plain"
                aria-label={t("songs.sectionKind")}
                value={section.kind}
                onChange={(e) =>
                  edit(updateSection(song, section.id, { kind: e.target.value as Section["kind"] }))
                }
              >
                {SECTION_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`songs.kinds.${k}`)}
                  </option>
                ))}
              </Select>
              {times > 1 && (
                <span className="muted" title={t("songs.usedTimes", { count: times })}>
                  {t("songs.usedTimes", { count: times })}
                </span>
              )}
              {times === 0 && arrangement && (
                <Button
                  variant="soft"
                  size="sm"
                  icon={<IconPlus />}
                  onClick={() => {
                    edit(
                      updateArrangement(song, arrangement.id, { sequence: [...order, section.id] }),
                    );
                    setOpen({ id: section.id, at: order.length });
                  }}
                >
                  {t("songs.addToArrangement")}
                </Button>
              )}
              <span className="work__tools">
                <IconButton
                  variant="ghost"
                  aria-label={t("songs.sectionDup", { label: section.label })}
                  title={t("songs.sectionDup", { label: section.label })}
                  onClick={() => {
                    const next = duplicateSection(song, section.id);
                    const i = song.sections.findIndex((x) => x.id === section.id);
                    edit(next);
                    setOpen({ id: next.sections[i + 1]!.id, at: -1 });
                  }}
                >
                  <IconCopy />
                </IconButton>
                <IconButton
                  variant="ghost"
                  aria-label={t("songs.sectionRemove", { label: section.label })}
                  title={t("songs.sectionRemove", { label: section.label })}
                  disabled={song.sections.length <= 1}
                  onClick={() => {
                    edit(removeSection(song, section.id));
                    setOpen({ id: null, at: 0 });
                  }}
                >
                  <IconTrash />
                </IconButton>
              </span>
            </div>
            <LyricsField
              key={section.id}
              label={t("songs.lyricsOf", { label: section.label })}
              value={section.lyrics}
              onChange={(lyrics) =>
                edit(updateSection(song, section.id, { lyrics }), `ly-${section.id}`)
              }
            />
            <p className="work__hint">{t("songs.breakHint")}</p>
            <div className="work__new" role="group" aria-label={t("songs.newSection")}>
              <span className="muted">{t("songs.newSection")}</span>
              {SECTION_KINDS.slice(0, 4).map((k) => (
                <Button
                  key={k}
                  variant="soft"
                  size="sm"
                  icon={<IconPlus />}
                  aria-label={t("songs.newSectionOf", { kind: t(`songs.kinds.${k}`) })}
                  onClick={() => {
                    const r = addSection(song, k, arrangement?.id ?? null);
                    edit(r.song);
                    setOpen({
                      id: r.section.id,
                      at: orderOf(r.song, arrangement?.id ?? null).length - 1,
                    });
                  }}
                >
                  {t(`songs.kinds.${k}`)}
                </Button>
              ))}
            </div>
          </section>

          <section className="work__preview" aria-labelledby="prev-h">
            <h2 id="prev-h">{t("songs.preview")}</h2>
            <ul>
              {slides.map((s, i) => (
                <li key={s.id} className="preview-tile__screen">
                  <SlideView
                    slide={
                      closes && i === slides.length - 1 && song.copyright
                        ? { ...s, footer: song.copyright }
                        : s
                    }
                    theme={theme}
                  />
                </li>
              ))}
            </ul>
            {slides.length === 0 && <p className="muted">{t("songs.previewEmpty")}</p>}
          </section>
        </div>
      )}

      {dialog === "delete" && (
        <Modal
          title={t("songs.deleteTitle")}
          closeLabel={t("common.close")}
          onClose={() => setDialog(null)}
          footer={
            <>
              <Button onClick={() => setDialog(null)}>{t("common.cancel")}</Button>
              <Button variant="danger" onClick={() => void remove()}>
                {t("common.delete")}
              </Button>
            </>
          }
        >
          <p>{t("songs.deleteBody", { title: song.title })}</p>
        </Modal>
      )}
      {dialog === "project" && (
        <Modal
          title={t("songs.projectTitle")}
          width={480}
          align="center"
          closeLabel={t("common.close")}
          onClose={() => setDialog(null)}
          footer={
            <>
              <Button data-autofocus onClick={() => setDialog(null)}>
                {t("common.cancel")}
              </Button>
              <Button onClick={() => void project("preview")}>{t("songs.projectPrepare")}</Button>
              <Button variant="primary" icon={<IconPlay />} onClick={() => void project("live")}>
                {t("songs.project")}
              </Button>
            </>
          }
        >
          <p className="confirm__text">
            {t("songs.projectNow", { now: onScreen, title: song.title })}
          </p>
        </Modal>
      )}
      {dialog === "split" && (
        <SplitDialog
          onClose={() => setDialog(null)}
          onApply={(text) => {
            const r = suggestSections(text);
            if (r.sections.length === 0) return setDialog(null);
            const arrangements = song.arrangements.length
              ? song.arrangements.map((a, i) => (i === 0 ? { ...a, sequence: r.sequence } : a))
              : [{ id: `arr-${Date.now().toString(36)}`, name: "Original", sequence: r.sequence }];
            edit({ ...song, sections: r.sections, arrangements });
            setArrId(arrangements[0]!.id);
            setOpen({ id: null, at: 0 });
            setDialog(null);
          }}
        />
      )}
    </div>
  );
}
