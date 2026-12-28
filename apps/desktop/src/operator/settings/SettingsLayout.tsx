import {
  IconBook,
  IconCloud,
  IconDownload,
  IconPalette,
  IconLibrary,
  IconMonitor,
  IconQrCode,
  IconWave,
} from "@hollyshow/ui";
import { useTranslation } from "react-i18next";
import { NavLink, Outlet } from "react-router-dom";
import { useSectionStatus } from "./useSectionStatus";

const TABS = [
  { to: "outputs", key: "settings.outputs.title", icon: IconMonitor },
  { to: "bible", key: "settings.bible.title", icon: IconBook },
  { to: "remote", key: "settings.remote.title", icon: IconQrCode },
  { to: "tracks", key: "settings.follow.title", icon: IconWave },
  { to: "library", key: "settings.library.title", icon: IconLibrary },
  { to: "capo", key: "settings.capo.title", icon: IconCloud },
  { to: "language", key: "settings.appearance.title", icon: IconPalette },
  { to: "updates", key: "settings.updates.title", icon: IconDownload },
] as const;

/** Settings: the sections and how each one stands on the left, the open one beside them. */
export function SettingsLayout() {
  const { t } = useTranslation();
  const status = useSectionStatus();
  return (
    <div className="songs-page settings">
      <aside className="panel panel--left" aria-label={t("nav.settings")}>
        <nav className="song-list settings-nav" aria-label={t("nav.settings")}>
          {TABS.map((x) => {
            const { text, warn } = status[x.to];
            return (
              <NavLink
                key={x.to}
                to={`/operator/settings/${x.to}`}
                className={`song-row${warn ? " is-warn" : ""}`}
              >
                <x.icon size={18} />
                <span className="song-row__text">
                  <span className="song-row__title">{t(x.key)}</span>
                  <span className="song-row__sub" title={text}>
                    {text}
                  </span>
                </span>
              </NavLink>
            );
          })}
        </nav>
      </aside>
      <main className="center settings-main">
        <Outlet />
      </main>
    </div>
  );
}
