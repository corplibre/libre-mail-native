// Consumer side of the Libre Corp device account (Android AccountManager,
// accountType info.re_x.libre.account; iOS a shared keychain group, in
// LIBRE_VARIANT builds). The portal app owns the account and the refresh token;
// this app only asks for an access token.
import { NativeModules, Platform } from 'react-native';

export interface LibreToken {
  token: string;
  email: string;
  jmapUrl: string;
  /** Epoch ms; 0 when the portal gave none. */
  expiresAt: number;
}

interface Native {
  accountExists(): Promise<boolean>;
  accountName(): Promise<string | null>;
  portalInstalled(): Promise<boolean>;
  openPortal(): Promise<boolean>;
  getToken(force: boolean): Promise<LibreToken>;
}

/**
 * The shared device account is CLOSED until its design (cc-mdm-poc, signin-broker) is settled and confirmed
 * (user decision 2026-12-16). While closed nothing here reaches the native module: the sign-in screens do not
 * offer "Sign in with the company account", a session that was signed in that way is asked to sign in again by
 * the normal route (email, scan, server), and the device account is never read. Ordinary sign-in (the app talks to
 * the identity provider through the mail server) is unaffected. Reopening is a deliberate change of this one line.
 */
export let SHARED_ACCOUNT_OPEN = false;
/** Tests exercise the open path; nothing else calls this. */
export const __setSharedAccountOpenForTests = (open: boolean): void => { SHARED_ACCOUNT_OPEN = open; };

// Looked up on use: importing this module must not touch React Native.
const native = (): Native | null => (SHARED_ACCOUNT_OPEN && (Platform.OS === 'android' || Platform.OS === 'ios') ? (NativeModules.LibreAccount ?? null) : null);

export const isLibreAccountSupported = (): boolean => native() != null;
export const libreAccountExists = async (): Promise<boolean> => (await native()?.accountExists().catch(() => false)) ?? false;
export const libreAccountName = async (): Promise<string | null> => (await native()?.accountName().catch(() => null)) ?? null;
export const librePortalInstalled = async (): Promise<boolean> => (await native()?.portalInstalled().catch(() => false)) ?? false;
/** The account name, or undefined when it could not be read just now (not the same as no account). */
// (iOS hands a resolved nil to JS as undefined, so that is "no account" too.)
export const readLibreAccountName = async (): Promise<string | null | undefined> =>
  native()?.accountName().then((name) => name ?? null, () => undefined);
/** Only these mean the portal has to sign in again; anything else may work later. */
export const needsLibreSignIn = (err: unknown): boolean => {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 'NEEDS_SIGNIN' || code === 'NO_ACCOUNT';
};
export const openLibrePortal = async (): Promise<void> => { await native()?.openPortal(); };

/** force: drop the portal's cached token so it renews (after a 401). */
export async function getLibreToken(force = false): Promise<LibreToken> {
  const module = native();
  // Closed (or absent): the caller treats this as "sign in again", the same as a signed-out portal.
  if (!module) throw Object.assign(new Error('The Libre Corp device account is not in use. Sign in again.'), { code: 'NEEDS_SIGNIN' });
  return module.getToken(force);
}
