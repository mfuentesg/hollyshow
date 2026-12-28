import {
  Button,
  Field,
  IconCopy,
  IconDownload,
  IconReport,
  IconUpload,
  SwitchRow,
  TextInput,
} from "@hollyshow/ui";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useHost } from "../../api/context";
import type { UsageRow } from "../../api/host";
import { useToasts } from "../../hooks/useToasts";
import { ConfirmDialog } from "../ConfirmDialog";

const DAY_MS = 86_400_000;

/** `yyyy-mm-dd` of a timestamp in local time (what `<input type="date">` uses). */
export function dateInput(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Start of the local day `yyyy-mm-dd`. */
export function dayStart(value: string): number {
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1).getTime();
}

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export type UsageHeader = [string, string, string, string, string];

/** The report as CSV (title, author, CCLI number, times shown, last shown date). */
export function usageCsv(rows: UsageRow[], header: UsageHeader): string {
  const lines = [
    header,
    ...rows.map((r) => [
      r.title ?? "",
      r.author ?? "",
      r.ccli ?? "",
      r.timesShown,
      dateInput(r.lastShownAt),
    ]),
  ];
  return lines.map((l) => l.map(csvCell).join(",")).join("\n");
}

/** CCLI usage report and whole-library export / import. */
export function LibrarySettings() {
  const { t } = useTranslation();
  const host = useHost();
  const toasts = useToasts();
  const today = Date.now();
  const [from, setFrom] = useState(() => dateInput(today - 90 * DAY_MS));
  const [to, setTo] = useState(() => dateInput(today));
  const [rows, setRows] = useState<UsageRow[] | null>(null);
  const [includeBibles, setIncludeBibles] = useState(false);
  const [includeUsage, setIncludeUsage] = useState(true);
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);
  // The file waiting for a yes: importing it erases what is here.
  const [pending, setPending] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const guard = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toasts.error(e);
    } finally {
      setBusy(false);
    }
  };

  const generate = () =>
    guard(async () => {
      // `to` is inclusive for the user, exclusive for the query.
      setRows(await host.usageReport(dayStart(from), dayStart(to) + DAY_MS));
    });

  const csv = () => {
    const header: UsageHeader = [
      t("settings.library.colTitle"),
      t("settings.library.colAuthor"),
      t("settings.library.colCcli"),
      t("settings.library.colTimes"),
      t("settings.library.colLast"),
    ];
    return usageCsv(rows ?? [], header);
  };

  const copyCsv = () =>
    guard(async () => {
      await navigator.clipboard.writeText(csv());
      toasts.push(t("settings.library.copied"), "success");
    });

  const downloadCsv = () => {
    // BOM so spreadsheets open accents correctly.
    const blob = new Blob(["\ufeff", csv()], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ccli-${from}_${to}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportAll = () =>
    guard(async () => {
      const path = await host.exportLibrary({ includeBibles, includeUsage });
      toasts.push(t("settings.library.exported", { path }), "success");
    });

  const importFile = (file: File | undefined) => {
    if (!file) return;
    if (replace) setPending(file);
    else runImport(file);
  };

  const runImport = (file: File) => {
    void guard(async () => {
      const text = await file.text();
      try {
        const r = await host.importLibrary(text, replace);
        toasts.push(
          t("settings.library.imported", {
            songs: r.songsAdded + r.songsUpdated,
            themes: r.themes,
            playlists: r.playlists,
          }),
          "success",
        );
      } catch (e) {
        toasts.error(e, t("settings.library.invalid"));
      }
    });
  };

  return (
    <div className="settings-page">
      {pending && (
        <ConfirmDialog
          title={t("settings.library.confirmTitle")}
          detail={t("settings.library.confirmReplace")}
          confirm={t("settings.library.confirmAction")}
          onConfirm={() => runImport(pending)}
          onClose={() => setPending(null)}
        />
      )}
      <header>
        <h1>{t("settings.library.title")}</h1>
        <p>{t("settings.library.intro")}</p>
      </header>

      <section className="card" aria-labelledby="usage-title">
        <h2 id="usage-title" className="card__title">
          {t("settings.library.reportTitle")}
        </h2>
        <p className="muted">{t("settings.library.reportHint")}</p>
        <div className="song-fields">
          <Field label={t("settings.library.from")}>
            {(id) => (
              <TextInput
                id={id}
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            )}
          </Field>
          <Field label={t("settings.library.to")}>
            {(id) => (
              <TextInput id={id} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            )}
          </Field>
        </div>
        <div className="settings-actions">
          <Button
            icon={<IconReport />}
            variant="primary"
            disabled={busy || !from || !to}
            onClick={() => void generate()}
          >
            {t("settings.library.generate")}
          </Button>
          <Button
            icon={<IconCopy />}
            variant="ghost"
            disabled={busy || !rows?.length}
            onClick={() => void copyCsv()}
          >
            {t("settings.library.copyCsv")}
          </Button>
          <Button
            icon={<IconDownload />}
            variant="ghost"
            disabled={busy || !rows?.length}
            onClick={downloadCsv}
          >
            {t("settings.library.downloadCsv")}
          </Button>
        </div>
        {rows &&
          (rows.length === 0 ? (
            <p className="muted">{t("settings.library.empty")}</p>
          ) : (
            <div className="table-wrap">
              <table className="verse-table" aria-label={t("settings.library.reportTable")}>
                <thead>
                  <tr>
                    <th scope="col">{t("settings.library.colTitle")}</th>
                    <th scope="col">{t("settings.library.colAuthor")}</th>
                    <th scope="col">{t("settings.library.colCcli")}</th>
                    <th scope="col">{t("settings.library.colTimes")}</th>
                    <th scope="col">{t("settings.library.colLast")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.songId}>
                      <td>{r.title ?? r.songId}</td>
                      <td>{r.author ?? "—"}</td>
                      <td>{r.ccli ?? "—"}</td>
                      <td>{r.timesShown}</td>
                      <td>{dateInput(r.lastShownAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </section>

      <section className="card" aria-labelledby="backup-title">
        <h2 id="backup-title" className="card__title">
          {t("settings.library.backupTitle")}
        </h2>
        <p className="muted">{t("settings.library.backupHint")}</p>
        <div className="switches">
          <SwitchRow
            label={t("settings.library.includeBibles")}
            checked={includeBibles}
            onChange={setIncludeBibles}
          />
          <SwitchRow
            label={t("settings.library.includeUsage")}
            checked={includeUsage}
            onChange={setIncludeUsage}
          />
        </div>
        <div>
          <Button icon={<IconUpload />} disabled={busy} onClick={() => void exportAll()}>
            {t("settings.library.export")}
          </Button>
        </div>
      </section>
      <section className="card" aria-labelledby="import-title">
        <h2 id="import-title" className="card__title">
          {t("settings.library.importTitle")}
        </h2>
        <SwitchRow label={t("settings.library.replace")} checked={replace} onChange={setReplace} />
        <div>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            data-testid="library-file"
            aria-label={t("settings.library.import")}
            onChange={(e) => {
              importFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <Button
            icon={<IconDownload />}
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            {t("settings.library.import")}
          </Button>
        </div>
      </section>
    </div>
  );
}
