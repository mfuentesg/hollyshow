import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useHost } from "../../api/context";
import type { CapoConfig, CapoSyncReport } from "../../api/host";
import { errorCode } from "../../lib/errors";
import { useOperator } from "../OperatorContext";

const ERROR_KEYS: Record<string, string> = {
  capo_unauthorized: "settings.capo.errors.unauthorized",
  capo_network: "settings.capo.errors.network",
  capo_protocol: "settings.capo.errors.protocol",
  capo_url: "settings.capo.errors.url",
  capo_not_connected: "settings.capo.errors.notConnected",
  locked: "alerts.locked.detail",
};
/** Failures that only the connection screen can solve. */
const CONNECTION = new Set(["capo_unauthorized", "capo_url", "capo_not_connected"]);

export interface CapoFailure {
  /** i18n key of the explanation. */
  key: string;
  connection: boolean;
}

interface CapoCtx {
  config: CapoConfig | null;
  busy: boolean;
  report: CapoSyncReport | null;
  failure: CapoFailure | null;
  /** Goes up with every sync that finished, for screens that show a song. */
  synced: number;
  /** Re-reads the connection: the host also syncs by itself when it starts. */
  refresh: () => Promise<void>;
  connect: (url: string, token: string) => Promise<boolean>;
  sync: () => Promise<boolean>;
  disconnect: () => Promise<boolean>;
}

const Ctx = createContext<CapoCtx | null>(null);

export function useCapo(): CapoCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useCapo must be used inside <CapoProvider>");
  return v;
}

/** Capo's connection and its last sync, shared so that a sync outlives the screen it began on. */
export function CapoProvider({ children }: { children: ReactNode }) {
  const host = useHost();
  const { reloadLibrary } = useOperator();
  const [config, setConfig] = useState<CapoConfig | null>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<CapoSyncReport | null>(null);
  const [failure, setFailure] = useState<CapoFailure | null>(null);
  const [synced, setSynced] = useState(0);
  const running = useRef(false);

  const refresh = useCallback(async () => {
    const next = await host.capoGetConfig().catch(() => null);
    setConfig((was) => next ?? was ?? { url: null, connected: false, lastSync: null });
  }, [host]);

  const run = useCallback(
    async (fn: () => Promise<CapoSyncReport | void>) => {
      if (running.current) return false;
      running.current = true;
      setBusy(true);
      setFailure(null);
      setReport(null);
      try {
        const r = await fn();
        if (r) await reloadLibrary();
        await refresh();
        setReport(r ?? null);
        if (r) setSynced((n) => n + 1);
        return true;
      } catch (e) {
        const code = errorCode(e) ?? "";
        setFailure({
          key: ERROR_KEYS[code] ?? "settings.capo.errors.generic",
          connection: CONNECTION.has(code),
        });
        return false;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [refresh, reloadLibrary],
  );

  const value = useMemo(
    () => ({
      config,
      busy,
      report,
      failure,
      synced,
      refresh,
      connect: (url: string, token: string) => run(() => host.capoConnect(url, token)),
      sync: () => run(() => host.capoSync()),
      disconnect: () => run(() => host.capoDisconnect()),
    }),
    [config, busy, report, failure, synced, refresh, run, host],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
