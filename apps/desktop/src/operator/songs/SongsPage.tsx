import type { Song, SongSummary } from "@hollyshow/protocol";
import {
  Button,
  EmptyState,
  IconDownload,
  IconMusic,
  IconPlus,
  IconSearch,
  IconWarning,
  Modal,
} from "@hollyshow/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { NavLink, useNavigate, useParams } from "react-router-dom";
import { useApi } from "../../api/context";
import { useToasts } from "../../hooks/useToasts";
import { emptySong } from "../../lib/songText";
import { useCapo } from "../capo/CapoContext";
import { CapoIssues } from "../capo/CapoReport";
import { CapoSync } from "../capo/CapoSync";
import { useOperator } from "../OperatorContext";
import { ImportDialog } from "./ImportDialog";
import { SongEditor } from "./SongEditor";

/** Song library (accent-insensitive search) next to the editor. */
export function SongsPage() {
  const { t } = useTranslation();
  const api = useApi();
  const nav = useNavigate();
  const op = useOperator();
  const toasts = useToasts();
  const { synced, report } = useCapo();
  const dirty = useRef(false);
  const setDirty = useCallback((d: boolean) => {
    dirty.current = d;
  }, []);
  const seen = useRef(synced);
  const { id } = useParams();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SongSummary[] | null>(null);
  const [song, setSong] = useState<Song | null>(null);
  const [importing, setImporting] = useState(false);
  const [issues, setIssues] = useState(false);
  const isNew = id === "new";

  useEffect(() => {
    if (!q.trim()) {
      setResults(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      void api
        .query({ kind: "searchSongs", text: q, limit: 200 })
        .then((r) => alive && setResults(r.items));
    }, 120);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [api, q, synced]);

  useEffect(() => {
    setSong(null);
    if (!id) return;
    if (isNew) {
      setSong(emptySong(""));
      return;
    }
    let alive = true;
    void api.query({ kind: "getSong", id }).then((r) => alive && setSong(r.song));
    return () => {
      alive = false;
    };
  }, [api, id, isNew]);

  // A sync may have corrected the open song: show it, but never over unsaved edits.
  useEffect(() => {
    if (seen.current === synced) return;
    seen.current = synced;
    if (!song?.id || isNew) return;
    let alive = true;
    void api.query({ kind: "getSong", id: song.id }).then((r) => {
      if (!alive || !r.song || r.song.updatedAt === song.updatedAt) return;
      if (dirty.current)
        toasts.push(t("songs.sync.openChanged"), "warning", {
          detail: t("songs.sync.openChangedDetail"),
        });
      else setSong(r.song);
    });
    return () => {
      alive = false;
    };
  }, [api, synced, song, isNew, toasts, t]);

  const list = useMemo(() => results ?? op.songs, [results, op.songs]);
  // Capo names the songs with something to fix by their title.
  const toFix = useMemo(
    () => new Map([...(report?.failed ?? []), ...(report?.warnings ?? [])]),
    [report],
  );
  const fixCount = report ? report.failed.length + report.warnings.length : 0;

  return (
    <div className="songs-page">
      <aside className="panel panel--left library" aria-label={t("songs.library")}>
        <header className="library-head">
          <h1>{t("nav.songs")}</h1>
          <Button
            variant="soft"
            size="sm"
            icon={<IconPlus />}
            aria-label={t("songs.newSong")}
            onClick={() => nav("/operator/songs/new")}
          >
            {t("songs.newShort")}
          </Button>
          <Button size="sm" onClick={() => setImporting(true)}>
            {t("songs.import")}
          </Button>
        </header>
        <CapoSync />
        <label className="searchbox">
          <IconSearch />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("songs.searchPlaceholder")}
            aria-label={t("songs.searchLabel")}
          />
        </label>
        <div className="library-count">
          <span className="muted" aria-live="polite">
            {results
              ? t("songs.results", { count: list.length })
              : t("songs.count", { count: list.length })}
          </span>
          {fixCount > 0 && (
            <button
              type="button"
              className="to-fix"
              aria-label={t("songs.sync.review", { count: fixCount })}
              onClick={() => setIssues(true)}
            >
              <IconWarning />
              {t("songs.sync.toFix", { count: fixCount })}
            </button>
          )}
        </div>
        {results && list.length === 0 ? (
          <EmptyState
            row
            icon={<IconSearch size={18} />}
            action={
              <Button size="sm" onClick={() => setQ("")}>
                {t("songs.clearSearch")}
              </Button>
            }
          >
            {t("songs.noMatch", { q })}
          </EmptyState>
        ) : (
          <ul className="song-list">
            {list.map((s) => (
              <li key={s.id}>
                <NavLink to={`/operator/songs/${encodeURIComponent(s.id)}`} className="song-row">
                  <span className="song-row__text">
                    <span className="song-row__title">{s.title}</span>
                    {(s.author || s.snippet) && (
                      <span className="song-row__sub">
                        {[s.author, s.snippet ? `…${s.snippet}…` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    )}
                  </span>
                  {toFix.has(s.title) && (
                    <span
                      className="song-row__fix"
                      role="img"
                      aria-label={t("songs.sync.toFixOne")}
                      title={toFix.get(s.title)}
                    >
                      <IconWarning />
                    </span>
                  )}
                  {s.key && <span className="song-row__key">{s.key}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
        )}
      </aside>
      <main className="song-page" aria-label={t("songs.editor")}>
        {song ? (
          <SongEditor
            key={isNew ? "new" : `${song.id}:${song.updatedAt}`}
            initial={song}
            isNew={isNew}
            onDirty={setDirty}
          />
        ) : (
          <EmptyState
            icon={id ? <span className="hs-spinner" /> : <IconMusic size={20} />}
            action={
              !id && (
                <div className="settings-actions">
                  <Button icon={<IconPlus />} onClick={() => nav("/operator/songs/new")}>
                    {t("songs.newSong")}
                  </Button>
                  <Button icon={<IconDownload />} onClick={() => setImporting(true)}>
                    {t("songs.import")}
                  </Button>
                </div>
              )
            }
          >
            {id ? t("common.loading") : t("songs.pickOne")}
          </EmptyState>
        )}
      </main>
      {issues && report && (
        <Modal
          title={t("songs.sync.issuesTitle")}
          closeLabel={t("common.close")}
          onClose={() => setIssues(false)}
        >
          <p className="muted">{t("songs.sync.issuesHint")}</p>
          <CapoIssues report={report} />
        </Modal>
      )}
      {importing && (
        <ImportDialog
          onClose={() => setImporting(false)}
          onImported={(imported) => {
            void op.reloadLibrary();
            if (imported[0]) nav(`/operator/songs/${encodeURIComponent(imported[0].id)}`);
          }}
        />
      )}
    </div>
  );
}
