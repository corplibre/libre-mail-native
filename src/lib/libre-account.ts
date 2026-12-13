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

// Looked up on use: importing this module must not touch React Native.
const native = (): Native | null => (Platform.OS === 'android' || Platform.OS === 'ios' ? (NativeModules.LibreAccount ?? null) : null);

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
  if (!module) throw new Error('Libre Corp account is not available on this platform');
  return module.getToken(force);
}
