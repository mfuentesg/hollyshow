const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

/** «hace 5 minutos»; null within the last minute (or when the date says nothing useful). */
export function ago(iso: string, now: number, lang: string): string | null {
  const ms = now - Date.parse(iso);
  const unit = UNITS.find(([, size]) => ms >= size);
  if (!unit) return null;
  return new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(
    -Math.floor(ms / unit[1]),
    unit[0],
  );
}
