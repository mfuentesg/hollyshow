import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNow } from "../../hooks/useNow";
import { ago } from "../../lib/ago";
import { useAppearance } from "../../lib/appearance";
import { outputName, outputState } from "../../lib/outputs";
import { useCapo } from "../capo/CapoContext";
import { useFollow } from "../follow/FollowContext";
import { followView, type FollowKind } from "../follow/followView";
import { useOperator } from "../OperatorContext";
import { useRemote } from "../remote/RemoteContext";
import { useUpdate } from "../update";

export type Section =
  "outputs" | "bible" | "remote" | "tracks" | "library" | "capo" | "language" | "updates";

export interface SectionStatus {
  text: string;
  /** Something there waits for the person. */
  warn?: boolean;
}

const FOLLOW: Partial<Record<FollowKind, string>> = {
  offline: "offline",
  lost: "lost",
  off: "idle",
  held: "held",
  following: "following",
  paused: "on",
  stopped: "on",
  noSong: "on",
};

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How each section of Settings stands, in a few words: most visits are only to check. */
export function useSectionStatus(): Record<Section, SectionStatus> {
  const { t, i18n } = useTranslation();
  const op = useOperator();
  const { request } = useRemote();
  const { status } = useFollow();
  const capo = useCapo();
  const update = useUpdate();
  const appearance = useAppearance();
  const now = useNow(30_000);
  const { refresh } = capo;
  useEffect(() => void refresh(), [refresh]);
  const s = (key: string, o?: Record<string, unknown>) => t(`settings.status.${key}`, o);

  const { outputs } = op.p.view;
  // The projector closed, or any output open where nobody sees it: the same as in the top bar.
  const bad = Object.keys(outputs).find((id) => {
    const state = outputState(outputs[id]!, op.windows, id);
    return state === "noMonitor" || (state === "closed" && outputs[id]!.kind === "main");
  });
  const showing = Object.keys(outputs).filter(
    (id) => outputState(outputs[id]!, op.windows, id) === "showing",
  );

  const connected = op.devices.filter((d) => d.connected).length;
  const follow = status ? followView(status) : null;
  const { config } = capo;
  const { state: up } = update;

  return {
    outputs: bad
      ? {
          text: `${outputName(outputs, bad, t)} ${t(
            outputState(outputs[bad]!, op.windows, bad) === "closed"
              ? "outputs.closed"
              : "outputs.noMonitor",
          )}`,
          warn: true,
        }
      : {
          text: showing.length
            ? s("showing", { names: showing.map((id) => outputName(outputs, id, t)).join(", ") })
            : "",
        },
    bible: { text: s("versions", { count: op.versions.length }) },
    remote: request
      ? { text: upper(t("remote.waiting")), warn: true }
      : !op.pairing?.enabled
        ? { text: upper(t("remote.off")) }
        : { text: upper(connected ? t("remote.connected", { count: connected }) : t("remote.on")) },
    tracks: follow
      ? { text: s(`follow.${FOLLOW[follow.kind] ?? "review"}`), warn: follow.tone === "warn" }
      : { text: "" },
    library: { text: t("songs.count", { count: op.songs.length }) },
    capo: !config
      ? { text: "" }
      : !config.connected
        ? { text: s("capo.off") }
        : capo.busy
          ? { text: t("settings.capo.syncing") }
          : capo.failure
            ? { text: s("capo.failed"), warn: true }
            : {
                text: config.lastSync
                  ? s("capo.synced", {
                      when: ago(config.lastSync, now, i18n.language) ?? t("songs.sync.justNow"),
                    })
                  : t("settings.capo.neverSynced"),
              },
    language: {
      text: `${t(`settings.appearance.${appearance}`)} · ${
        i18n.language.startsWith("en") ? "English" : "Español"
      }`,
    },
    updates:
      up.state === "ready" || up.state === "available"
        ? { text: s(`update.${up.state}`, { version: up.version }), warn: true }
        : {
            text: update.currentVersion
              ? s("update.installed", { version: update.currentVersion })
              : "",
          },
  };
}
