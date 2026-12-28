import {
  Button,
  IconCloud,
  IconCloudOff,
  IconSync,
  IconSynced,
  IconWarning,
  Notice,
} from "@hollyshow/ui";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useNow } from "../../hooks/useNow";
import { ago } from "../../lib/ago";
import { useCapo } from "./CapoContext";
import { useSyncSummary } from "./CapoReport";

/** Bringing songs and corrected lyrics from Capo, on the screen where songs are worked on: one row
    that says how things are, and its one action. */
export function CapoSync() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const now = useNow(30_000);
  const { config, busy, report, failure, refresh, sync } = useCapo();
  const summary = useSyncSummary();
  useEffect(() => void refresh(), [refresh]);
  if (!config) return null;

  const toSettings = () => nav("/operator/settings/capo");
  const when = config.lastSync
    ? (ago(config.lastSync, now, i18n.language) ?? t("songs.sync.justNow"))
    : null;
  const state = !config.connected
    ? "off"
    : busy
      ? "busy"
      : failure
        ? "failed"
        : when
          ? "ok"
          : "never";
  const look = {
    off: { Icon: IconCloudOff, sub: t("songs.sync.intro") },
    busy: { Icon: IconCloud, sub: t("songs.sync.busyHint") },
    failed: { Icon: IconWarning, sub: when ? t("songs.sync.last", { when }) : null },
    ok: { Icon: IconSynced, sub: when },
    never: { Icon: IconCloud, sub: t("songs.sync.never") },
  }[state];

  return (
    <section className={`capo-sync capo-sync--${state}`} aria-label={t("songs.sync.title")}>
      <div className="capo-sync__row">
        <span className="capo-sync__icon" aria-hidden="true">
          <look.Icon size={22} />
        </span>
        <div className="capo-sync__text">
          <strong>{t(`songs.sync.state.${state}`)}</strong>
          {report && state === "ok" ? (
            <span role="status">{summary(report)}</span>
          ) : (
            look.sub && <span>{look.sub}</span>
          )}
        </div>
        {config.connected ? (
          <Button
            variant="secondary"
            icon={<IconSync />}
            busy={busy}
            aria-label={busy ? t("settings.capo.syncing") : undefined}
            title={t("songs.sync.hint")}
            onClick={() => void sync()}
          >
            {!busy && t("songs.sync.action")}
          </Button>
        ) : (
          <Button variant="secondary" aria-label={t("songs.sync.connect")} onClick={toSettings}>
            {t("follow.main.connect")}
          </Button>
        )}
      </div>
      {failure && (
        <>
          <Notice tone="error" title={t("alerts.capo.syncFailed")}>
            {t(failure.key)}
          </Notice>
          {failure.connection && config.connected && (
            <Button size="sm" onClick={toSettings}>
              {t("songs.sync.checkConnection")}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
