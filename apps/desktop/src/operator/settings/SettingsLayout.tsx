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

const TABS = [
  { to: "outputs", key: "settings.outputs.title", icon: IconMonitor },
  { to: "bible", key: "settings.bible.title", icon: IconBook },
  { to: "remote", key: "settings.remote.title", icon: IconQrCode },
  { to: "tracks", key: "settings.follow.title", icon: IconWave },
  { to: "library", key: "settings.library.title", icon: IconLibrary },
  { to: "capo", key: "settings.capo.title", icon: IconCloud },
  { to: "language", key: "settings.appearance.title", icon: IconPalette },
  { to: "updates", key: "settings.updates.title", icon: IconDownload },
];

/** Settings shell: section list on the left, the active section on the right. */
export function SettingsLayout() {
  const { t } = useTranslation();
  return (
    <div className="songs-page">
      <aside className="panel panel--left" aria-label={t("nav.settings")}>
        <nav className="song-list settings-nav" aria-label={t("nav.settings")}>
          {TABS.map((x) => (
            <NavLink key={x.to} to={`/operator/settings/${x.to}`} className="song-row">
              <x.icon size={15} />
              <span className="song-row__title">{t(x.key)}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <main className="center settings-main">
        <Outlet />
      </main>
    </div>
  );
}
