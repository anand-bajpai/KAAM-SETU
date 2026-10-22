import { useEffect, useRef } from "react";
import { FiX } from "react-icons/fi";
import { useI18n } from "./i18n/useI18n";

const SHEET_KEY = "kaamsetuSheet";

/**
 * Slide-up panel with a dimmed backdrop. Closes on backdrop tap, Escape, or
 * Android/browser Back. Back closes the sheet rather than leaving the page.
 * Focus moves into the sheet when it opens and returns to the opener on close.
 */
function BottomSheet({ open, onClose, title, children }) {
  const { t } = useI18n();
  const onCloseRef = useRef(onClose);
  const dialogRef = useRef(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // Back button: one history entry while the sheet is open.
  useEffect(() => {
    if (!open) return undefined;
    window.history.pushState({ ...window.history.state, [SHEET_KEY]: true }, "");
    let closedByBack = false;
    const onPop = () => {
      closedByBack = true;
      onCloseRef.current?.();
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      // Closed from the page (not by Back): remove the entry this sheet added.
      if (!closedByBack) window.history.back();
    };
  }, [open]);

  // Escape closes; body scroll is locked while open.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onCloseRef.current?.();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  // Keyboard and screen-reader focus: move into the dialog, then give focus back to whatever opened it.
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    dialogRef.current?.focus();
    return () => {
      if (opener && typeof opener.focus === "function") opener.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <button
        type="button"
        aria-label={t("common.close")}
        onClick={() => onCloseRef.current?.()}
        className="absolute inset-0 bg-navy-900/50 backdrop-blur-[1px]"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative w-full max-w-[430px] animate-sheet-up rounded-t-3xl bg-white px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-3 shadow-card outline-none"
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-300" aria-hidden="true" />
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-navy-800">{title}</h2>
          <button
            type="button"
            onClick={() => onCloseRef.current?.()}
            aria-label={t("common.close")}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-slate-600"
          >
            <FiX className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export default BottomSheet;
