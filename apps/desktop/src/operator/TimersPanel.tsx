import type { Timer, TimerKind } from "@hollyshow/protocol";
import {
  Button,
  IconButton,
  IconClose,
  IconPause,
  IconPlay,
  IconPlus,
  IconReset,
  IconTimer,
  Select,
  TextInput,
} from "@hollyshow/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNow } from "../hooks/useNow";
import { cmd } from "../lib/cmd";
import { uid } from "../lib/text";
import { formatDuration } from "../lib/schedule";
import { timerDisplaySecs, timerOvertime } from "../lib/timers";
import { useOperator } from "./OperatorContext";

/** Service timers: countdowns and stopwatches driven by the host clock. */
export function TimersPanel() {
  const { t } = useTranslation();
  const { p, send } = useOperator();
  const now = useNow(250);
  const [label, setLabel] = useState("");
  const [minutes, setMinutes] = useState("5");
  const [adding, setAdding] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const [kind, setKind] = useState<TimerKind>("countdown");

  const form = useRef<HTMLFormElement>(null);
  // In a short window the form opens below the fold.
  useEffect(() => {
    if (adding) form.current?.scrollIntoView?.({ block: "end" });
  }, [adding]);

  const add = () => {
    const timer: Timer = {
      id: uid("timer"),
      label: label.trim() || (kind === "countdown" ? t("timers.countdown") : t("timers.stopwatch")),
      kind,
      durationSecs: kind === "countdown" ? Math.max(1, Number(minutes) || 1) * 60 : 0,
      run: "stopped",
      startedAtMs: null,
      elapsedMs: 0,
    };
    void send(cmd.setTimer(timer));
    setLabel("");
    close();
  };
  const close = () => {
    setAdding(false);
    toggle.current?.focus();
  };

  const idle = p.view.timers.length === 0 && !adding;

  return (
    <section className="timers-panel" aria-label={t("timers.title")}>
      <div className={`timers__head${idle ? " is-idle" : ""}`}>
        <h2 className={idle ? "hs-sr-only" : "timers__title"}>{t("timers.title")}</h2>
        <Button
          ref={toggle}
          variant={adding ? "secondary" : "soft"}
          size={idle ? "md" : "sm"}
          icon={adding ? <IconClose /> : idle ? <IconTimer /> : <IconPlus />}
          aria-expanded={adding}
          onClick={() => setAdding(!adding)}
        >
          {adding ? t("common.cancel") : t(idle ? "timers.addOne" : "timers.add")}
        </Button>
      </div>
      {p.view.timers.length > 0 && (
        <ul className="timers">
          {p.view.timers.map((tm) => {
            const secs = timerDisplaySecs(tm, now);
            const over = timerOvertime(tm, now);
            const running = tm.run === "running";
            return (
              <li key={tm.id} className={`timer${running ? " is-running" : ""}`}>
                <span className="timer__text">
                  <span className="timer__label">{tm.label}</span>
                  <output
                    className={`num timer__time${over ? " overtime" : ""}`}
                    aria-label={t("timers.remaining", { label: tm.label })}
                  >
                    {formatDuration(secs)}
                  </output>
                </span>
                <IconButton
                  size="sm"
                  onClick={() => void send(running ? cmd.pauseTimer(tm.id) : cmd.startTimer(tm.id))}
                  aria-label={t(running ? "timers.pause" : "timers.start", { label: tm.label })}
                  title={t(running ? "timers.pauseShort" : "timers.startShort")}
                >
                  {running ? <IconPause size={15} /> : <IconPlay size={15} />}
                </IconButton>
                <IconButton
                  size="sm"
                  variant="ghost"
                  onClick={() => void send(cmd.resetTimer(tm.id))}
                  aria-label={t("timers.reset", { label: tm.label })}
                  title={t("timers.resetShort")}
                >
                  <IconReset size={15} />
                </IconButton>
                <IconButton
                  size="sm"
                  variant="ghost"
                  aria-label={t("timers.remove", { label: tm.label })}
                  onClick={() => void send(cmd.removeTimer(tm.id))}
                >
                  <IconClose size={15} />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
      {adding && (
        <form
          ref={form}
          className="timer-form"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.stopPropagation();
            close();
          }}
        >
          <TextInput
            autoFocus
            aria-label={t("timers.label")}
            placeholder={t("timers.label")}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <Select
            aria-label={t("timers.kind")}
            value={kind}
            onChange={(e) => setKind(e.target.value as TimerKind)}
          >
            <option value="countdown">{t("timers.countdown")}</option>
            <option value="stopwatch">{t("timers.stopwatch")}</option>
          </Select>
          {kind === "countdown" && (
            <label className="timer-form__minutes">
              <TextInput
                aria-label={t("timers.minutes")}
                inputMode="numeric"
                mono
                value={minutes}
                onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ""))}
              />
              <span className="muted small">min</span>
            </label>
          )}
          <Button type="submit" variant="primary">
            {t("timers.add")}
          </Button>
        </form>
      )}
    </section>
  );
}
