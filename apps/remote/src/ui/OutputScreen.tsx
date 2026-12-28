import type { Theme } from "@hollyshow/protocol";
import { SlideView, frameFor, pickTheme, type MediaResolver } from "@hollyshow/slide-renderer";
import { useEffect, useMemo, useState } from "react";
import { keepAwake } from "../net/device";
import { useRemote } from "../state/RemoteContext";
import { Logo } from "./common";

const VIDEO_EXT = /\.(mp4|m4v|webm|mov|ogv)(\?|$)/i;

/** Media of the library is served by the host over HTTP (`/media/<id>`); a TV has no `hollyshow-media://`. */
const resolveMedia: MediaResolver = (id) => ({
  url: `/media/${encodeURIComponent(id)}`,
  kind: VIDEO_EXT.test(id) ? "video" : "image",
});

/** `/output/<id>` -> `<id>`; null for any other path. The two OBS pages keep their own server route. */
export function outputIdFromPath(pathname: string): string | null {
  const m = /^\/output\/([\w-]{1,64})\/?$/.exec(pathname);
  return m ? m[1]! : null;
}

/**
 * A TV or monitor driven over the network (`/output/<id>`): the same renderer as the projector
 * window, fed by the stage connection. Like the projector it is "dumb" on purpose: it keeps the
 * last state it received (a dropped Wi-Fi never blanks the screen), shows no chrome and no errors.
 */
export function OutputScreen({ id }: { id: string }) {
  const { client, session } = useRemote();
  const [themes, setThemes] = useState<Theme[]>([]);
  const view = session.view;

  useEffect(() => keepAwake(), []);

  // Themes: load once the connection is up, again after every reconnect, and when the library says
  // themes/media changed.
  useEffect(() => {
    let alive = true;
    const load = () => {
      client
        .query({ kind: "listThemes" })
        .then((r) => alive && setThemes(r.items))
        .catch(() => {
          /* keep the cached themes; the next reconnect retries */
        });
    };
    load();
    const offStatus = client.onConnection((s) => s === "open" && load());
    const offUpdates = client.subscribe((u) => {
      if (u.events.some((e) => e.kind === "libraryChanged" && e.scope !== "songs")) load();
    });
    return () => {
      alive = false;
      offStatus();
      offUpdates();
    };
  }, [client]);

  const frame = view ? frameFor(view, id) : null;
  const cue = frame?.cue ?? null;
  const theme = useMemo(
    () => pickTheme(themes, cue?.slide.themeId, frame?.themeId),
    [themes, cue?.slide.themeId, frame?.themeId],
  );
  const transparent = frame?.kind === "lowerThird";

  return (
    <div
      className="output-root"
      style={{
        position: "fixed",
        inset: 0,
        cursor: "none",
        userSelect: "none",
        background: transparent ? "transparent" : "#000",
      }}
      onContextMenu={(e) => e.preventDefault()}
      data-output={id}
    >
      {frame && (
        <SlideView
          slide={cue?.slide ?? null}
          theme={theme}
          transparent={transparent}
          hideText={!frame.showText}
          blackout={frame.blackout}
          showLogo={frame.logo}
          logo={<Logo size={Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.28)} />}
          background={frame.background}
          media={frame.media}
          overlay={frame.overlay}
          resolveMedia={resolveMedia}
        />
      )}
    </div>
  );
}
