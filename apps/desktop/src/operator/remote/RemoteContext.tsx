import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useHost } from "../../api/context";
import type { PairingRequest } from "../../api/host";
import { useOperator } from "../OperatorContext";

const POLL_MS = 1000;

/** Ways to connect a device: the two codes for Holly Tracks, and a PIN or QR for any role. */
export type ConnectTarget = "phone" | "tracks" | "pin";

interface RemoteCtx {
  /** The device waiting for an answer, if any. */
  request: PairingRequest | null;
  answer: (allow: boolean) => void;
  open: boolean;
  /** The code on show. Never chosen for the operator: the phone one gives full control. */
  target: ConnectTarget | null;
  setTarget: (target: ConnectTarget | null) => void;
  openPanel: (target?: ConnectTarget) => void;
  closePanel: () => void;
}

const Ctx = createContext<RemoteCtx | null>(null);

export function useRemote(): RemoteCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useRemote must be used inside <RemoteProvider>");
  return v;
}

/** What the remote button, its panel and the pairing notice share. It never starts the server. */
export function RemoteProvider({ children }: { children: ReactNode }) {
  const host = useHost();
  const enabled = useOperator().pairing?.enabled ?? false;
  const [request, setRequest] = useState<PairingRequest | null>(null);
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<ConnectTarget | null>(null);

  const refresh = useCallback(async () => {
    const waiting = await host.listPairingRequests().catch(() => []);
    setRequest((was) => (was?.id === waiting[0]?.id ? was : (waiting[0] ?? null)));
  }, [host]);

  useEffect(() => {
    if (!enabled) {
      setRequest(null);
      return;
    }
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [enabled, refresh]);

  const answer = useCallback(
    (allow: boolean) => {
      if (request) void host.answerPairingRequest(request.id, allow).finally(refresh);
    },
    [host, refresh, request],
  );
  const openPanel = useCallback((next?: ConnectTarget) => {
    setTarget(next ?? null);
    setOpen(true);
  }, []);
  const closePanel = useCallback(() => {
    setOpen(false);
    setTarget(null);
  }, []);

  const value = useMemo(
    () => ({ request, answer, open, target, setTarget, openPanel, closePanel }),
    [request, answer, open, target, openPanel, closePanel],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
