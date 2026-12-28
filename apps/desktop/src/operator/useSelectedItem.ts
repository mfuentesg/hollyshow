import type { ServiceItem, ShowEntry, Slide, Song, SongSummary } from "@hollyshow/protocol";
import { useEffect, useState } from "react";
import { useApi } from "../api/context";
import { useOperator } from "./OperatorContext";
import { selectedEntry } from "./selection";

export interface SelectedItem {
  entry: ShowEntry | null;
  item: ServiceItem | null;
  songId: string | null;
  /** The song itself (arrangements, licence), once it is read. */
  song: Song | null;
  summary: SongSummary | undefined;
  liveIdx: number;
  prevIdx: number;
  /** The slide «Edit live» corrects: the last one touched, else the live, else the prepared. */
  editIdx: number;
  editSlide: Slide | undefined;
  touch: (index: number) => void;
}

/** The moment of the service on screen: its title is in the stage and its slides in the ribbon. */
export function useSelectedItem(): SelectedItem {
  const api = useApi();
  const op = useOperator();
  const { view } = op.p;
  const [song, setSong] = useState<Song | null>(null);
  const [touched, setTouched] = useState<number | null>(null);

  const entry = selectedEntry(op);
  const itemId = entry?.itemId ?? null;
  const item = op.playlist?.items.find((i) => i.id === itemId) ?? null;
  const songId = item?.content.kind === "song" ? item.content.songId : null;

  useEffect(() => {
    setSong(null);
    if (!songId) return;
    let alive = true;
    void api.query({ kind: "getSong", id: songId }).then((r) => alive && setSong(r.song));
    return () => {
      alive = false;
    };
  }, [api, songId, view.showRevision]);
  useEffect(() => setTouched(null), [itemId]);

  const liveIdx = itemId && view.live?.itemId === itemId ? view.live.slideIndex : -1;
  const prevIdx = itemId && view.preview?.itemId === itemId ? view.preview.slideIndex : -1;
  const editIdx = touched ?? (liveIdx >= 0 ? liveIdx : prevIdx >= 0 ? prevIdx : 0);
  return {
    entry,
    item,
    songId,
    song,
    summary: songId ? op.songs.find((s) => s.id === songId) : undefined,
    liveIdx,
    prevIdx,
    editIdx,
    editSlide: entry?.slides[editIdx],
    touch: setTouched,
  };
}
