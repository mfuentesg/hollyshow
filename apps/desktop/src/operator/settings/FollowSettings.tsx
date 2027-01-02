import type {
  CatalogReview,
  FollowState,
  FollowStatus,
  SectionLink,
  Song,
  SongSummary,
} from "@hollyshow/protocol";
import {
  Button,
  Field,
  IconCheck,
  IconClose,
  IconPause,
  IconPlay,
  IconQrCode,
  IconWave,
  Notice,
  Select,
} from "@hollyshow/ui";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useApi } from "../../api/context";
import { useRemote } from "../remote/RemoteContext";

const POLL_MS = 1000;
/** The library review reads every song, so it is asked for less often than the status. */
const REVIEW_MS = 5000;
/** How early a part's lyrics may show, and each option's label. */
const LEADS = [
  [0, "off"],
  [500, "s05"],
  [1000, "s1"],
  [1500, "s15"],
  [2000, "s2"],
  [3000, "s3"],
] as const;

/** `<select>` value of a link: `id:<section>`, `hold`, `clear` or "" (not linked). */
function toValue(link: SectionLink | undefined): string {
  if (!link) return "";
  return link.kind === "section" ? `id:${link.id}` : link.kind;
}

function fromValue(value: string): SectionLink | null {
  if (value === "hold" || value === "clear") return { kind: value };
  return value.startsWith("id:") ? { kind: "section", id: value.slice(3) } : null;
}

/** Following Holly Tracks: what it is playing, and which lyrics each of its sections shows. */
export function FollowSettings() {
  const { t } = useTranslation();
  const api = useApi();
  const { openPanel } = useRemote();
  const [status, setStatus] = useState<FollowStatus | null>(null);
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [song, setSong] = useState<Song | null>(null);
  // What the operator changed and has not saved; dropped when the player changes song.
  const [draft, setDraft] = useState<{
    of: string;
    songId: string | null;
    sections: Record<string, string>;
  }>({ of: "", songId: null, sections: {} });
  const [error, setError] = useState(false);
  const [review, setReview] = useState<{ total: number; songs: CatalogReview[] } | null>(null);

  const trackId = status?.playback?.songId ?? "";
  const edits = draft.of === trackId ? draft : { of: trackId, songId: null, sections: {} };
  const songId = edits.songId ?? status?.link?.songId ?? status?.suggestedSong ?? null;

  const refresh = useCallback(async () => {
    try {
      const r = await api.query({ kind: "getFollow", songId: draft.songId });
      setStatus(r.status);
    } catch {
      setError(true);
    }
  }, [api, draft.songId]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const read = () =>
      void api
        .query({ kind: "getFollowCatalog" })
        .then((r) => setReview({ total: r.total, songs: r.songs }))
        .catch(() => setError(true));
    read();
    const timer = setInterval(read, REVIEW_MS);
    return () => clearInterval(timer);
  }, [api]);

  useEffect(() => {
    void api
      .query({ kind: "searchSongs", text: "", limit: 1000 })
      .then((r) => setSongs(r.items))
      .catch(() => setError(true));
  }, [api]);

  useEffect(() => {
    if (!songId) {
      setSong(null);
      return;
    }
    void api
      .query({ kind: "getSong", id: songId })
      .then((r) => setSong(r.song))
      .catch(() => setError(true));
  }, [api, songId]);

  const send = async (cmd: Parameters<typeof api.dispatch>[0]) => {
    const ack = await api.dispatch(cmd);
    setError(!ack.ok);
    await refresh();
    return ack.ok;
  };
  const setState = (state: FollowState) => void send({ kind: "setFollow", state });

  if (!status) return null;
  const playback = status.playback;
  const sections = [...new Map(playback?.sections.map((s) => [s.sectionId, s])).values()];
  // A saved link only applies to the song it was saved for.
  const saved = status.link && status.link.songId === songId ? status.link.sections : undefined;
  const valueOf = (id: string) => {
    const edited = edits.sections[id];
    if (edited !== undefined) return edited;
    if (saved) return toValue(saved[id]);
    const suggested = status.suggestedSections[id];
    return suggested ? `id:${suggested}` : "";
  };

  const save = async () => {
    if (!playback || !songId) return;
    const links: Record<string, SectionLink> = {};
    for (const s of sections) {
      const link = fromValue(valueOf(s.sectionId));
      if (link) links[s.sectionId] = link;
    }
    const ok = await send({
      kind: "saveSongLink",
      link: { tracksSongId: playback.songId, songId, sections: links },
    });
    if (ok) setDraft({ of: trackId, songId: null, sections: {} });
  };

  return (
    <div className="settings-page">
      <header>
        <h1>{t("settings.follow.title")}</h1>
        <p>{t("settings.follow.intro")}</p>
      </header>

      <section className="card" aria-label={t("settings.follow.status")}>
        <div className="follow-state">
          <span className={`remote-tile${status.connected ? " is-linked" : ""}`} aria-hidden="true">
            <IconWave size={15} />
          </span>
          <p role="status">
            <strong>
              {t(status.connected ? "settings.follow.connected" : "settings.follow.disconnected")}
            </strong>
            <span className="muted"> · {t(`settings.follow.states.${status.state}`)}</span>
          </p>
        </div>
        {status.connected && playback?.songId && playback.phase !== "playing" && (
          <p className="muted">{t(`settings.follow.phases.${playback.phase}`)}</p>
        )}
        {status.problem && (
          <Notice tone="warn" title={t(`settings.follow.problems.${status.problem}`)} />
        )}
        {error && (
          <Notice tone="error" title={t("settings.follow.error")}>
            {t("alerts.generic.detail")}
          </Notice>
        )}
        <Field label={t("settings.follow.lead")} hint={t("settings.follow.leadHint")}>
          {(id, describedBy) => (
            <Select
              id={id}
              aria-describedby={describedBy}
              value={status.leadMs}
              onChange={(e) => void send({ kind: "setFollowLead", ms: Number(e.target.value) })}
            >
              {LEADS.map(([ms, label]) => (
                <option key={ms} value={ms}>
                  {t(`settings.follow.leads.${label}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="settings-actions">
          {!status.connected && (
            <Button icon={<IconQrCode />} onClick={() => openPanel("tracks")}>
              {t("connectTracks.title")}
            </Button>
          )}
          {status.state !== "following" && (
            <Button icon={<IconPlay />} variant="primary" onClick={() => setState("following")}>
              {t(status.state === "held" ? "settings.follow.resume" : "settings.follow.follow")}
            </Button>
          )}
          {status.state === "following" && (
            <Button icon={<IconPause />} onClick={() => setState("held")}>
              {t("settings.follow.hold")}
            </Button>
          )}
          {status.marked && playback?.songId && (
            <Button
              icon={<IconClose />}
              onClick={() =>
                void send({ kind: "forgetFollowMarks", tracksSongId: playback.songId })
              }
            >
              {t("settings.follow.forgetMarks")}
            </Button>
          )}
          {status.state !== "off" && (
            <Button icon={<IconClose />} variant="danger" onClick={() => setState("off")}>
              {t("settings.follow.off")}
            </Button>
          )}
        </div>
      </section>

      {playback && playback.songId && (
        <form
          className="card"
          onSubmit={(ev) => {
            ev.preventDefault();
            void save();
          }}
        >
          <h2 className="card__title">
            {playback.title}
            {playback.artist ? ` · ${playback.artist}` : ""}
          </h2>
          <Field label={t("settings.follow.song")}>
            {(id) => (
              <Select
                id={id}
                value={songId ?? ""}
                onChange={(e) =>
                  setDraft({ of: trackId, songId: e.target.value || null, sections: {} })
                }
              >
                <option value="">{t("settings.follow.chooseSong")}</option>
                {songs.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.author ? `${s.title} · ${s.author}` : s.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {song &&
            sections.map((s) => (
              <Field key={s.sectionId} label={s.name} className="link-row">
                {(id) => (
                  <Select
                    id={id}
                    value={valueOf(s.sectionId)}
                    onChange={(e) =>
                      setDraft({
                        ...edits,
                        sections: { ...edits.sections, [s.sectionId]: e.target.value },
                      })
                    }
                  >
                    <option value="">{t("settings.follow.unlinked")}</option>
                    {song.sections.map((x) => (
                      <option key={x.id} value={`id:${x.id}`}>
                        {x.label}
                      </option>
                    ))}
                    <option value="hold">{t("settings.follow.keep")}</option>
                    <option value="clear">{t("settings.follow.clear")}</option>
                  </Select>
                )}
              </Field>
            ))}
          <div className="settings-actions">
            <Button icon={<IconCheck />} type="submit" variant="primary" disabled={!song}>
              {t("settings.follow.save")}
            </Button>
          </div>
        </form>
      )}

      {review && review.songs.length > 0 && (
        <section className="card" aria-labelledby="follow-review">
          <h2 className="card__title" id="follow-review">
            {t("settings.follow.catalog.title")}
          </h2>
          <p className="muted">
            {t("settings.follow.catalog.summary", {
              count: review.songs.length,
              total: review.total,
            })}
          </p>
          <ul className="follow-review">
            {review.songs.map((s) => (
              <li key={s.tracksSongId}>
                <strong>{s.title}</strong>
                <span className="muted">
                  {s.songId
                    ? t("settings.follow.catalog.parts", { parts: s.parts.join(", ") })
                    : t("settings.follow.catalog.missing")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
