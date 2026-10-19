import { useEffect, useState } from "react";
import { FiNavigation, FiMapPin } from "react-icons/fi";
import BottomSheet from "./BottomSheet";
import { useUserLocation } from "../context/LocationContext";

/**
 * "What's your location?" sheet. Opens from the location pill on Home.
 * Primary: auto-detect with GPS. Secondary: type an area and city.
 */
function LocationSheet({ open, onClose }) {
  const { location, status, detect, setManual } = useUserLocation();
  const [text, setText] = useState("");
  const [asked, setAsked] = useState(false);
  const [manualError, setManualError] = useState("");

  // Close once a GPS request we started has finished successfully.
  useEffect(() => {
    if (asked && status === "idle") {
      setAsked(false);
      onClose?.();
    }
  }, [asked, status, onClose]);

  const useCurrent = () => {
    setAsked(true);
    detect();
  };

  const saveManual = (e) => {
    e.preventDefault();
    setManualError("");
    if (setManual(text)) {
      setText("");
      onClose?.();
    } else {
      setManualError("Area aur city likhein, jaise: Lajpat Nagar, New Delhi");
    }
  };

  const statusMessage =
    status === "detecting"
      ? "Aapki location dhoondh rahe hain…"
      : status === "denied"
        ? "Location ki permission band hai. Browser settings mein allow karein ya neeche manually likhein."
        : status === "error"
          ? "Location nahi mili. Neeche manually likhein."
          : "";

  return (
    <BottomSheet open={open} onClose={onClose} title="Service location">
      {location && (
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-navy-50 p-3">
          <FiMapPin className="mt-0.5 h-5 w-5 shrink-0 text-navy-800" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-display text-sm font-semibold text-navy-800">{location.area}</p>
            {location.city && <p className="text-xs text-slate-500">{location.city}</p>}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={useCurrent}
        disabled={status === "detecting"}
        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-orange-500 py-3.5 font-display font-semibold text-white shadow-glow disabled:opacity-60"
      >
        <FiNavigation className="h-4 w-4" aria-hidden="true" />
        {status === "detecting" ? "Dhoondh rahe hain…" : "Current location use karein"}
      </button>

      {statusMessage && <p className="mt-3 text-center text-xs text-slate-500">{statusMessage}</p>}

      <div className="my-4 flex items-center gap-3 text-xs uppercase tracking-wide text-slate-400">
        <span className="h-px flex-1 bg-slate-200" />
        ya
        <span className="h-px flex-1 bg-slate-200" />
      </div>

      <form onSubmit={saveManual} className="space-y-3">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Area aur city, jaise Lajpat Nagar, New Delhi"
          className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-navy-800 outline-none focus:border-navy-600"
          aria-label="Area and city"
        />
        {manualError && <p className="text-xs text-red-600">{manualError}</p>}
        <button
          type="submit"
          className="w-full rounded-2xl border border-navy-200 py-3 font-display font-semibold text-navy-800 hover:bg-navy-50"
        >
          Location save karein
        </button>
      </form>
    </BottomSheet>
  );
}

export default LocationSheet;
