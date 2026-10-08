import { OAuth2Client } from "google-auth-library";

/**
 * Google sign-in (Google Identity Services). The browser obtains a
 * signed ID token ("credential"); the backend verifies its signature,
 * expiry and audience here. The Google client id is public (not a
 * secret) but must match the one used by the frontend button.
 */
let client = null;

export const getGoogleClientId = () => (process.env.GOOGLE_CLIENT_ID || "").trim();

export async function verifyGoogleCredential(credential) {
  const clientId = getGoogleClientId();
  if (!clientId) {
    const err = new Error("GOOGLE_CLIENT_ID is not configured");
    err.code = "GOOGLE_NOT_CONFIGURED";
    throw err;
  }
  if (!client) client = new OAuth2Client(clientId);
  const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
  return ticket.getPayload();
}
