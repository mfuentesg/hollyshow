import { Button, Modal } from "@hollyshow/ui";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { UNSAFE_NavigationContext, createPath, useLocation } from "react-router-dom";
import { useHost } from "../api/context";
import { useHostEvents } from "../hooks/useHostEvents";

/** Saves what is open; false when it could not be saved. */
type Save = () => Promise<boolean>;

interface Unsaved {
  /** The editor with unsaved edits says how to save them (null: nothing to lose). */
  watch: (save: Save | null) => void;
  /** Runs `action`, asking first when it would lose unsaved edits. */
  leave: (action: () => void) => void;
}

const Ctx = createContext<Unsaved | null>(null);

/**
 * Asks before unsaved edits are lost. It stands between every link of the operator window and the
 * router, so tabs, lists, the palette and the keyboard are all covered from one place. The
 * router's own `useBlocker` needs a data router, which this app does not use.
 */
export function UnsavedProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const router = useContext(UNSAFE_NavigationContext);
  const here = useRef("");
  here.current = createPath(useLocation());
  const saveRef = useRef<Save | null>(null);
  const [asking, setAsking] = useState<{ action: () => void } | null>(null);
  const [saving, setSaving] = useState(false);

  const host = useHost();
  const watch = useCallback(
    (save: Save | null) => {
      saveRef.current = save;
      // The window's close button and Cmd+Q do not go through the router: the host has to know.
      void host.setUnsaved(save !== null);
    },
    [host],
  );
  const leave = useCallback((action: () => void) => {
    if (saveRef.current) setAsking({ action });
    else action();
  }, []);

  useHostEvents({ closeUnsaved: () => leave(() => void host.quitApp()) });

  const guarded = useMemo(() => {
    const { navigator } = router;
    const wrap =
      (go: typeof navigator.push): typeof navigator.push =>
      (to, state, opts) => {
        const path = typeof to === "string" ? to : createPath(to);
        if (path === here.current) go.call(navigator, to, state, opts);
        else leave(() => go.call(navigator, to, state, opts));
      };
    return {
      ...router,
      navigator: Object.assign(Object.create(navigator) as typeof navigator, {
        push: wrap(navigator.push),
        replace: wrap(navigator.replace),
      }),
    };
  }, [router, leave]);

  const go = () => {
    const action = asking?.action;
    saveRef.current = null;
    setAsking(null);
    action?.();
  };
  const saveAndGo = async () => {
    setSaving(true);
    const ok = (await saveRef.current?.()) ?? true;
    setSaving(false);
    if (ok) go();
    else setAsking(null);
  };

  const value = useMemo(() => ({ watch, leave }), [watch, leave]);
  return (
    <Ctx.Provider value={value}>
      <UNSAFE_NavigationContext.Provider value={guarded}>
        {children}
      </UNSAFE_NavigationContext.Provider>
      {asking && (
        <Modal
          title={t("unsaved.title")}
          width={480}
          align="center"
          closeLabel={t("unsaved.stay")}
          onClose={() => setAsking(null)}
          footer={
            <>
              <Button data-autofocus disabled={saving} onClick={() => setAsking(null)}>
                {t("unsaved.stay")}
              </Button>
              <Button variant="danger" disabled={saving} onClick={go}>
                {t("unsaved.discard")}
              </Button>
              <Button variant="primary" disabled={saving} onClick={() => void saveAndGo()}>
                {t("common.save")}
              </Button>
            </>
          }
        >
          <p className="confirm__text">{t("unsaved.detail")}</p>
        </Modal>
      )}
    </Ctx.Provider>
  );
}

/** Keeps the unsaved edits of an editor from being lost. `settled` lets the editor itself move on
    after saving or deleting; `leave` is for changes that are not a navigation. */
export function useUnsaved(dirty: boolean, save: Save) {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useUnsaved must be used inside <UnsavedProvider>");
  const { watch, leave } = ctx;
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (!dirty) return;
    watch(() => saveRef.current());
    return () => watch(null);
  }, [dirty, watch]);
  const settled = useCallback(() => watch(null), [watch]);
  return { leave, settled };
}
