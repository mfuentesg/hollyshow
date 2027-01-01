import { useEffect, useRef } from "react";

/**
 * Closes a popup with Esc while the focus is outside it (on the page, or on what opened it). From
 * inside a dialog, and while a modal one is up, the key is that dialog's.
 */
export function useStrayEscape(open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing) return;
      if ((e.target as Element | null)?.closest?.("[role=dialog]")) return;
      if (!document.querySelector(".hs-modal")) close.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
}
