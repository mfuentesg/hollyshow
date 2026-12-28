import { useTranslation } from "react-i18next";
import { useNow } from "../hooks/useNow";

/** The wall clock: large over the service, small in the top bar of the other screens. */
export function Clock({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  const now = useNow(1000);
  const time = new Date(now).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return (
    <time className={`clock num ${className}`} aria-label={`${t("clock.now")}: ${time}`}>
      {time}
    </time>
  );
}
