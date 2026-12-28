import { Field, Select } from "@hollyshow/ui";
import { useTranslation } from "react-i18next";
import { useHost } from "../../api/context";
import { APPEARANCES, THEME_KEY, setAppearance, useAppearance } from "../../lib/appearance";

export const LANG_KEY = "ui.language";

/** A window of the app in small, drawn with the tokens of `theme`. */
function MiniWindow({ theme }: { theme: "dark" | "light" }) {
  return (
    <span className="mini-window" data-theme={theme}>
      <span />
      <span />
      <span>
        <i />
        <i />
        <i />
      </span>
    </span>
  );
}

function ThemePicker() {
  const { t } = useTranslation();
  const host = useHost();
  const current = useAppearance();
  return (
    <fieldset className="theme-options">
      <legend>{t("settings.appearance.theme")}</legend>
      {APPEARANCES.map((a) => (
        <label key={a} className="theme-option">
          <input
            type="radio"
            name="theme"
            checked={current === a}
            onChange={() => {
              setAppearance(a);
              void host.setSetting(THEME_KEY, a).catch(() => {});
            }}
          />
          <span className="theme-option__view" aria-hidden="true">
            {a !== "dark" && <MiniWindow theme="light" />}
            {a !== "light" && <MiniWindow theme="dark" />}
          </span>
          {t(`settings.appearance.${a}`)}
        </label>
      ))}
    </fieldset>
  );
}

/** How the operator window looks and the language it speaks. */
export function LanguageSettings() {
  const { t, i18n } = useTranslation();
  const host = useHost();
  const current = i18n.language.startsWith("en") ? "en" : "es";
  return (
    <div className="settings-page">
      <header>
        <h1>{t("settings.appearance.title")}</h1>
        <p>{t("settings.appearance.intro")}</p>
      </header>
      <section className="card">
        <ThemePicker />
        <p className="muted small">{t("settings.appearance.hint")}</p>
      </section>
      <section className="card">
        <Field label={t("settings.language.label")}>
          {(id) => (
            <Select
              id={id}
              value={current}
              onChange={(e) => {
                void i18n.changeLanguage(e.target.value);
                void host.setSetting(LANG_KEY, e.target.value).catch(() => {});
              }}
            >
              <option value="es">Español</option>
              <option value="en">English</option>
            </Select>
          )}
        </Field>
      </section>
    </div>
  );
}
