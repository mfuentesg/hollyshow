import type { Song } from "@hollyshow/protocol";
import { Button, IconButton, IconEdit, IconPlus, IconTrash } from "@hollyshow/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { addArrangement, removeArrangement, updateArrangement } from "../../lib/songOps";

/** The arrangements of a song: pick one, name it, add or remove. */
export function ArrangementTabs({
  song,
  current,
  onPick,
  onEdit,
}: {
  song: Song;
  current: string | null;
  onPick: (id: string | null) => void;
  onEdit: (song: Song) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState<string | null>(null);
  const active = song.arrangements.find((a) => a.id === current);
  const rename = () => {
    const next = name?.trim();
    if (active && next && next !== active.name)
      onEdit(updateArrangement(song, active.id, { name: next }));
    setName(null);
  };
  return (
    <div className="arr-tabs" role="group" aria-label={t("songs.arrangementPick")}>
      {song.arrangements.map((a) =>
        a.id === current && name !== null ? (
          <input
            key={a.id}
            className="hs-input arr-tabs__name"
            autoFocus
            aria-label={t("songs.arrangementNameLabel")}
            value={name}
            size={Math.max(8, name.length)}
            onFocus={(e) => e.target.select()}
            onChange={(e) => setName(e.target.value)}
            onBlur={rename}
            onKeyDown={(e) => {
              if (e.key === "Enter") rename();
              else if (e.key === "Escape") setName(null);
              else return;
              e.preventDefault();
              e.stopPropagation();
            }}
          />
        ) : (
          <button
            key={a.id}
            type="button"
            className="arr-tab"
            aria-pressed={a.id === current}
            onClick={() => onPick(a.id)}
            onDoubleClick={() => setName(a.name)}
          >
            {a.name || "—"}
          </button>
        ),
      )}
      {active && name === null && (
        <>
          <IconButton
            variant="ghost"
            aria-label={t("songs.arrangementRename", { name: active.name })}
            title={t("songs.arrangementRenameShort")}
            onClick={() => setName(active.name)}
          >
            <IconEdit size={14} />
          </IconButton>
          {song.arrangements.length > 1 && (
            <IconButton
              variant="ghost"
              aria-label={t("songs.arrangementRemove", { name: active.name })}
              title={t("songs.arrangementRemoveShort")}
              onClick={() => {
                onEdit(removeArrangement(song, active.id));
                onPick(null);
              }}
            >
              <IconTrash size={14} />
            </IconButton>
          )}
        </>
      )}
      <Button
        variant="soft"
        size="sm"
        icon={<IconPlus />}
        aria-label={t("songs.newArrangement")}
        onClick={() => {
          const r = addArrangement(
            song,
            t("songs.arrangementName", { n: song.arrangements.length + 1 }),
          );
          onEdit(r.song);
          onPick(r.arrangement.id);
        }}
      >
        {t("songs.arrangement")}
      </Button>
    </div>
  );
}
