import type { FollowState } from "@hollyshow/protocol";
import {
  Button,
  IconCheck,
  IconWarning,
  IconEdit,
  IconPause,
  IconPlay,
  IconPlus,
  IconQrCode,
  IconWave,
} from "@hollyshow/ui";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useRemote } from "../remote/RemoteContext";
import { useFollow } from "./FollowContext";
import { followView, type FollowView } from "./followView";

const MAIN_ICON = {
  connect: <IconQrCode />,
  follow: <IconPlay />,
  resume: <IconPlay />,
  hold: <IconPause />,
};
const NEXT_STATE: Record<Exclude<FollowView["main"], "connect">, FollowState> = {
  follow: "following",
  resume: "following",
  hold: "held",
};

/** Above the slides: whether they follow Holly Tracks, why not, and the one thing to do. */
export function FollowBar() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { openPanel } = useRemote();
  const { status, setState, setMarking, addSong } = useFollow();
  // Never followed and nothing connected: whoever does not use Holly Tracks sees no strip.
  if (!status || (status.state === "off" && !status.connected)) return null;

  const v = followView(status);
  const { main, fix } = v;
  const markable = ["marking", "following", "paused", "stopped"].includes(v.kind);
  // The name of the part changes with every verse: it stays out of what is read aloud.
  const detail =
    v.kind === "following"
      ? [v.song, v.section].filter(Boolean).join(" · ")
      : v.kind === "off" && !v.song
        ? t("follow.offNoSong")
        : t(`follow.${v.kind}.detail`, { song: v.song });
  return (
    <section
      className={`follow-bar follow-bar--${v.tone}${fix ? " has-fix" : ""}`}
      aria-label={t("settings.follow.title")}
    >
      <span className="follow-bar__icon" aria-hidden="true">
        {v.kind === "held" ? <IconPause /> : v.tone === "warn" ? <IconWarning /> : <IconWave />}
      </span>
      <div className="follow-bar__text">
        <strong role="status">{t(`follow.${v.kind}.title`, { song: v.song })}</strong>
        <span title={detail}>{detail}</span>
      </div>
      <div className="follow-bar__actions">
        {fix && (
          <Button
            key="fix"
            icon={fix === "add" ? <IconPlus /> : <IconEdit />}
            variant={main === "hold" ? "primary" : "secondary"}
            onClick={() => (fix === "add" ? void addSong() : nav("/operator/settings/tracks"))}
          >
            {t(`follow.fix.${v.kind === "unlinked" ? "choose" : fix}`)}
          </Button>
        )}
        {markable && (
          <Button
            key="mark"
            icon={status.marking ? <IconCheck /> : <IconEdit />}
            onClick={() => void setMarking(!status.marking)}
          >
            {t(status.marking ? "follow.mark.done" : "follow.mark.start")}
          </Button>
        )}
        {/* One button through every state, so the keyboard focus never falls off it. */}
        <Button
          key="main"
          icon={MAIN_ICON[main]}
          variant={main === "follow" || main === "resume" ? "primary" : "secondary"}
          onClick={() =>
            main === "connect" ? openPanel("tracks") : void setState(NEXT_STATE[main])
          }
        >
          {t(`follow.main.${main}`)}
        </Button>
      </div>
    </section>
  );
}
