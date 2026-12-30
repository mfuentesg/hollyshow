import type { TextAlign, AnimatedStyle, Theme, TransitionKind } from "@hollyshow/protocol";
import { defaultTheme } from "@hollyshow/slide-renderer";
import { Button, Field, IconImage, Select, SwitchRow, TextInput } from "@hollyshow/ui";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { clamp } from "../../lib/text";

const STYLES: AnimatedStyle[] = [
  "aurora",
  "lights",
  "silk",
  "mist",
  "stars",
  "nebula",
  "water",
  "crystals",
];
/** What a theme gets when it turns animated: the night colours. */
const ANIMATED: Theme["background"] = {
  kind: "animated",
  style: "aurora",
  base: "#0B1A2E",
  glow: "#1F4E8C",
  accent: "#5B3FA8",
  dim: 0.35,
};

const FONTS = [
  "Archivo",
  "Instrument Sans",
  "JetBrains Mono",
  "Georgia",
  "Arial",
  "Verdana",
  "Times New Roman",
];
const TRANSITIONS: TransitionKind[] = [
  "cut",
  "fade",
  "crossfade",
  "slide",
  "zoom",
  "blur",
  "shader",
];
const ALIGNS: TextAlign[] = ["left", "center", "right"];

export const THEME_TABS = ["background", "font", "margins", "transition"] as const;
export type ThemeTab = (typeof THEME_TABS)[number];

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const hex = value.slice(0, 7);
  return (
    <Field label={label}>
      {(id) => (
        <span className="color-field">
          <input id={id} type="color" value={hex} onChange={(e) => onChange(e.target.value)} />
          <span className="num" aria-hidden="true">
            {hex.toUpperCase()}
          </span>
        </span>
      )}
    </Field>
  );
}

/** A number within limits. What is being typed is left alone: it counts once it is within them, and
    on leaving the field it is brought to the nearest one. */
function NumberField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Field label={label}>
      {(id) => (
        <TextInput
          id={id}
          type="number"
          mono
          min={min}
          max={max}
          step={step}
          value={draft ?? value}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = parseFloat(e.target.value);
            if (n >= min && n <= max) onChange(n);
          }}
          onBlur={() => {
            const n = parseFloat(draft ?? "");
            if (Number.isFinite(n) && clamp(n, min, max) !== value) onChange(clamp(n, min, max));
            setDraft(null);
          }}
        />
      )}
    </Field>
  );
}

/** What a theme is made of, one group at a time. */
export function ThemeControls({
  theme,
  tab,
  onTab,
  onEdit,
  onPickImage,
}: {
  theme: Theme;
  tab: ThemeTab;
  onTab: (tab: ThemeTab) => void;
  /** Edits with the same key in a row are undone together. */
  onEdit: (patch: Partial<Theme>, key?: string) => void;
  onPickImage: () => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const { background: bg, font, margins, transition } = theme;
  const setFont = (patch: Partial<Theme["font"]>, key?: string) =>
    onEdit({ font: { ...font, ...patch } }, key);
  const setTransition = (patch: Partial<Theme["transition"]>, key?: string) =>
    onEdit({ transition: { ...transition, ...patch } }, key);
  const known =
    bg.kind === "color" || bg.kind === "gradient" || bg.kind === "image" || bg.kind === "animated";

  return (
    <section className="theme-controls" aria-label={t("themes.controls")}>
      <div
        className="hs-tabs"
        role="tablist"
        aria-label={t("themes.controls")}
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          const n = THEME_TABS.length;
          const next = THEME_TABS[(THEME_TABS.indexOf(tab) + step + n) % n]!;
          onTab(next);
          document.getElementById(`${id}-${next}`)?.focus();
        }}
      >
        {THEME_TABS.map((k) => (
          <button
            key={k}
            id={`${id}-${k}`}
            type="button"
            role="tab"
            className="hs-tab"
            aria-selected={k === tab}
            aria-controls={`${id}-panel`}
            tabIndex={k === tab ? 0 : -1}
            onClick={() => onTab(k)}
          >
            {t(`themes.tabs.${k}`)}
          </button>
        ))}
      </div>

      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-${tab}`}
        className="theme-controls__panel"
        key={tab}
      >
        {tab === "background" && (
          <>
            <div className="song-fields">
              <Field label={t("themes.backgroundKind")} className="span-2">
                {(fid) => (
                  <Select
                    id={fid}
                    value={known ? bg.kind : "other"}
                    onChange={(e) => {
                      const kind = e.target.value;
                      // The image comes from the bank or the library: pick it before switching.
                      if (kind === "image") return onPickImage();
                      if (kind === "animated") return onEdit({ background: ANIMATED });
                      onEdit({
                        background:
                          kind === "gradient"
                            ? { kind: "gradient", from: "#0B1A2E", to: "#0F1115", angleDeg: 180 }
                            : {
                                kind: "color",
                                color: bg.kind === "gradient" ? bg.from : "#0F1115",
                              },
                      });
                    }}
                  >
                    <option value="color">{t("themes.bg.color")}</option>
                    <option value="gradient">{t("themes.bg.gradient")}</option>
                    <option value="image">{t("themes.bg.image")}</option>
                    <option value="animated">{t("themes.bg.animated")}</option>
                    {!known && <option value="other">{t(`themes.bg.${bg.kind}`)}</option>}
                  </Select>
                )}
              </Field>
              {bg.kind === "color" && (
                <ColorField
                  label={t("themes.bg.color")}
                  value={bg.color}
                  onChange={(color) => onEdit({ background: { kind: "color", color } }, "bg")}
                />
              )}
              {bg.kind === "gradient" && (
                <>
                  <ColorField
                    label={t("themes.gradFrom")}
                    value={bg.from}
                    onChange={(from) => onEdit({ background: { ...bg, from } }, "bg-from")}
                  />
                  <ColorField
                    label={t("themes.gradTo")}
                    value={bg.to}
                    onChange={(to) => onEdit({ background: { ...bg, to } }, "bg-to")}
                  />
                  <NumberField
                    label={t("themes.gradAngle")}
                    min={0}
                    max={360}
                    value={bg.angleDeg}
                    onChange={(angleDeg) => onEdit({ background: { ...bg, angleDeg } }, "bg-angle")}
                  />
                </>
              )}
              {bg.kind === "animated" && (
                <>
                  <Field label={t("themes.animated.motion")} className="span-2">
                    {(fid) => (
                      <Select
                        id={fid}
                        value={bg.style}
                        onChange={(e) =>
                          onEdit({
                            background: { ...bg, style: e.target.value as AnimatedStyle },
                          })
                        }
                      >
                        {STYLES.map((s) => (
                          <option key={s} value={s}>
                            {t(`themes.animated.styles.${s}`)}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  {(["base", "glow", "accent"] as const).map((k) => (
                    <ColorField
                      key={k}
                      label={t(`themes.animated.${k}`)}
                      value={bg[k]}
                      onChange={(v) => onEdit({ background: { ...bg, [k]: v } }, `bg-${k}`)}
                    />
                  ))}
                  <NumberField
                    label={t("themes.animated.dim")}
                    min={0}
                    max={70}
                    value={Math.round(bg.dim * 100)}
                    onChange={(v) => onEdit({ background: { ...bg, dim: v / 100 } }, "bg-dim")}
                  />
                </>
              )}
              {bg.kind === "image" && (
                <NumberField
                  label={t("themes.blur")}
                  min={0}
                  max={40}
                  value={bg.blurPx}
                  onChange={(blurPx) => onEdit({ background: { ...bg, blurPx } }, "bg-blur")}
                />
              )}
            </div>
            {bg.kind === "image" && (
              <div className="switches">
                <SwitchRow
                  label={t("themes.kenBurns")}
                  checked={bg.kenBurns}
                  onChange={(kenBurns) => onEdit({ background: { ...bg, kenBurns } })}
                />
              </div>
            )}
            <Button icon={<IconImage />} onClick={onPickImage}>
              {t("themes.pickImage")}
            </Button>
          </>
        )}

        {tab === "font" && (
          <>
            <div className="song-fields">
              <Field label={t("themes.fontFamily")}>
                {(fid) => (
                  <Select
                    id={fid}
                    value={font.family}
                    onChange={(e) => setFont({ family: e.target.value })}
                  >
                    {[...new Set([font.family, ...FONTS])].map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label={t("themes.weight")}>
                {(fid) => (
                  <Select
                    id={fid}
                    value={font.weight}
                    onChange={(e) => setFont({ weight: Number(e.target.value) })}
                  >
                    {[...new Set([font.weight, 400, 500, 600, 700, 800])]
                      .sort((a, b) => a - b)
                      .map((w) => (
                        <option key={w} value={w}>
                          {t(`themes.weights.${w}`, { defaultValue: String(w) })}
                        </option>
                      ))}
                  </Select>
                )}
              </Field>
              <ColorField
                label={t("themes.textColor")}
                value={theme.textColor}
                onChange={(textColor) => onEdit({ textColor }, "textColor")}
              />
              <Field label={t("themes.align")}>
                {(fid) => (
                  <Select
                    id={fid}
                    value={theme.align}
                    onChange={(e) => onEdit({ align: e.target.value as TextAlign })}
                  >
                    {ALIGNS.map((a) => (
                      <option key={a} value={a}>
                        {t(`themes.aligns.${a}`)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <NumberField
                label={t("themes.maxPx")}
                min={font.minPx}
                max={400}
                value={font.maxPx}
                onChange={(maxPx) => setFont({ maxPx }, "max")}
              />
              <NumberField
                label={t("themes.minPx")}
                min={8}
                max={font.maxPx}
                value={font.minPx}
                onChange={(minPx) => setFont({ minPx }, "min")}
              />
              <NumberField
                label={t("themes.lineHeight")}
                min={0.8}
                max={2}
                step={0.05}
                value={font.lineHeight}
                onChange={(lineHeight) => setFont({ lineHeight }, "lh")}
              />
              <NumberField
                label={t("themes.maxLines")}
                min={1}
                max={12}
                value={theme.maxLinesPerSlide}
                onChange={(n) => onEdit({ maxLinesPerSlide: Math.round(n) }, "lines")}
              />
            </div>
            <div className="switches">
              <SwitchRow
                label={t("themes.shadow")}
                checked={theme.shadow !== null}
                onChange={(v) => onEdit({ shadow: v ? defaultTheme.shadow : null })}
              />
              <SwitchRow
                label={t("themes.uppercase")}
                checked={font.uppercase}
                onChange={(uppercase) => setFont({ uppercase })}
              />
              <SwitchRow
                label={t("themes.italic")}
                checked={font.italic}
                onChange={(italic) => setFont({ italic })}
              />
              <SwitchRow
                label={t("themes.uniformSize")}
                checked={font.uniformSize}
                onChange={(uniformSize) => setFont({ uniformSize })}
              />
            </div>
          </>
        )}

        {tab === "margins" && (
          <>
            <p className="muted">{t("themes.marginsHint")}</p>
            <div className="song-fields">
              {(["top", "bottom", "left", "right"] as const).map((side) => (
                <NumberField
                  key={side}
                  label={`${t(`themes.margin.${side}`)} (%)`}
                  min={0}
                  max={40}
                  value={margins[side]}
                  onChange={(v) => onEdit({ margins: { ...margins, [side]: v } }, `m-${side}`)}
                />
              ))}
            </div>
            <div className="switches">
              <SwitchRow
                label={t("themes.showCopyright")}
                checked={theme.showCopyright}
                onChange={(v) => onEdit({ showCopyright: v })}
              />
              <SwitchRow
                label={t("themes.showVersion")}
                checked={theme.showBibleVersionLabel}
                onChange={(v) => onEdit({ showBibleVersionLabel: v })}
              />
            </div>
          </>
        )}

        {tab === "transition" && (
          <>
            <div className="song-fields">
              <Field label={t("themes.transitionKind")}>
                {(fid) => (
                  <Select
                    id={fid}
                    value={transition.kind}
                    onChange={(e) => setTransition({ kind: e.target.value as TransitionKind })}
                  >
                    {TRANSITIONS.map((k) => (
                      <option key={k} value={k}>
                        {t(`themes.transitions.${k}`)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <NumberField
                label={t("themes.duration")}
                min={0}
                max={3000}
                step={50}
                value={transition.durationMs}
                onChange={(n) => setTransition({ durationMs: Math.round(n) }, "dur")}
              />
            </div>
            <div className="switches">
              <SwitchRow
                label={t("themes.lineByLine")}
                checked={transition.lineByLine}
                onChange={(lineByLine) => setTransition({ lineByLine })}
              />
            </div>
          </>
        )}
      </div>
    </section>
  );
}
