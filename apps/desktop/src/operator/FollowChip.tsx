import type { FollowState, FollowStatus } from "@hollyshow/protocol";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { useApi } from "../api/context";
import { useOperator } from "./OperatorContext";

/** Holly Tracks on the main screen: what it plays, whether slides follow, and why not. */
export function FollowChip() {
  const { t } = useTranslation();
  const api = useApi();
  const { addToService, send } = useOperator();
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
    void refresh();
    const id = setInterval(() => void refresh(), 1000);
    return () => clearInterval(id);
  }, [refresh]);

  const setState = useCallback(
    async (state: FollowState) => {
      await send({ kind: "setFollow", state });
      await refresh();
    },
    [send, refresh],
  );

  // While following, the song being played joins the service by itself, once.
  useEffect(() => {
    if (status?.state !== "following" || status.problem !== "notInService") return;
    const id = status.link?.songId;
    if (!id || added.current === id) return;
    added.current = id;
    void (async () => {
      const { song } = await api.query({ kind: "getSong", id });
      if (song && (await addToService(song))) await setState("following");
    })();
  }, [status, api, addToService, setState]);

  if (!status?.connected) return null;
  const following = status.state === "following";
  const action = following ? "hold" : status.state === "held" ? "resume" : "follow";
  return (
    <span className="follow-chip" role="group" aria-label={t("settings.follow.title")}>
      <Link to="/operator/settings/tracks" className="follow-chip__title">
        {status.playback?.title || t("settings.follow.title")}
      </Link>
      <span className={following && !status.problem ? "follow-chip__on" : "muted"}>
        {status.problem
          ? t(`settings.follow.problems.${status.problem}`)
          : t(`settings.follow.states.${status.state}`)}
      </span>
      <button type="button" onClick={() => void setState(following ? "held" : "following")}>
        {t(`settings.follow.${action}`)}
      </button>
    </span>
  );
}
