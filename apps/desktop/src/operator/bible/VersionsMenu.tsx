import type { BibleVersion } from "@hollyshow/protocol";
import { IconBook, IconSettings, useStrayEscape } from "@hollyshow/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

const MAX = 4;

/** The versions on screen, side by side in the order they were ticked. */
export function VersionsMenu({
  versions,
  chosen,
  onChange,
}: {
  versions: BibleVersion[];
  chosen: string[];
  onChange: (codes: string[]) => void;
}) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  useStrayEscape(open, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [open]);
  return (
    <div
      className="pick versions"
      ref={root}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }}
    >
      <IconBook />
      <button
        ref={button}
        type="button"
        className="hs-select hs-select--sm"
        aria-label={`${t("bible.versionsOnScreen")}: ${chosen.join(", ")}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {chosen.join(" + ") || t("bible.versions")}
      </button>
      {open && (
        <div className="versions__menu" role="dialog" aria-label={t("bible.versionsOnScreen")}>
          <h3 className="subhead">{t("bible.versionsOnScreen")}</h3>
          <ul>
            {versions.map((v, i) => {
              const at = chosen.indexOf(v.code);
              const on = at >= 0;
              return (
                <li key={v.code}>
                  <label className="versions__row">
                    <input
                      type="checkbox"
                      checked={on}
                      autoFocus={i === 0}
                      disabled={on ? chosen.length === 1 : chosen.length >= MAX}
                      onChange={() =>
                        onChange(on ? chosen.filter((c) => c !== v.code) : [...chosen, v.code])
                      }
                    />
                    <b className="num">{v.code}</b>
                    <span>{v.name}</span>
                    {on && chosen.length > 1 && <span className="num">{at + 1}</span>}
                  </label>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            className="section-menu__add"
            onClick={() => nav("/operator/settings/bible")}
          >
            <IconSettings />
            {t("bible.import")}
          </button>
        </div>
      )}
    </div>
  );
}
