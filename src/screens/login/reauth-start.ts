import type { ReauthTarget } from '../../stores/auth-store';
import { isDeviceRouteOpen } from '../../lib/libre-account';
import { SSO_ONLY } from '../../lib/sso-only';

export type LoginStepName = 'choose' | 'email' | 'server' | 'confirm' | 'password';

/**
 * Where signing in to an account again starts (auth store keepForSignIn): a
 * pasted token or a password account at the form, with the token field or
 * the address filled in; an OAuth account at the server's sign-in page, or
 * at the Bulwark webmail it signed in through (`webmailUrl`, empty when none); the
 * Libre Corp device account at the first step, which has its own button. While
 * that route is closed (deviceRouteState CLOSED) the button is not there, so
 * the device account starts at the password form with the server and address
 * filled in: one step, not a hunt through the other ways in.
 */
export function reauthStart(reauth: ReauthTarget | null): {
  step: LoginStepName;
  email: string;
  serverUrl: string;
  webmailUrl: string;
  tokenMode: boolean;
} {
  // Single sign-on only: every account signs in again at the one button, whatever it was signed in with.
  if (SSO_ONLY) return { step: 'choose', email: '', serverUrl: '', webmailUrl: '', tokenMode: false };
  if (reauth?.method === 'device' && !isDeviceRouteOpen()) {
    return { step: 'password', email: reauth.username, serverUrl: reauth.serverUrl, webmailUrl: '', tokenMode: false };
  }
  if (!reauth || reauth.method === 'device') return { step: 'choose', email: '', serverUrl: '', webmailUrl: '', tokenMode: false };
  return {
    step: reauth.method === 'oauth' ? 'confirm' : 'password',
    email: reauth.method === 'token' ? '' : reauth.username,
    serverUrl: reauth.serverUrl,
    webmailUrl: reauth.method === 'oauth' ? reauth.webmailUrl ?? '' : '',
    tokenMode: reauth.method === 'token',
  };
}
