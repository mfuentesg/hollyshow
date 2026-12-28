import type { CapoSyncReport } from "../../api/host";
import { useTranslation } from "react-i18next";

/** What a sync did, in a few words. */
export function useSyncSummary(): (r: CapoSyncReport) => string {
  const { t } = useTranslation();
  return (r) =>
    r.added + r.updated === 0
      ? t("songs.sync.nothing")
      : [
          r.added > 0 && t("songs.sync.added", { count: r.added }),
          r.updated > 0 && t("songs.sync.updated", { count: r.updated }),
        ]
          .filter(Boolean)
          .join(", ");
}

/** The songs a sync could not bring, or brought with something left out, and why. */
export function CapoIssues({ report }: { report: CapoSyncReport }) {
  const { t } = useTranslation();
  const groups = [
    ["settings.capo.failedTitle", report.failed],
    ["settings.capo.warningsTitle", report.warnings],
  ] as const;
  return groups.map(
    ([title, songs]) =>
      songs.length > 0 && (
        <section key={title} className="stack gap-8">
          <h3 className="subhead">{t(title, { n: songs.length })}</h3>
          <ul className="picklist">
            {songs.map(([song, reason], i) => (
              <li key={`${song}:${i}`} className="picklist__row capo-issue">
                <strong>{song}</strong>
                <span className="muted small">{reason}</span>
              </li>
            ))}
          </ul>
        </section>
      ),
  );
}
