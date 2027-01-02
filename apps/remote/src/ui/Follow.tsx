import { commands, type FollowState, type FollowStatus, type ShowEntry } from "@hollyshow/protocol";
import { useCallback, useEffect, useState } from "react";
import { useT } from "../lib/i18n";
import { sectionRuns } from "../lib/slideText";
import { useRemote } from "../state/RemoteContext";

const POLL_MS = 1500;

/** Shown while Holly Tracks is being followed: hold it or resume it. */
export function FollowBar() {
  const t = useT();
  const { client, send, status: link } = useRemote();
  const [follow, setFollow] = useState<FollowStatus | null>(null);

  const refresh = useCallback(async () => {
    try {
      const r = await client.query({ kind: "getFollow", songId: null });
      setFollow(r.status);
    } catch {
      // An older host, or the link just dropped: show nothing rather than a stale state.
      setFollow(null);
    }
  }, [client]);

  useEffect(() => {
    if (link !== "open") return;
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh, link]);

  if (!follow || follow.state === "off") return null;
  const held = follow.state === "held";
  const set = async (state: FollowState) => {
    await send({ kind: "setFollow", state });
    await refresh();
  };

  return (
    <div className="chips pad-x" role="group" aria-label="Holly Tracks">
      <span className="chip-note">
        Holly Tracks · {t(follow.connected ? (held ? "follow.held" : "follow.on") : "follow.lost")}
      </span>
      <button className="chip" onClick={() => void set(held ? "following" : "held")}>
        {t(held ? "follow.resume" : "follow.hold")}
      </button>
    </div>
  );
}

/** One chip per section of the live song, to jump to it. */
export function SectionChips({
  entry,
  liveIndex,
  target,
}: {
  entry: ShowEntry;
  liveIndex: number;
  target: "live" | "preview";
}) {
  const { send } = useRemote();
  const t = useT();
  const runs = sectionRuns(entry.slides);
  if (runs.length < 2) return null;
  return (
    <div className="chips pad-x">
      {runs.map((r) => (
        <button
          key={r.start}
          className={liveIndex >= r.start && liveIndex < r.end ? "chip on" : "chip"}
          onClick={() => void send(commands.goTo(entry.itemId, r.start, target))}
        >
          {r.title ? t("op.title") : r.label}
        </button>
      ))}
    </div>
  );
}
