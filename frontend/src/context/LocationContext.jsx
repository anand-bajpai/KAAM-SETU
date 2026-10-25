import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { reverseGeocode } from "../mobile/geo";

/**
 * The customer's service location, shared by the mobile home header,
 * the location sheet and the booking form (which prefills its city).
 *
 * Stored in localStorage so the choice survives reloads. It holds only
 * an area/city label and rounded coordinates, never identity data.
 */
const STORAGE_KEY = "kaamsetu.location.v1";

const LocationContext = createContext(null);

function readStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStored(value) {
  try {
    if (value) localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage disabled: the location just won't persist */
  }
}

/** "Lajpat Nagar, New Delhi" -> { area: "Lajpat Nagar", city: "New Delhi" } */
function parseManual(text) {
  const parts = text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) return { area: parts[0], city: parts[0] };
  return { area: parts.slice(0, -1).join(", "), city: parts[parts.length - 1] };
}

export function LocationProvider({ children }) {
  const [location, setLocation] = useState(readStored);
  // idle | detecting | denied | error
  const [status, setStatus] = useState("idle");

  const save = useCallback((next) => {
    setLocation(next);
    writeStored(next);
  }, []);

  /**
   * Asks the browser for GPS, then names the place. The browser permission
   * prompt appears here. Resolves to "ok", "denied" or "error" so the caller
   * can show the next step.
   */
  const detect = useCallback(() => {
    if (!navigator.geolocation) {
      setStatus("error");
      return Promise.resolve("error");
    }
    setStatus("detecting");

    const ask = (options) =>
      new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, options));

    return ask({ enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 })
      .catch((err) => {
        // Indoors or on a weak network the quick fix can time out. A GPS fix usually works.
        if (err?.code === 3) return ask({ enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
        throw err;
      })
      .then(
        async ({ coords }) => {
          try {
            const lat = Number(coords.latitude.toFixed(5));
            const lng = Number(coords.longitude.toFixed(5));
            let place = null;
            try {
              place = await reverseGeocode(lat, lng);
            } catch {
              place = null; // coordinates are still saved; only the name is missing
            }
            save({
              source: "gps",
              area: place?.area || "Current location",
              city: place?.city || "",
              lat,
              lng,
            });
            setStatus("idle");
            return "ok";
          } catch {
            setStatus("error");
            return "error";
          }
        },
        (err) => {
          const result = err?.code === 1 ? "denied" : "error";
          setStatus(result);
          return result;
        }
      );
  }, [save]);

  const setManual = useCallback(
    (text) => {
      const parsed = parseManual(text);
      if (!parsed) return false;
      save({ source: "manual", ...parsed });
      setStatus("idle");
      return true;
    },
    [save]
  );

  const value = useMemo(
    () => ({ location, status, detect, setManual }),
    [location, status, detect, setManual]
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useUserLocation() {
  const ctx = useContext(LocationContext);
  if (!ctx) throw new Error("useUserLocation must be used within a LocationProvider");
  return ctx;
}
