import type { ReauthTarget } from '../../stores/auth-store';
import { SHARED_ACCOUNT_OPEN } from '../../lib/libre-account';
import { SSO_ONLY } from '../../lib/sso-only';

export type LoginStepName = 'choose' | 'email' | 'server' | 'confirm' | 'password';

/**
 * Where signing in to an account again starts (auth store keepForSignIn): a
 * pasted token or a password account at the form, with the token field or
 * the address filled in; an OAuth account at the server's sign-in page; the
 * Libre Corp device account at the first step, which has its own button. While
 * that route is closed (SHARED_ACCOUNT_OPEN=false) the button is not there, so
 * the device account starts at the password form with the server and address
 * filled in: one step, not a hunt through the other ways in.
 */
export function reauthStart(reauth: ReauthTarget | null): {
  step: LoginStepName;
  email: string;
  serverUrl: string;
  tokenMode: boolean;
} {
  // Single sign-on only: every account signs in again at the one button, whatever it was signed in with.
  if (SSO_ONLY) return { step: 'choose', email: '', serverUrl: '', tokenMode: false };
  if (reauth?.method === 'device' && !SHARED_ACCOUNT_OPEN) {
    return { step: 'password', email: reauth.username, serverUrl: reauth.serverUrl, tokenMode: false };
  }
  if (!reauth || reauth.method === 'device') return { step: 'choose', email: '', serverUrl: '', tokenMode: false };
  return {
    step: reauth.method === 'oauth' ? 'confirm' : 'password',
    email: reauth.method === 'token' ? '' : reauth.username,
    serverUrl: reauth.serverUrl,
    tokenMode: reauth.method === 'token',
  };
}
