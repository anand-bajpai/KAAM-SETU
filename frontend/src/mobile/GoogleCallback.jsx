import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useUserLocation } from "../context/LocationContext";
import { nonceMatches, parseGoogleFragment, takeGoogleReturn } from "./googleRedirect";
import { returnPathAfterLogin } from "./mobileRoutes";
import { shouldAskLocation } from "./locationSetup";
import { useI18n } from "./i18n/useI18n";

/** Network failure (no answer from the server) versus an answer that refused the sign-in. */
function googleErrorText(err, t) {
  if (err?.response?.data?.message) return err.response.data.message;
  if (err?.response) return t("common.googleFailed");
  return t("google.network");
}

/** Message for an error Google sent back in the URL. Cancel gets its own text; any other code is shown so it can be reported. */
function googleReturnText(error, t) {
  if (error === "access_denied") return t("google.cancelled");
  if (error === "missing_token") return t("common.googleFailed");
  return t("google.providerError", { code: String(error).slice(0, 40) });
}

/**
 * Google sends the person back here with their ID token in the URL. The token is
 * checked against the nonce this browser sent, then the backend verifies it and
 * signs the customer in directly. Live location is asked once, as after a phone sign-in.
 */
function GoogleCallback() {
  const navigate = useNavigate();
  const { t } = useI18n();
  const { googleLogin } = useAuth();
  const { location: savedLocation } = useUserLocation();
  const [failure, setFailure] = useState("");
  const [staffBlocked, setStaffBlocked] = useState(false);
  const started = useRef(false);
  const returnTo = useRef(null);

  useEffect(() => {
    // Strict Mode runs effects twice; the token must be used exactly once.
    if (started.current) return;
    started.current = true;

    const { expectedNonce, from } = takeGoogleReturn();
    returnTo.current = from;
    const result = parseGoogleFragment(window.location.hash);
    // Keep the token out of the address bar and history.
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);

    if (result.error) {
      setFailure(googleReturnText(result.error, t));
      return;
    }
    // No nonce means this browser lost the session it started with. Usually the
    // sign-in opened inside an in-app browser (WhatsApp, Instagram, etc.) that sent
    // Google to a different browser. Say so, instead of a generic failure.
    if (!expectedNonce) {
      setFailure(t("google.sessionLost"));
      return;
    }
    if (!nonceMatches(result.idToken, expectedNonce)) {
      setFailure(t("common.googleFailed"));
      return;
    }

    googleLogin(result.idToken)
      .then((user) => {
        const target = returnPathAfterLogin(from, user.role);
        const targetState = target === from?.pathname ? from?.state : undefined;
        if (shouldAskLocation({ role: user.role, savedLocation })) {
          navigate("/location-setup", { replace: true, state: { next: target, nextState: targetState } });
          return;
        }
        navigate(target, { replace: true, state: targetState });
      })
      .catch((err) => {
        if (err?.response?.data?.code === "STAFF_ACCOUNT") {
          setStaffBlocked(true);
          setFailure(t("staff.googleBlocked"));
        } else {
          setFailure(googleErrorText(err, t));
        }
      });
    // The guard above makes this run once; the other values are stable or only read.
  }, [googleLogin, navigate, savedLocation, t]);

  if (failure) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-white px-6 text-center">
        <p role="alert" className="max-w-xs text-sm text-red-600">
          {failure}
        </p>
        {staffBlocked && (
          <Link to="/staff-login" className="mt-6 rounded-2xl bg-navy-800 px-6 py-3 font-display font-semibold text-white">
            {t("staff.link")}
          </Link>
        )}
        <button
          type="button"
          onClick={() => navigate("/welcome", { replace: true, state: { from: returnTo.current } })}
          className="mt-4 rounded-2xl bg-orange-500 px-6 py-3 font-display font-semibold text-white shadow-glow"
        >
          {t("google.backToLogin")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-gradient-to-b from-navy-800 to-navy-900 px-6 text-center text-white">
      <div className="flex gap-1.5" aria-label={t("common.loading")}>
        <span className="h-2 w-2 animate-bounce rounded-full bg-orange-400 [animation-delay:-0.3s]" />
        <span className="h-2 w-2 animate-bounce rounded-full bg-orange-400 [animation-delay:-0.15s]" />
        <span className="h-2 w-2 animate-bounce rounded-full bg-orange-400" />
      </div>
      <p className="mt-6 text-sm text-navy-200">{t("google.verifying")}</p>
    </div>
  );
}

export default GoogleCallback;
