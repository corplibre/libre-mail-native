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
  /** iOS: what the portal published next to the token ('deprecating' = the route is being wound down). */
  libreState?: 'ok' | 'deprecating';
  /** Epoch ms the route closes (only with libreState 'deprecating'). */
  retiredAfter?: number;
}

/** iOS: the portal's publication in the shared keychain, read without asking for a token (LibreAccount.swift routeState). */
export interface NativeRouteState { state: DeviceRouteState; retiredAfter?: number }

interface Native {
  accountExists(): Promise<boolean>;
  accountName(): Promise<string | null>;
  portalInstalled(): Promise<boolean>;
  /** iOS only: the portal app is opened by its link. Android goes through getTokenInteractive. */
  openPortal?(): Promise<boolean>;
  getToken(force: boolean): Promise<LibreToken>;
  /**
   * Android: the same request with this app's screen handed to AccountManager, so the portal's sign-in opens at
   * once when it is needed (and its addAccount when there is no account yet), and the answer comes back here.
   */
  getTokenInteractive?(): Promise<LibreToken>;
  /** Android: invalidate the token the server refused, then ask the portal once more (AccountManager.invalidateAuthToken). */
  getTokenAfterRejected?(rejected: string): Promise<LibreToken>;
  /** iOS: the route state the portal published (OPEN / DRAINING / CLOSED). Android has none yet. */
  routeState?(): Promise<NativeRouteState>;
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
const STATES: readonly DeviceRouteState[] = ['OPEN', 'DRAINING', 'CLOSED'];
const apply = (state: unknown): void => { if (STATES.includes(state as DeviceRouteState)) routeState = state as DeviceRouteState; };
/**
 * iOS: the portal publishes the route state in the shared keychain (a v:2 mark; none = OPEN, 'deprecating' =
 * DRAINING until its retiredAfter, 'retired' = CLOSED). Read it here, so the state is the portal's, not a constant.
 * A read that fails keeps the last state (never closes the route on a keychain hiccup). Android has no such
 * window yet (cc-mdm-poc P1-P3): nothing happens there.
 */
export async function refreshDeviceRouteState(): Promise<DeviceRouteState> {
  const module = Platform.OS === 'ios' ? (NativeModules.LibreAccount as Native | undefined) : undefined;
  if (module?.routeState) {
    try { apply((await module.routeState())?.state); } catch { /* keep the last state */ }
  }
  return routeState;
}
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
/**
 * The portal ended the route (iOS: the mark says retired; design v1.3 section 11): the account is not lost, but the
 * portal no longer lends. Not a sign-in the portal can fix and not transient: the caller leaves the device-account
 * route and uses this app's own sign-in (SSO only builds: the entry that exists, see ChooseStep).
 */
export const isLibreRetired = (err: unknown): boolean => (err as { code?: unknown } | null)?.code === 'RETIRED';
/** The portal could not be reached or could not renew just now (offline, in the background): keep everything and try later. */
export const isLibreTransient = (err: unknown): boolean => {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 'TRANSIENT' || code === 'TOKEN_FAILED' || code === 'TOKEN_EXPIRED';
};
/** The sign-in was started and did not finish (the portal said so, or the user came back without it). */
export const isLibreSignInUnfinished = (err: unknown): boolean => {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 'CANCELLED' || code === 'NO_ACTIVITY' || needsLibreSignIn(err);
};
/** iOS: open the portal app at its sign-in. (Android never opens the portal by itself: see getLibreTokenInteractive.) */
export const openLibrePortal = async (): Promise<void> => { await native()?.openPortal?.(); };
/** Whether a needed sign-in opens by itself and answers back here (Android), or the portal app has to be opened (iOS). */
export const libreSignInAnswersBack = (): boolean => typeof native()?.getTokenInteractive === 'function';

/**
 * force: the token the server refused (401). `rejected` is that token: the portal's cached copy is invalidated
 * (AccountManager.invalidateAuthToken) and the portal asked once more, so a renewal is requested the way Android
 * means it. Without `rejected` (or on a build without the method) the portal is only asked to drop its cache.
 */
export async function getLibreToken(force = false, rejected?: string): Promise<LibreToken> {
  await refreshDeviceRouteState();
  const module = native();
  // Closed (or absent): the caller treats this as "sign in again", the same as a signed-out portal.
  if (!module) throw Object.assign(new Error('The Libre Corp device account is not in use. Sign in again.'), { code: 'NEEDS_SIGNIN' });
  try {
    const lt = force && rejected && module.getTokenAfterRejected ? await module.getTokenAfterRejected(rejected) : await module.getToken(force);
    // What the portal published with the token: winding down keeps lending (the caller may warn), ok is plain open.
    if (lt?.libreState === 'deprecating') apply('DRAINING');
    else if (lt?.libreState === 'ok') apply('OPEN');
    return lt;
  } catch (err) {
    if (isLibreRetired(err)) apply('CLOSED');
    throw err;
  }
}

/**
 * The token for a sign-in the user is looking at: when the portal has to sign in first, its sign-in screen opens
 * by itself and the token comes back once it is done. Where the platform has no such call (iOS) this is the plain
 * request, and the caller opens the portal when it says NEEDS_SIGNIN.
 */
export async function getLibreTokenInteractive(): Promise<LibreToken> {
  await refreshDeviceRouteState();
  const module = native();
  if (!module) throw Object.assign(new Error('The Libre Corp device account is not in use. Sign in again.'), { code: 'NEEDS_SIGNIN' });
  if (!module.getTokenInteractive) return getLibreToken(false);
  try {
    return await module.getTokenInteractive();
  } catch (err) {
    if (isLibreRetired(err)) apply('CLOSED');
    throw err;
  }
}
