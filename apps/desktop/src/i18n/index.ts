import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en.json";
import es from "./es.json";

export const resources = { es: { translation: es }, en: { translation: en } } as const;

void i18n.use(initReactI18next).init({
  resources,
  lng: "es",
  fallbackLng: "es",
  interpolation: { escapeValue: false },
});

// Screen readers and hyphenation follow the language of the interface.
if (typeof document !== "undefined") {
  const sync = (lng: string) => (document.documentElement.lang = lng);
  sync(i18n.language);
  i18n.on("languageChanged", sync);
}

export default i18n;
