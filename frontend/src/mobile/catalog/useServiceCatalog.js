import { useCallback, useEffect, useState } from "react";
import { getServices } from "../../services/serviceService";
import { normalizeServices } from "./serviceCatalog";

/**
 * Loads the active service list once per app session and shares it between
 * the home, services and detail screens. Concurrent callers share one request.
 *
 * status: "loading" | "ready" | "error". On error, `services` keeps whatever
 * was loaded before, and `retry()` tries again.
 */
let cachedServices = null;
let inflight = null;

function fetchServices() {
  if (!inflight) {
    inflight = getServices()
      .then((data) => {
        cachedServices = normalizeServices(data?.services);
        return cachedServices;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

export function useServiceCatalog() {
  const [state, setState] = useState(() =>
    cachedServices
      ? { status: "ready", services: cachedServices }
      : { status: "loading", services: [] }
  );

  const load = useCallback(() => {
    setState((s) => ({ status: "loading", services: s.services }));
    fetchServices()
      .then((services) => setState({ status: "ready", services }))
      .catch(() => setState((s) => ({ status: "error", services: s.services })));
  }, []);

  useEffect(() => {
    if (!cachedServices) load();
  }, [load]);

  return { ...state, retry: load };
}

export default useServiceCatalog;
