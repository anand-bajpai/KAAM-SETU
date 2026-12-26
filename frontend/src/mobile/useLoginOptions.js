import { useEffect, useState } from "react";
import apiClient from "../services/api";
import { googleClientId } from "./googleRedirect";

export function useLoginOptions() {
  const [options, setOptions] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    apiClient.get("/auth/options", { signal: controller.signal, timeout: 5000 })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setOptions({ phoneOtp: data?.phoneOtp === true, googleClientId: googleClientId(data) });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setOptions({ phoneOtp: false, googleClientId: googleClientId() });
      });
    return () => controller.abort();
  }, []);
  return options;
}
