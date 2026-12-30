import {
  Button,
  EmptyState,
  IconButton,
  IconCalendar,
  IconCopy,
  IconDown,
  IconEdit,
  IconGrip,
  IconMusic,
  IconPlus,
  IconRedo,
  IconTrash,
  IconUndo,
  IconUp,
} from "@hollyshow/ui";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { useNow } from "../hooks/useNow";
import { duplicateItem, moveItem, removeItem } from "../lib/playlistOps";
import { formatClock, formatDuration, schedule, totalDuration } from "../lib/schedule";
import { cmd } from "../lib/cmd";
import { Clock } from "./Clock";
import { AddItemDialog } from "./AddItemDialog";
import { describeItem } from "./describe";
import { ItemEditDialog } from "./ItemEditDialog";
import { useOperator } from "./OperatorContext";
import { TemplateDialog } from "./TemplateDialog";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const MOD = isMac ? "⌘" : "Ctrl+";
const SHIFT_MOD = isMac ? "⇧⌘" : "Ctrl+Shift+";

/** «Orden del culto», as a line of time under the clock: start and end, drag and drop reorder, per-item actions. */
export function ServiceOrderPanel() {
  const { t } = useTranslation();
  const op = useOperator();
  const nav = useNavigate();
  const { playlist, p, songs, editPlaylist, selectedItemId, selectItem, send } = op;
  const [dialog, setDialog] = useState<null | "add" | "template" | { edit: string }>(null);
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);
  const now = useNow(1000);

  const items = playlist?.items ?? [];
  const rows = schedule(items, op.startSecs);
  const liveId = p.view.live?.itemId ?? null;
  const liveAt = items.findIndex((i) => i.id === liveId);
  const clock = p.view.itemClock;
  const overtimeMs = clock ? Math.max(0, now - clock.startedAtMs - clock.plannedSecs * 1000) : 0;
  const elapsedSecs = clock ? Math.max(0, (now - clock.startedAtMs) / 1000) : 0;
  const total = totalDuration(items);
  const locked = p.view.serviceMode;
  const savedAgo = op.savedAt ? Math.max(0, Math.round((now - op.savedAt) / 1000)) : null;

  // The moment on air stays in sight of a long service.
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.children[liveAt]?.scrollIntoView?.({ block: "nearest" });
  }, [liveAt]);
  // So does the one just chosen, from here or from the search box.
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [selectedItemId, items.length]);

  const editing =
    typeof dialog === "object" && dialog !== null
      ? items.find((i) => i.id === dialog.edit)
      : undefined;

  return (
    <aside className="panel panel--left timeline" aria-label={t("service.title")}>
      <div className="now">
        <Clock className="now__clock" />
        <div className="now__plan">
          <label>
            <span>{t("service.startsAt")}</span>
            <input
              type="time"
              className="now__start num"
              value={formatClock(op.startSecs)}
              onChange={(e) => e.target.value && op.setStartTime(e.target.value)}
              title={t("service.startsAtHint")}
            />
          </label>
          {playlist && (
            <span>{t("service.ends", { time: formatClock(op.startSecs + total) })}</span>
          )}
        </div>
      </div>

      <div className="service-head">
        <div className="service-head__title">
          <h2>{playlist?.name ?? t("service.title")}</h2>
          {playlist && (
            <span className="muted small">
              {playlist.isTemplate ? `${t("service.templateTag")} · ` : ""}
              {t("service.total", { time: formatDuration(total) })} ·{" "}
              {savedAgo === null ? t("service.notEdited") : t("service.saved", { secs: savedAgo })}
            </span>
          )}
        </div>
        <IconButton
          variant="ghost"
          aria-label={t("common.undo")}
          title={`${t("common.undo")} (${MOD}Z)`}
          disabled={!op.canUndo}
          onClick={op.undo}
        >
          <IconUndo />
        </IconButton>
        <IconButton
          variant="ghost"
          aria-label={t("common.redo")}
          title={`${t("common.redo")} (${SHIFT_MOD}Z)`}
          disabled={!op.canRedo}
          onClick={op.redo}
        >
          <IconRedo />
        </IconButton>
      </div>

      {!playlist && (
        <EmptyState
          icon={<IconCalendar size={20} />}
          action={
            <>
              <Button icon={<IconMusic />} variant="primary" onClick={() => nav("/operator/songs")}>
                {t("service.pickSong")}
              </Button>
              <Button icon={<IconCalendar />} onClick={() => setDialog("template")}>
                {t("service.openOrCreate")}
              </Button>
            </>
          }
        >
          {t("service.noService")}
        </EmptyState>
      )}

      <ul ref={list} className="order" aria-label={t("service.title")}>
        {items.map((it, i) => {
          const live = it.id === liveId;
          const sel = it.id === selectedItemId;
          const row = rows[i]!;
          const isHeader = it.content.kind === "header";
          const timed = live && clock && clock.itemId === it.id;
          return (
            <li
              key={it.id}
              className={[
                "order-item",
                live && "is-live",
                i < liveAt && "is-past",
                sel && "is-selected",
                isHeader && "is-header",
                drag?.over === i &&
                  drag.from !== i &&
                  (drag.from < i ? "drop-after" : "drop-before"),
              ]
                .filter(Boolean)
                .join(" ")}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", it.id);
                setDrag({ from: i, over: null });
              }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                if (drag.over !== i) setDrag({ ...drag, over: i });
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) editPlaylist((pl) => moveItem(pl, drag.from, i));
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
              onKeyDown={(e) => {
                if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
                  e.preventDefault();
                  e.stopPropagation();
                  editPlaylist((pl) => moveItem(pl, i, i + (e.key === "ArrowUp" ? -1 : 1)));
                } else if (
                  e.key === "Delete" &&
                  e.target === e.currentTarget.querySelector(".order-item__main")
                ) {
                  editPlaylist((pl) => removeItem(pl, it.id));
                }
              }}
            >
              <button
                type="button"
                className="order-item__main"
                aria-current={sel ? "true" : undefined}
                onClick={() => selectItem(it.id)}
                onDoubleClick={() => {
                  selectItem(it.id);
                  void send(cmd.showItem(it.id, "live"));
                }}
              >
                <span className="order-item__time num">
                  {!isHeader && formatClock(row.startSecs)}
                </span>
                <span className="order-item__node" aria-hidden="true">
                  <IconGrip size={14} />
                </span>
                <span className="order-item__text">
                  <span className="order-item__title">{it.title}</span>
                  {live ? (
                    <span className="order-item__live">
                      {timed
                        ? t(overtimeMs > 0 ? "service.liveOver" : "service.liveClock", {
                            time: formatDuration(overtimeMs > 0 ? overtimeMs / 1000 : elapsedSecs),
                            planned: formatDuration(clock.plannedSecs),
                          })
                        : t("operator.live")}
                    </span>
                  ) : (
                    <span className="order-item__sub">
                      {describeItem(it, songs, t).replace(`${it.title} · `, "")}
                    </span>
                  )}
                  {timed && clock.plannedSecs > 0 && (
                    <span
                      className={`order-item__bar${overtimeMs > 0 ? " is-over" : ""}`}
                      aria-hidden="true"
                    >
                      <span
                        style={{
                          transform: `scaleX(${Math.min(1, elapsedSecs / clock.plannedSecs)})`,
                        }}
                      />
                    </span>
                  )}
                </span>
              </button>
              <span className="order-item__actions">
                <IconButton
                  variant="ghost"
                  size="sm"
                  aria-label={t("service.moveUp", { title: it.title })}
                  disabled={i === 0}
                  onClick={() => editPlaylist((pl) => moveItem(pl, i, i - 1))}
                >
                  <IconUp size={14} />
                </IconButton>
                <IconButton
                  variant="ghost"
                  size="sm"
                  aria-label={t("service.moveDown", { title: it.title })}
                  disabled={i === items.length - 1}
                  onClick={() => editPlaylist((pl) => moveItem(pl, i, i + 1))}
                >
                  <IconDown size={14} />
                </IconButton>
                <IconButton
                  variant="ghost"
                  size="sm"
                  aria-label={t("service.edit", { title: it.title })}
                  onClick={() => setDialog({ edit: it.id })}
                >
                  <IconEdit size={14} />
                </IconButton>
                <IconButton
                  variant="ghost"
                  size="sm"
                  aria-label={t("service.duplicate", { title: it.title })}
                  onClick={() => editPlaylist((pl) => duplicateItem(pl, it.id))}
                >
                  <IconCopy size={14} />
                </IconButton>
                <IconButton
                  variant="ghost"
                  size="sm"
                  aria-label={t("service.remove", { title: it.title })}
                  disabled={live && locked}
                  onClick={() => editPlaylist((pl) => removeItem(pl, it.id))}
                >
                  <IconTrash size={14} />
                </IconButton>
              </span>
            </li>
          );
        })}
      </ul>

      {playlist && (
        <div className="service-tools">
          <Button
            variant="soft"
            icon={<IconPlus />}
            aria-label={t("service.addItem")}
            onClick={() => setDialog("add")}
          >
            {t("service.add")}
          </Button>
          <Button icon={<IconCalendar />} onClick={() => setDialog("template")}>
            {t("service.templates")}
          </Button>
        </div>
      )}

      {dialog === "add" && <AddItemDialog onClose={() => setDialog(null)} />}
      {dialog === "template" && <TemplateDialog onClose={() => setDialog(null)} />}
      {editing && <ItemEditDialog item={editing} onClose={() => setDialog(null)} />}
    </aside>
  );
}
