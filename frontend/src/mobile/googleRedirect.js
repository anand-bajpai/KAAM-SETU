/**
 * Google sign-in for the phone app, by full-page redirect.
 *
 * The desktop site keeps Google's popup button. On phones the popup (and the
 * account sheet behind it) is the fragile part: it needs the browser to keep a
 * link back to the page, which iOS Safari, in-app browsers and privacy settings
 * often break. A redirect has no popup and no link to keep.
 *
 * Flow: startGoogleSignIn() sends the person to Google. Google returns them to
 * /google-callback with the ID token in the URL fragment. GoogleCallback checks
 * the nonce and hands the token to the backend, which verifies it as before.
 */

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const NONCE_KEY = "kaamsetu.googleNonce";
const FROM_KEY = "kaamsetu.googleFrom";

export const GOOGLE_CALLBACK_PATH = "/google-callback";

export function googleClientId() {
  return import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
}

function randomNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Google's authorization URL for an ID token. Pure, so it can be tested. */
export function buildGoogleAuthUrl({ clientId, redirectUri, nonce }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "id_token",
    scope: "openid email profile",
    nonce,
    prompt: "select_account",
  });
  return `${AUTH_ENDPOINT}?${params.toString()}`;
}

/** Sends the person to Google. `from` is the page to return to after sign-in. */
export function startGoogleSignIn({ from } = {}) {
  const nonce = randomNonce();
  try {
    sessionStorage.setItem(NONCE_KEY, nonce);
    sessionStorage.setItem(FROM_KEY, JSON.stringify(from?.pathname ? { pathname: from.pathname } : null));
  } catch {
    /* storage disabled: the callback reports that sign-in could not be checked */
  }
  const redirectUri = `${window.location.origin}${GOOGLE_CALLBACK_PATH}`;
  window.location.assign(buildGoogleAuthUrl({ clientId: googleClientId(), redirectUri, nonce }));
}

/** Reads the fragment Google sends back: { idToken } on success, otherwise { error }. */
export function parseGoogleFragment(hash = "") {
  const params = new URLSearchParams(String(hash).replace(/^#/, ""));
  const error = params.get("error");
  if (error) return { error };
  const idToken = params.get("id_token");
  return idToken ? { idToken } : { error: "missing_token" };
}

/** Decodes a JWT payload for the nonce check only. The backend verifies the signature. */
export function decodeJwtPayload(token = "") {
  const part = String(token).split(".")[1];
  if (!part) return null;
  try {
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    const json = decodeURIComponent(
      Array.from(atob(padded), (c) => `%${c.charCodeAt(0).toString(16).padStart(2, "0")}`).join("")
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** True only when the token carries the nonce this browser sent. */
export function nonceMatches(idToken, expectedNonce) {
  if (!expectedNonce) return false;
  return decodeJwtPayload(idToken)?.nonce === expectedNonce;
}

/** Reads and clears what startGoogleSignIn stored. Call once, on the callback page. */
export function takeGoogleReturn() {
  let expectedNonce = null;
  let from = null;
  try {
    expectedNonce = sessionStorage.getItem(NONCE_KEY);
    from = JSON.parse(sessionStorage.getItem(FROM_KEY) || "null");
    sessionStorage.removeItem(NONCE_KEY);
    sessionStorage.removeItem(FROM_KEY);
  } catch {
    /* storage disabled */
  }
  return { expectedNonce, from };
}
