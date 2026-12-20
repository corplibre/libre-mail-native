// UPDATE 2026-12-20 (user): no app of its own is registered at the IdP, so the app's own PKCE sign-in below is
// DORMANT (OWN_PKCE_SSO=false). The way in is the device account: the portal holds the token and lends it
// (lib/libre-account). The code below stays for a later return to it; nothing here is deleted.
//
// Sign-in of Libre Corp - Mail is single sign-on (Logto) only: no app password, pasted token, QR code or
// portal-account route (user decision 2026-12-20). The app finds the IdP through the mail server's
// /.well-known/oauth-authorization-server (Mailflare src/lib/rex/oauth-metadata.ts), signs in there with PKCE
// and keeps the refresh token itself, so nothing here depends on the portal or an MDM-delivered secret.
// Flip SSO_ONLY to false only to bring the older ways in back (e.g. to sign in to another provider).
import type { ManagedConfig } from './managed-config';
import { planManagedSignIn } from './managed-config';

export let SSO_ONLY = true;
/** Tests flip this; nothing else may. */
export const __setSsoOnlyForTests = (on: boolean): void => { SSO_ONLY = on; };

/** The app's own PKCE sign-in (needs a native client registered at the IdP). Dormant by decision. */
export let OWN_PKCE_SSO = false;
/** Tests flip this; nothing else may. */
export const __setOwnPkceSsoForTests = (on: boolean): void => { OWN_PKCE_SSO = on; };

export const SSO_DEFAULT_SERVER_URL = 'https://x.re-x.info';

/** The server to sign in at: the one the organisation's MDM names (https only), else the built-in. */
export function ssoServerUrl(managed?: ManagedConfig | null): string {
  const plan = planManagedSignIn(managed);
  return plan.kind === 'none' ? SSO_DEFAULT_SERVER_URL : plan.serverUrl;
}
