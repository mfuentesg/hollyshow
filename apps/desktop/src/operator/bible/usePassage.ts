import type { Passage, Verse } from "@hollyshow/protocol";
import { useEffect, useState } from "react";
import { useApi } from "../../api/context";

/** Verses of each version, by code. */
export type Texts = Record<string, Verse[]>;

/** The text of a passage in each version. Null until it is here, so that what belongs to another
    passage is never drawn. */
export function usePassage(passage: Passage | null, versions: string[]): Texts | null {
  const api = useApi();
  const key = passage ? `${JSON.stringify(passage)}|${versions.join()}` : "";
  const [loaded, setLoaded] = useState<{ key: string; texts: Texts } | null>(null);
  useEffect(() => {
    if (!passage) return;
    let alive = true;
    void Promise.all(
      versions.map((version) =>
        api
          .query({ kind: "getPassage", version, passage })
          .then((r) => [version, r.verses] as const),
      ),
    ).then((rs) => alive && setLoaded({ key, texts: Object.fromEntries(rs) }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, key]);
  return loaded?.key === key ? loaded.texts : null;
}
