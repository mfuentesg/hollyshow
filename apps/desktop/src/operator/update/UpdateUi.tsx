import {
  Button,
  Field,
  IconDownload,
  IconSync,
  Modal,
  Notice,
  Select,
  SwitchRow,
} from "@hollyshow/ui";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "../ExternalLink";
import { Markdown } from "./markdown";
import { UPDATE_NS } from "./i18n";
import { percent, releaseOf, releaseUrl } from "./state";
import { useUpdate } from "./UpdateContext";
import type { UpdateChannel } from "./types";

/** Discreet mark in the top bar: download progress, "ready" or "installs on exit". Renders nothing otherwise. */
export function UpdateIndicator() {
  const { t } = useTranslation(UPDATE_NS);
  const { state, busy, bannerDismissed, openNotes } = useUpdate();
  if (state.state === "checking") {
    return <span className="upd-mark">{t("checking")}</span>;
  }
  if (state.state === "downloading") {
    const pct = percent(state.downloaded, state.total);
    return (
      <span className="upd-mark">
        {pct === null
          ? t("downloading", { version: state.version })
          : t("downloadingPercent", { version: state.version, percent: pct })}
        <progress
          className="upd-progress"
          aria-label={t("progressLabel")}
          max={100}
          value={pct ?? undefined}
        />
      </span>
    );
  }
  // While the strip says it, the bar does not say it again: there is no room for both.
  if (state.state === "ready" && bannerDismissed) {
    return (
      <button type="button" className="upd-mark upd-mark--link" onClick={openNotes}>
        {busy ? `${t("installOnExit")} · ${state.version}` : t("ready", { version: state.version })}
      </button>
    );
  }
  return null;
}

/** Non-intrusive notice once an update is downloaded. */
export function UpdateBanner() {
  const { t } = useTranslation(UPDATE_NS);
  const { state, busy, bannerDismissed, installNow, openNotes, dismissBanner } = useUpdate();
  if (state.state !== "ready" || bannerDismissed) return null;
  return (
    <div className="upd-banner" role="status" aria-label={t("banner")}>
      <span className="upd-banner__text">
        <strong>{t("ready", { version: state.version })}</strong>
        {busy && (
          <>
            {" · "}
            <span title={t("installOnExitHint")}>{t("installOnExit")}</span>
          </>
        )}
      </span>
      {!busy && (
        <Button variant="primary" size="sm" onClick={() => void installNow()}>
          {t("restart")}
        </Button>
      )}
      <Button size="sm" onClick={openNotes}>
        {t("notes")}
      </Button>
      <Button variant="ghost" size="sm" onClick={dismissBanner}>
        {t("later")}
      </Button>
    </div>
  );
}

/** Release notes of the pending version (Markdown rendered without raw HTML). */
export function ReleaseNotesModal() {
  const { t, i18n } = useTranslation(UPDATE_NS);
  const { state, notesOpen, closeNotes, busy, installNow } = useUpdate();
  const rel = releaseOf(state);
  if (!notesOpen || !rel) return null;
  const date =
    rel.date !== null
      ? new Date(rel.date).toLocaleDateString(i18n.language, { dateStyle: "long" })
      : null;
  return (
    <Modal
      title={t("notesTitle", { version: rel.version })}
      onClose={closeNotes}
      closeLabel={t("close")}
      width={640}
      footer={
        <>
          <span className="upd-release-link">
            <ExternalLink href={releaseUrl(rel.version)}>{t("viewOnGithub")}</ExternalLink>
          </span>
          {state.state === "ready" && !busy && (
            <Button
              variant="primary"
              onClick={() => {
                closeNotes();
                void installNow();
              }}
            >
              {t("restart")}
            </Button>
          )}
          <Button onClick={closeNotes}>{t("close")}</Button>
        </>
      }
    >
      {date && <p className="muted">{t("notesDate", { date })}</p>}
      {rel.notes.trim() ? (
        <Markdown source={rel.notes} className="md upd-notes" />
      ) : (
        <p className="muted">{t("notesEmpty")}</p>
      )}
    </Modal>
  );
}

/** Mount once inside `UpdateProvider`, e.g. next to the top bar. */
export function UpdateOverlay() {
  return (
    <>
      <UpdateBanner />
      <ReleaseNotesModal />
    </>
  );
}

/** "Ajustes → Actualizaciones": automatic check, automatic download, channel and manual check. */
export function UpdateSettings() {
  const { t } = useTranslation(UPDATE_NS);
  const { settings, saveSettings, checkNow, currentVersion, state, downloadNow } = useUpdate();
  const checking = state.state === "checking" || state.state === "downloading";
  return (
    <div className="settings-page">
      <header>
        <h1>{t("title")}</h1>
        <p>{t("intro")}</p>
      </header>
      <section className="card">
        <div className="settings-actions">
          <strong className="grow">
            {currentVersion ? t("currentVersion", { version: currentVersion }) : "HollyShow"}
          </strong>
          <Button icon={<IconSync />} busy={checking} onClick={() => void checkNow()}>
            {t("checkNow")}
          </Button>
          {state.state === "available" && (
            <Button icon={<IconDownload />} variant="primary" onClick={() => void downloadNow()}>
              {t("downloadNow")} {state.version}
            </Button>
          )}
        </div>
        {state.state === "error" && (
          <Notice tone="error" title={t("checkFailed")}>
            <p>{t("checkFailedHint")}</p>
            <p className="small">{state.message}</p>
          </Notice>
        )}
      </section>
      <section className="card">
        <div className="switches">
          <SwitchRow
            label={t("settings.autoCheck")}
            checked={settings.autoCheck}
            onChange={(autoCheck) => void saveSettings({ ...settings, autoCheck })}
          />
          <SwitchRow
            label={t("settings.autoDownload")}
            checked={settings.autoDownload}
            onChange={(autoDownload) => void saveSettings({ ...settings, autoDownload })}
          />
        </div>
        <Field
          label={t("settings.channel")}
          hint={settings.channel === "beta" ? t("settings.betaHint") : undefined}
        >
          {(id) => (
            <Select
              id={id}
              value={settings.channel}
              onChange={(e) =>
                void saveSettings({ ...settings, channel: e.target.value as UpdateChannel })
              }
            >
              <option value="stable">{t("settings.stable")}</option>
              <option value="beta">{t("settings.beta")}</option>
            </Select>
          )}
        </Field>
      </section>
    </div>
  );
}
