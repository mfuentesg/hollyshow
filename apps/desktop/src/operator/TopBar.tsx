import {
  IconBook,
  IconList,
  IconLock,
  IconMusic,
  IconPalette,
  IconSearch,
  IconSettings,
  IconUnlock,
  Kbd,
  Logo,
  StatusDot,
} from "@hollyshow/ui";
import { useTranslation } from "react-i18next";
import { NavLink, useNavigate } from "react-router-dom";
import { cmd } from "../lib/cmd";
import { useOperator } from "./OperatorContext";
import { RemoteButton } from "./remote/RemoteButton";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const NAV = [
  { to: "/operator", key: "nav.service", end: true, Icon: IconList },
  { to: "/operator/songs", key: "nav.songs", end: false, Icon: IconMusic },
  { to: "/operator/bible", key: "nav.bible", end: false, Icon: IconBook },
  { to: "/operator/themes", key: "nav.themes", end: false, Icon: IconPalette },
  { to: "/operator/settings", key: "nav.settings", end: false, Icon: IconSettings },
] as const;

export function TopBar() {
  const { t } = useTranslation();
  const op = useOperator();
  const nav = useNavigate();
  const { view } = op.p;
  const outputs = Object.entries(view.outputs);

  return (
    <header className={`topbar${view.serviceMode ? " is-locked" : ""}`}>
      <div className="brand">
        <Logo size={22} />
        <span className="brand__name">{t("app.name")}</span>
      </div>

      <nav aria-label={t("nav.sections")} className="hs-tabs">
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className="hs-tab"
            title={
              n.to.endsWith("settings") ? `${t(n.key)} (${isMac ? "⌘," : "Ctrl ,"})` : undefined
            }
          >
            <n.Icon size={15} />
            {t(n.key)}
          </NavLink>
        ))}
      </nav>

      <button
        type="button"
        className="searchbox searchbox--button"
        aria-haspopup="dialog"
        aria-label={t("palette.open")}
        onClick={() => op.setPaletteOpen(true)}
      >
        <IconSearch />
        <span className="searchbox__ph" data-short={t("topbar.searchShort")}>
          <span>{t("topbar.searchPlaceholder")}</span>
        </span>
        <Kbd>{isMac ? "⌘K" : "Ctrl K"}</Kbd>
      </button>

      <div className="status" role="group" aria-label={t("topbar.status")}>
        <div className="outputs">
          {outputs.map(([id, look]) => (
            <button
              key={id}
              type="button"
              className={`outputs__item${look.enabled ? " is-on" : ""}`}
              onClick={() => nav("/operator/settings/outputs")}
              title={t("settings.outputs.title")}
            >
              <StatusDot state={look.enabled ? "ok" : "off"} />
              {t(`outputs.kind.${look.kind}`, { defaultValue: id })}
              <span className="hs-sr-only">
                {look.enabled ? t("outputs.on") : t("outputs.off")}
              </span>
            </button>
          ))}
        </div>
        <RemoteButton />
      </div>

      <button
        type="button"
        className="lock-toggle"
        aria-pressed={view.serviceMode}
        title={t("topbar.serviceModeHint")}
        onClick={() => void op.send(cmd.serviceMode(!view.serviceMode))}
      >
        {view.serviceMode ? <IconLock size={14} /> : <IconUnlock size={14} />}
        {t("operator.serviceMode")}
      </button>
    </header>
  );
}
