// Consumer side of the Libre Corp device account (Android AccountManager,
// accountType info.re_x.libre.account). The portal app owns the account and
// the refresh token; this app only asks it for an access token.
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
const native = (): Native | null => (Platform.OS === 'android' ? (NativeModules.LibreAccount ?? null) : null);

export const isLibreAccountSupported = (): boolean => native() != null;
export const libreAccountExists = async (): Promise<boolean> => (await native()?.accountExists().catch(() => false)) ?? false;
export const libreAccountName = async (): Promise<string | null> => (await native()?.accountName().catch(() => null)) ?? null;
export const librePortalInstalled = async (): Promise<boolean> => (await native()?.portalInstalled().catch(() => false)) ?? false;
export const openLibrePortal = async (): Promise<void> => { await native()?.openPortal(); };

/** force: drop the portal's cached token so it renews (after a 401). */
export async function getLibreToken(force = false): Promise<LibreToken> {
  const module = native();
  if (!module) throw new Error('Libre Corp account is not available on this platform');
  return module.getToken(force);
}
