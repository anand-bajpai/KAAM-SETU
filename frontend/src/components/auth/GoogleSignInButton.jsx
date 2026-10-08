import { useEffect, useRef, useState } from "react";

const GSI_SRC = "https://accounts.google.com/gsi/client";
let gsiPromise = null;

/** Loads Google Identity Services once, shared by every button instance. */
function loadGsi() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = GSI_SRC;
      script.async = true;
      script.defer = true;
      script.onload = resolve;
      script.onerror = () => {
        gsiPromise = null;
        reject(new Error("Could not load Google sign-in"));
      };
      document.head.appendChild(script);
    });
  }
  return gsiPromise;
}

/**
 * Official "Sign in with Google" button. Renders nothing when
 * VITE_GOOGLE_CLIENT_ID is not set, so the app keeps working without it.
 *
 * `onCredential(idToken)` receives Google's ID token — the backend
 * (POST /auth/google) verifies it; nothing here is trusted for identity.
 */
function GoogleSignInButton({ onCredential, text = "continue_with", disabled = false }) {
  const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  const holderRef = useRef(null);
  const handlerRef = useRef(onCredential);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    handlerRef.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    if (!clientId) return undefined;
    let cancelled = false;

    loadGsi()
      .then(() => {
        if (cancelled || !holderRef.current) return;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: (response) => {
            if (response?.credential) handlerRef.current?.(response.credential);
          },
          ux_mode: "popup",
        });
        const width = Math.min(400, Math.max(200, holderRef.current.offsetWidth || 320));
        holderRef.current.innerHTML = "";
        window.google.accounts.id.renderButton(holderRef.current, {
          type: "standard",
          theme: "outline",
          size: "large",
          text,
          shape: "rectangular",
          logo_alignment: "left",
          width,
        });
      })
      .catch(() => !cancelled && setFailed(true));

    return () => {
      cancelled = true;
    };
  }, [clientId, text]);

  if (!clientId) return null;
  if (failed) {
    return <p className="text-center text-xs text-slate-500">Google sign-in could not load. Use email instead.</p>;
  }

  return (
    <div className={disabled ? "pointer-events-none opacity-60" : ""} aria-busy={disabled}>
      <div ref={holderRef} className="flex min-h-[44px] w-full justify-center" />
    </div>
  );
}

export default GoogleSignInButton;
