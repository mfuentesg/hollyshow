import type { Slide, Theme } from "@hollyshow/protocol";
import { SlideView, defaultTheme } from "@hollyshow/slide-renderer";
import {
  Button,
  IconButton,
  IconCheck,
  IconPlus,
  IconRedo,
  IconTrash,
  IconUndo,
  Modal,
  Select,
} from "@hollyshow/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHost } from "../../api/context";
import { useToasts } from "../../hooks/useToasts";
import { useHistory } from "../../lib/history";
import { uid } from "../../lib/text";
import { useOperator } from "../OperatorContext";
import { ConfirmDialog } from "../ConfirmDialog";
import { ImageSearchPanel } from "../media";
import { Ribbon, showTiles, Thumb } from "../ribbon/Ribbon";
import { useUnsaved } from "../Unsaved";
import { ThemeControls, type ThemeTab } from "./ThemeControls";

type Sample = "lyrics" | "bible";

function sampleSlide(kind: Sample, t: (k: string) => string): Slide {
  const base: Slide = {
    id: "theme-sample",
    kind: "lyrics",
    label: t("themes.sampleLabel"),
    lines: [t("themes.sampleLine1"), t("themes.sampleLine2")],
    translation: [],
    chart: [],
    bible: [],
    layout: "columns",
    media: null,
    footer: t("themes.sampleFooter"),
    themeId: null,
    sizeGroup: null,
  };
  if (kind === "lyrics") return base;
  return {
    ...base,
    kind: "bible",
    label: "Juan 3:16",
    lines: [],
    footer: "RVR1909",
    bible: [
      {
        version: "RVR1909",
        reference: "Juan 3:16",
        text: t("themes.sampleVerse"),
        copyright: "RVR1909",
      },
    ],
  };
}

function newTheme(name: string): Theme {
  return {
    ...defaultTheme,
    id: uid("theme"),
    name,
    background: { ...defaultTheme.background } as Theme["background"],
  };
}

/** Themes: how the open one looks, large, with what it is made of beside it, and under them every
    theme as a ribbon. */
export function ThemesPage() {
  const { t } = useTranslation();
  const host = useHost();
  const op = useOperator();
  const toasts = useToasts();
  const h = useHistory<Theme>(op.themes[0] ?? defaultTheme);
  const [saved, setSaved] = useState<Theme>(h.value);
  const [sample, setSample] = useState<Sample>("lyrics");
  const [tab, setTab] = useState<ThemeTab>("background");
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const theme = h.value;
  const dirty = JSON.stringify(theme) !== JSON.stringify(saved);

  const load = (th: Theme) => {
    h.reset(th);
    setSaved(th);
  };
  // First load once the library arrives.
  useEffect(() => {
    // A theme that was never saved is not in the library: it is not replaced.
    if (saved.id && !op.themes.some((x) => x.id === h.value.id) && op.themes[0]) load(op.themes[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [op.themes]);

  const edit = (patch: Partial<Theme>, key?: string) => h.set({ ...theme, ...patch }, key);
  const save = async (): Promise<boolean> => {
    try {
      const out = await host.saveTheme({
        ...theme,
        name: theme.name.trim() || t("themes.untitled"),
      });
      load(out);
      await op.reloadLibrary();
      toasts.push(t("themes.savedToast", { name: out.name }), "success");
      return true;
    } catch (e) {
      toasts.error(e);
      return false;
    }
  };

  const { leave } = useUnsaved(dirty && h.canUndo, save);

  const remove = async () => {
    try {
      await host.deleteTheme(theme.id);
      await op.reloadLibrary();
      load(op.themes.find((x) => x.id !== theme.id) ?? defaultTheme);
    } catch (e) {
      toasts.error(e);
    }
  };

  // The open one as it is being edited, and a new one before it is saved.
  const stored = op.themes.some((x) => x.id === theme.id);
  const all = stored
    ? op.themes.map((x) => (x.id === theme.id ? theme : x))
    : [...op.themes, ...(saved.id === "" ? [theme] : [])];
  const slide = useMemo(() => sampleSlide(sample, t), [sample, t]);
  const track = useRef<HTMLUListElement>(null);
  const at = all.findIndex((x) => x.id === theme.id);
  useEffect(() => {
    if (track.current && at >= 0) showTiles(track.current, at, at);
  }, [at]);
  const m = theme.margins;

  return (
    <div className="themes-page">
      <main className="theme-editor" aria-label={t("themes.editor")}>
        <header className="editor__bar">
          <h1 className="hs-sr-only">{theme.name || t("themes.untitled")}</h1>
          <input
            className="editor__title"
            aria-label={t("themes.name")}
            placeholder={t("themes.untitled")}
            value={theme.name}
            onChange={(e) => edit({ name: e.target.value }, "name")}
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
            <IconButton
              variant="ghost"
              aria-label={t("themes.deleteTitle")}
              title={t("themes.deleteTitle")}
              disabled={!stored || theme.id === defaultTheme.id}
              onClick={() => setDeleting(true)}
            >
              <IconTrash />
            </IconButton>
            <Button
              icon={<IconCheck />}
              variant={dirty ? "primary" : "secondary"}
              disabled={!dirty}
              onClick={() => void save()}
            >
              {t(dirty ? "common.save" : "themes.upToDate")}
            </Button>
          </div>
        </header>

        <section className="theme-look" aria-label={t("themes.livePreview")}>
          <div className="monitor monitor--look">
            <div className="monitor__head">
              <span className="monitor__cue">{t("themes.livePreview")}</span>
              <label className="pick pick--bare">
                <Select
                  className="hs-select--sm"
                  aria-label={t("themes.sample")}
                  value={sample}
                  onChange={(e) => setSample(e.target.value as Sample)}
                >
                  <option value="lyrics">{t("themes.sampleLyrics")}</option>
                  <option value="bible">{t("themes.sampleBible")}</option>
                </Select>
              </label>
            </div>
            <div className="monitor__screen" data-testid="theme-preview">
              <SlideView slide={slide} theme={theme} />
              {tab === "margins" && (
                <span
                  className="theme-look__safe"
                  aria-hidden="true"
                  style={{
                    top: `${m.top}%`,
                    right: `${m.right}%`,
                    bottom: `${m.bottom}%`,
                    left: `${m.left}%`,
                  }}
                />
              )}
            </div>
          </div>
        </section>
        <ThemeControls
          theme={theme}
          tab={tab}
          onTab={setTab}
          onEdit={edit}
          onPickImage={() => setPicking(true)}
        />
      </main>

      <section className="ribbon" aria-label={t("themes.library")}>
        <div className="ribbon__head">
          <strong className="ribbon__title">{t("themes.title")}</strong>
          <p className="ribbon__hint">{t("themes.howTo")}</p>
          <div className="ribbon__tools">
            <Button
              variant="soft"
              icon={<IconPlus />}
              onClick={() =>
                leave(() => {
                  const th = newTheme(t("themes.newName"));
                  h.reset(th);
                  setSaved({ ...th, id: "" });
                })
              }
            >
              {t("themes.new")}
            </Button>
          </div>
        </div>
        <Ribbon
          label={t("themes.library")}
          slides={all.length}
          blocks={all.length}
          trackRef={track}
        >
          {all.map((th) => (
            <li key={th.id} className={`blk blk--theme${th.id === theme.id ? " is-on" : ""}`}>
              <button
                type="button"
                data-slide-tile
                className="blk__pick"
                aria-current={th.id === theme.id ? "true" : undefined}
                onClick={() => th.id !== theme.id && leave(() => load(th))}
              >
                <span className="blk__name">
                  <span>{th.name || t("themes.untitled")}</span>
                </span>
                <span aria-hidden="true">
                  <Thumb slide={slide} theme={th} />
                </span>
              </button>
            </li>
          ))}
        </Ribbon>
      </section>

      {deleting && (
        <ConfirmDialog
          title={t("themes.deleteTitle")}
          detail={t("themes.deleteBody", { name: theme.name || t("themes.untitled") })}
          confirm={t("common.delete")}
          onConfirm={() => void remove()}
          onClose={() => setDeleting(false)}
        />
      )}
      {picking && (
        <Modal
          title={t("themes.pickImageTitle")}
          closeLabel={t("common.close")}
          onClose={() => setPicking(false)}
          width={880}
        >
          <ImageSearchPanel
            onUseAsBackground={(item) => {
              edit({
                background: { kind: "image", mediaId: item.id, blurPx: 0, kenBurns: false },
              });
              setPicking(false);
              setTab("background");
            }}
          />
        </Modal>
      )}
    </div>
  );
}
