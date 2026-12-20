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
  /** Android: invalidate the token the server refused, then ask the portal once more (AccountManager.invalidateAuthToken). */
  getTokenAfterRejected?(rejected: string): Promise<LibreToken>;
}

/**
 * State of the device-account route (cc-mdm-poc design v1.3: OPEN / DRAINING / CLOSED). The route is the sign-in of
 * this app (user decision 2026-12-20: no app of its own is registered at the IdP; the portal holds the token and
 * lends it). It is open here; closing it is the portal's call, not a constant of this app.
 * NOT FINAL: the portal publishes the state (and `grace_until`, `minimum_app_version`) through a window whose form
 * cc-mdm-poc is still settling (P1-P3). Until then nothing sets anything but OPEN; when the window exists, only
 * this one place reads it. DRAINING keeps lending; CLOSED stops it (the callers see "sign in again").
 */
export type DeviceRouteState = 'OPEN' | 'DRAINING' | 'CLOSED';
let routeState: DeviceRouteState = 'OPEN';
export const deviceRouteState = (): DeviceRouteState => routeState;
export const isDeviceRouteOpen = (): boolean => routeState !== 'CLOSED';
/** Tests exercise the other states; nothing else calls this. */
export const __setDeviceRouteStateForTests = (state: DeviceRouteState): void => { routeState = state; };

// Looked up on use: importing this module must not touch React Native.
const native = (): Native | null => (isDeviceRouteOpen() && (Platform.OS === 'android' || Platform.OS === 'ios') ? (NativeModules.LibreAccount ?? null) : null);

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
/** The portal could not be reached or could not renew just now (offline, in the background): keep everything and try later. */
export const isLibreTransient = (err: unknown): boolean => {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 'TRANSIENT' || code === 'TOKEN_FAILED' || code === 'TOKEN_EXPIRED';
};
export const openLibrePortal = async (): Promise<void> => { await native()?.openPortal(); };

/**
 * force: the token the server refused (401). `rejected` is that token: the portal's cached copy is invalidated
 * (AccountManager.invalidateAuthToken) and the portal asked once more, so a renewal is requested the way Android
 * means it. Without `rejected` (or on a build without the method) the portal is only asked to drop its cache.
 */
export async function getLibreToken(force = false, rejected?: string): Promise<LibreToken> {
  const module = native();
  // Closed (or absent): the caller treats this as "sign in again", the same as a signed-out portal.
  if (!module) throw Object.assign(new Error('The Libre Corp device account is not in use. Sign in again.'), { code: 'NEEDS_SIGNIN' });
  if (force && rejected && module.getTokenAfterRejected) return module.getTokenAfterRejected(rejected);
  return module.getToken(force);
}
