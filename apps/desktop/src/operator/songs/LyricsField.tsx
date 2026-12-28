import { useTranslation } from "react-i18next";

/** The lyrics as they are written, with a dashed line wherever a new slide starts. The marks are a
    copy of the text behind the field, line for line, so they land on the blank ones. */
export function LyricsField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
}) {
  const { t } = useTranslation();
  const lines = value.split("\n");
  const last = lines.findLastIndex((l) => l.trim() !== "");
  const isBreak = (l: string, i: number) => i < last && (/^\s*-{3,}\s*$/.test(l) || !l.trim());
  const firstText = lines.findIndex((l) => l.trim() !== "");
  return (
    <div className="lyrics">
      <div className="lyrics__sheet">
        <div className="lyrics__marks" aria-hidden="true">
          {lines.map((l, i) => {
            const mark = isBreak(l, i) && i > firstText;
            // Two blank lines in a row start one slide.
            const named = mark && !(i > 0 && isBreak(lines[i - 1]!, i - 1));
            return (
              <div key={i} className={mark ? "is-break" : undefined}>
                {mark && l.trim() && <i>{l.trim()}</i>}
                {named ? <span>{t("songs.newSlide")}</span> : mark ? null : l || "\u200b"}
              </div>
            );
          })}
        </div>
        <textarea
          aria-label={label}
          spellCheck
          value={value}
          placeholder={t("songs.lyricsPlaceholder")}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}
