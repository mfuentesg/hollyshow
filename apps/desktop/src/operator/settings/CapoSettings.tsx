import { Button, Field, IconCloud, IconExit, IconSync, Notice, TextInput } from "@hollyshow/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHost } from "../../api/context";
import type { CapoConfig, CapoSyncReport } from "../../api/host";
import { errorCode } from "../../lib/errors";

const ERROR_KEYS: Record<string, string> = {
  capo_unauthorized: "settings.capo.errors.unauthorized",
  capo_network: "settings.capo.errors.network",
  capo_protocol: "settings.capo.errors.protocol",
  capo_url: "settings.capo.errors.url",
  capo_not_connected: "settings.capo.errors.notConnected",
  locked: "alerts.locked.detail",
};

function formatWhen(iso: string, lang: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(lang);
}

/** Capo connection: URL + access token, sync now and disconnect. The token is never shown back. */
export function CapoSettings() {
  const { t, i18n } = useTranslation();
  const host = useHost();
  const [config, setConfig] = useState<CapoConfig | null>(null);
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<CapoSyncReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void host
      .capoGetConfig()
      .then(setConfig)
      .catch(() => setConfig({ url: null, connected: false, lastSync: null }));
  }, [host]);

  const run = async (fn: () => Promise<CapoSyncReport | void>) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      setReport(r ?? null);
      // Only after success: a failed attempt keeps what was pasted.
      setToken("");
      setConfig(await host.capoGetConfig());
    } catch (e) {
      const key = ERROR_KEYS[errorCode(e) ?? ""];
      setError(key ? t(key) : t("settings.capo.errors.generic"));
    } finally {
      setBusy(false);
    }
  };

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
              void run(() => host.capoConnect(url.trim(), token.trim()));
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
          <div className="settings-actions">
            <Button
              icon={<IconSync />}
              variant="primary"
              busy={busy}
              onClick={() => void run(() => host.capoSync())}
            >
              {busy ? t("settings.capo.syncing") : t("settings.capo.syncNow")}
            </Button>
            <Button
              icon={<IconExit />}
              variant="danger"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await host.capoDisconnect();
                })
              }
            >
              {t("settings.capo.disconnect")}
            </Button>
          </div>
        </section>
      )}

      {error && (
        <Notice
          tone="error"
          title={t(connected ? "alerts.capo.syncFailed" : "alerts.capo.connectFailed")}
        >
          {error}
        </Notice>
      )}

      {report && (
        <section className="card" aria-label={t("settings.capo.resultTitle")}>
          <Notice
            tone="success"
            title={t("settings.capo.summary", {
              added: report.added,
              updated: report.updated,
              skipped: report.skipped,
            })}
          />
          {report.failed.length > 0 && (
            <>
              <h2 className="card__title">
                {t("settings.capo.failedTitle", { n: report.failed.length })}
              </h2>
              <ul className="picklist">
                {report.failed.map(([title, reason]) => (
                  <li key={`${title}:${reason}`} className="picklist__row">
                    <strong>{title}</strong>
                    <span className="muted small"> · {reason}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {report.warnings.length > 0 && (
            <>
              <h2 className="card__title">
                {t("settings.capo.warningsTitle", { n: report.warnings.length })}
              </h2>
              <ul className="picklist">
                {report.warnings.map(([title, message], i) => (
                  <li key={`${title}:${i}`} className="picklist__row">
                    <strong>{title}</strong>
                    <span className="muted small"> · {message}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </div>
  );
}
