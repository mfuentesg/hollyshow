import {
  IconBook,
  IconLock,
  IconMusic,
  IconPalette,
  IconSearch,
  IconService,
  IconSettings,
  IconUnlock,
  IconWarning,
  Kbd,
  Logo,
  StatusDot,
} from "@hollyshow/ui";
import { useTranslation } from "react-i18next";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useHost } from "../api/context";
import { useToasts } from "../hooks/useToasts";
import { cmd } from "../lib/cmd";
import { outputName, outputState } from "../lib/outputs";
import { Clock } from "./Clock";
import { useOperator } from "./OperatorContext";
import { RemoteButton } from "./remote/RemoteButton";
import { UpdateIndicator } from "./update";
import { useOutputProblem } from "./useOutputProblem";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const NAV = [
  { to: "/operator", key: "nav.service", end: true, Icon: IconService },
  { to: "/operator/songs", key: "nav.songs", end: false, Icon: IconMusic },
  { to: "/operator/bible", key: "nav.bible", end: false, Icon: IconBook },
  { to: "/operator/themes", key: "nav.themes", end: false, Icon: IconPalette },
  { to: "/operator/settings", key: "nav.settings", end: false, Icon: IconSettings },
] as const;

export function TopBar() {
  const { t } = useTranslation();
  const op = useOperator();
  const host = useHost();
  const toasts = useToasts();
  const nav = useNavigate();
  const onService = useLocation().pathname.replace(/\/$/, "") === "/operator";
  const { view } = op.p;
  const outputs = Object.entries(view.outputs);
  const openProjector = async (id: string) => {
    try {
      await host.openOutput(id, null);
      const monitor = (await host.outputMonitors())[id];
      if (monitor === null)
        toasts.push(t("outputs.noMonitorTitle"), "warning", { detail: t("outputs.noMonitorHint") });
      await op.refreshHost();
    } catch (e) {
      toasts.error(e);
    }
  };
  const problem = useOutputProblem();
  const trouble =
    problem &&
    (problem.kind === "dropped"
      ? {
          short: t("outputs.dropped", { count: problem.count }),
          long: t("outputs.droppedHint", { count: problem.count }),
        }
      : {
          short: t("outputs.slow", { fps: problem.fps }),
          long: t("outputs.slowHint", { fps: problem.fps }),
        });

  return (
    <header className={`topbar${view.serviceMode ? " is-locked" : ""}`}>
      <div className="brand">
        <Logo size={26} />
        <span className="brand__name">{t("app.name")}</span>
      </div>

      <nav aria-label={t("nav.sections")} className="tabs">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className="tab"
            title={
              n.to.endsWith("settings") ? `${t(n.key)} (${isMac ? "⌘," : "Ctrl ,"})` : undefined
            }
          >
            <n.Icon />
            {t(n.key)}
          </NavLink>
        ))}
      </nav>

      <div className="status" role="group" aria-label={t("topbar.status")}>
        <UpdateIndicator />
        <button
          type="button"
          className="tb-btn"
          aria-haspopup="dialog"
          aria-label={t("palette.open")}
          title={t("topbar.searchPlaceholder")}
          onClick={() => op.setPaletteOpen(true)}
        >
          <IconSearch />
          <span className="tb-btn__text">{t("topbar.searchShort")}</span>
          <Kbd>{isMac ? "⌘K" : "Ctrl K"}</Kbd>
        </button>
        {outputs.map(([id, look]) => {
          const state = outputState(look, op.windows, id);
          const main = look.kind === "main";
          const closed = main && state === "closed";
          const warn = closed
            ? { short: t("outputs.closed"), long: t("outputs.closedHint") }
            : state === "noMonitor"
              ? { short: t("outputs.noMonitor"), long: t("outputs.noMonitorHint") }
              : main
                ? trouble
                : null;
          return (
            <button
              key={id}
              type="button"
              className={`tb-btn${warn ? " is-warn" : ""}`}
              onClick={() => (closed ? void openProjector(id) : nav("/operator/settings/outputs"))}
              title={warn ? warn.long : t("settings.outputs.title")}
            >
              {warn ? <IconWarning /> : <StatusDot state={state === "showing" ? "ok" : "off"} />}
              {outputName(view.outputs, id, t)}
              {warn ? (
                <strong>{warn.short}</strong>
              ) : (
                <span className="hs-sr-only">
                  {state === "unknown"
                    ? ""
                    : t(
                        state === "showing"
                          ? "outputs.on"
                          : state === "off"
                            ? "outputs.off"
                            : "outputs.closed",
                      )}
                </span>
              )}
            </button>
          );
        })}
        <span className="hs-sr-only" role="status">
          {trouble?.long}
        </span>
        <RemoteButton />
        {!onService && <Clock />}
      </div>

      <button
        type="button"
        className="lock-toggle"
        aria-pressed={view.serviceMode}
        title={t(view.serviceMode ? "topbar.unlockHint" : "topbar.lockHint")}
        onClick={() => void op.send(cmd.serviceMode(!view.serviceMode))}
      >
        {view.serviceMode ? <IconLock /> : <IconUnlock />}
        {t(view.serviceMode ? "operator.locked" : "operator.lock")}
      </button>
    </header>
  );
}
