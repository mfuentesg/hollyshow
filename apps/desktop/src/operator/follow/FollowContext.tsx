import type { FollowState, FollowStatus } from "@hollyshow/protocol";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useApi } from "../../api/context";
import { useOperator } from "../OperatorContext";

const POLL_MS = 1000;

interface FollowCtx {
  status: FollowStatus | null;
  setState: (state: FollowState) => Promise<void>;
  /** Puts the song being played in the service and follows it. */
  addSong: () => Promise<void>;
}

const Ctx = createContext<FollowCtx | null>(null);

export function useFollow(): FollowCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFollow must be used inside <FollowProvider>");
  return v;
}

/** Following Holly Tracks, alive on every screen: the song being played joins the service. */
export function FollowProvider({ children }: { children: ReactNode }) {
  const api = useApi();
  const { p, addToService, send } = useOperator();
  const [status, setStatus] = useState<FollowStatus | null>(null);
  const added = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await api.query({ kind: "getFollow", songId: null });
      setStatus(r.status);
    } catch {
      setStatus(null);
    }
  }, [api]);

  useEffect(() => {
    const id = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  // Whatever moves the screen may have paused the following: say so at once, not a second later.
  const { live, blackout, clear, logo } = p.view;
  useEffect(() => {
    void refresh();
  }, [refresh, live?.itemId, live?.slideIndex, blackout, clear, logo]);

  const setState = useCallback(
    async (state: FollowState) => {
      await send({ kind: "setFollow", state });
      await refresh();
    },
    [send, refresh],
  );

  const songId = status?.link?.songId;
  const addSong = useCallback(async () => {
    if (!songId) return;
    const { song } = await api.query({ kind: "getSong", id: songId });
    if (song && (await addToService(song))) await setState("following");
  }, [api, songId, addToService, setState]);

  // By itself only once per song: if the operator removes it, it stays removed.
  useEffect(() => {
    if (status?.state !== "following" || status.problem !== "notInService") return;
    if (!songId || added.current === songId) return;
    added.current = songId;
    void addSong();
  }, [status, songId, addSong]);

  const value = useMemo(() => ({ status, setState, addSong }), [status, setState, addSong]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
