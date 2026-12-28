import { Button, IconCloud, IconSync, Modal, Notice } from "@hollyshow/ui";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useNow } from "../../hooks/useNow";
import { ago } from "../../lib/ago";
import { useCapo } from "./CapoContext";
import { CapoIssues, useSyncSummary } from "./CapoReport";

/** Bringing songs and corrected lyrics from Capo, on the screen where songs are worked on. */
export function CapoSync() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const now = useNow(30_000);
  const { config, busy, report, failure, refresh, sync } = useCapo();
  const summary = useSyncSummary();
  const [issues, setIssues] = useState(false);
  useEffect(() => void refresh(), [refresh]);
  if (!config) return null;

  const toSettings = () => nav("/operator/settings/capo");
  const count = report ? report.failed.length + report.warnings.length : 0;
  const last = config.lastSync
    ? (ago(config.lastSync, now, i18n.language) ?? t("songs.sync.justNow"))
    : t("songs.sync.never");

  return (
    <section className="capo-sync" aria-label={t("songs.sync.title")}>
      <div className="capo-sync__text">
        <strong>{t("songs.sync.title")}</strong>
        <span className="muted small">
          {config.connected ? t("songs.sync.last", { when: last }) : t("songs.sync.intro")}
        </span>
      </div>
      {config.connected ? (
        <Button
          icon={<IconSync />}
          size="sm"
          busy={busy}
          title={t("songs.sync.hint")}
          onClick={() => void sync()}
        >
          {t(busy ? "settings.capo.syncing" : "songs.sync.action")}
        </Button>
      ) : (
        <Button icon={<IconCloud />} size="sm" onClick={toSettings}>
          {t("songs.sync.connect")}
        </Button>
      )}
      {report && (
        <p className="capo-sync__result" role="status">
          {summary(report)}
        </p>
      )}
      {count > 0 && (
        <Button size="sm" onClick={() => setIssues(true)}>
          {t("songs.sync.review", { count })}
        </Button>
      )}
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
    </section>
  );
}
