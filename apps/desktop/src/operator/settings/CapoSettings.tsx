import { Button, Field, TextInput } from "@hollyshow/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHost } from "../../api/context";
import type { CapoConfig, CapoSyncReport } from "../../api/host";

const ERROR_KEYS: Record<string, string> = {
  capo_unauthorized: "settings.capo.errors.unauthorized",
  capo_network: "settings.capo.errors.network",
  capo_protocol: "settings.capo.errors.protocol",
  capo_url: "settings.capo.errors.url",
  capo_not_connected: "settings.capo.errors.notConnected",
  locked: "errors.locked",
};

function errorCode(e: unknown): string | null {
  if (e && typeof e === "object" && "code" in e && typeof e.code === "string") return e.code;
  return null;
}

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
      setConfig(await host.capoGetConfig());
    } catch (e) {
      const key = ERROR_KEYS[errorCode(e) ?? ""];
      setError(key ? t(key) : t("settings.capo.errors.generic"));
    } finally {
      setToken("");
      setBusy(false);
    }
  };

  const connected = config?.connected ?? false;

  return (
    <div className="stack gap-16">
      <header>
        <h1>{t("settings.capo.title")}</h1>
        <p className="muted">{t("settings.capo.intro")}</p>
      </header>

      {config && !connected && (
        <form
          className="stack gap-16"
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
          <div className="row gap-16">
            <Button type="submit" variant="primary" disabled={busy || !url.trim() || !token.trim()}>
              {busy ? t("settings.capo.syncing") : t("settings.capo.connect")}
            </Button>
          </div>
        </form>
      )}

      {config && connected && (
        <section className="stack" aria-labelledby="capo-h">
          <h2 id="capo-h" className="subhead">
            {t("settings.capo.connected")}
          </h2>
          <span className="mono strong">{config.url}</span>
          <span className="muted small">
            {config.lastSync
              ? t("settings.capo.lastSync", { time: formatWhen(config.lastSync, i18n.language) })
              : t("settings.capo.neverSynced")}
          </span>
          <div className="row gap-16">
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void run(() => host.capoSync())}
            >
              {busy ? t("settings.capo.syncing") : t("settings.capo.syncNow")}
            </Button>
            <Button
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
        <p role="alert" className="muted">
          {error}
        </p>
      )}

      {report && (
        <section className="stack" aria-label={t("settings.capo.resultTitle")}>
          <p role="status">
            {t("settings.capo.summary", {
              added: report.added,
              updated: report.updated,
              skipped: report.skipped,
            })}
          </p>
          {report.failed.length > 0 && (
            <>
              <h2 className="subhead">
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
              <h2 className="subhead">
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
