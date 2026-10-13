import { SwitchRow } from "@hollyshow/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useToasts } from "../../hooks/useToasts";
import { useOperator } from "../OperatorContext";

/** Optional features. Everything here is off until the church opts in. */
export function FeaturesSettings() {
  const { t } = useTranslation();
  const { features, setFeature } = useOperator();
  const toasts = useToasts();
  const [busy, setBusy] = useState(false);

  return (
    <div className="stack gap-16">
      <header>
        <h1>{t("settings.features.title")}</h1>
        <p className="muted">{t("settings.features.intro")}</p>
      </header>

      <section className="feature-row">
        <SwitchRow
          label={t("settings.features.remote")}
          checked={features.remote}
          disabled={busy}
          onChange={(v) => {
            setBusy(true);
            setFeature("remote", v)
              .catch((e) => toasts.error(e))
              .finally(() => setBusy(false));
          }}
        />
        <p className="muted small">{t("settings.features.remoteHint")}</p>
      </section>
    </div>
  );
}
