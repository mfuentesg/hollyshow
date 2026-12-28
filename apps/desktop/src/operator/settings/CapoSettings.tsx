import { Button, Field, IconCloud, IconExit, IconMusic, Notice, TextInput } from "@hollyshow/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useCapo } from "../capo/CapoContext";
import { CapoIssues, useSyncSummary } from "../capo/CapoReport";

function formatWhen(iso: string, lang: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(lang);
}

/** Capo connection: URL + access token, connect and disconnect (syncing lives on the songs screen). The token is never shown back. */
export function CapoSettings() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const { config, busy, report, failure, refresh, connect, disconnect } = useCapo();
  const summary = useSyncSummary();
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  useEffect(() => void refresh(), [refresh]);
  const connected = config?.connected ?? false;

  return (
    <div className="settings-page">
      <header>
        <h1>{t("settings.capo.title")}</h1>
        <p>{t("settings.capo.intro")}</p>
      </header>

      {config && !connected && (
        <form
          className="card"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (url.trim() && token.trim() && !busy) {
              // Only after success: a failed attempt keeps what was pasted.
              void connect(url.trim(), token.trim()).then((ok) => ok && setToken(""));
            }
          }}
        >
          <Field label={t("settings.capo.url")} hint={t("settings.capo.urlHint")}>
            {(id) => (
              <TextInput
                id={id}
                type="url"
                value={url}
                disabled={busy}
                placeholder="https://"
                onChange={(e) => setUrl(e.target.value)}
              />
            )}
          </Field>
          <Field label={t("settings.capo.token")} hint={t("settings.capo.tokenHint")}>
            {(id) => (
              <TextInput
                id={id}
                type="password"
                autoComplete="off"
                value={token}
                disabled={busy}
                onChange={(e) => setToken(e.target.value)}
              />
            )}
          </Field>
          <div className="settings-actions">
            <Button
              icon={<IconCloud />}
              type="submit"
              variant="primary"
              busy={busy}
              disabled={!url.trim() || !token.trim()}
            >
              {busy ? t("settings.capo.syncing") : t("settings.capo.connect")}
            </Button>
          </div>
        </form>
      )}

      {config && connected && (
        <section className="card" aria-labelledby="capo-h">
          <h2 id="capo-h" className="card__title">
            {t("settings.capo.connected")}
          </h2>
          <span className="num strong">{config.url}</span>
          <span className="muted small">
            {config.lastSync
              ? t("settings.capo.lastSync", { time: formatWhen(config.lastSync, i18n.language) })
              : t("settings.capo.neverSynced")}
          </span>
          <p className="muted">{t("settings.capo.whereToSync")}</p>
          <div className="settings-actions">
            <Button icon={<IconMusic />} onClick={() => nav("/operator/songs")}>
              {t("settings.capo.goSongs")}
            </Button>
            <Button
              icon={<IconExit />}
              variant="danger"
              disabled={busy}
              onClick={() => void disconnect()}
            >
              {t("settings.capo.disconnect")}
            </Button>
          </div>
        </section>
      )}

      {failure && (
        <Notice
          tone="error"
          title={t(connected ? "alerts.capo.syncFailed" : "alerts.capo.connectFailed")}
        >
          {t(failure.key)}
        </Notice>
      )}

      {report && (
        <section className="card" aria-label={t("settings.capo.resultTitle")}>
          <Notice tone="success" title={summary(report)} />
          <CapoIssues report={report} />
        </section>
      )}
    </div>
  );
}
