// When the Libre Corp device account is the way in, signing in is not something the user is sent off to do: the
// moment this app knows a sign-in is needed it opens it (the portal's sign-in, in the browser), and when that is
// done the app is in front again with the mail list (user requirement 2026-12-23: there and back by themselves).
// This module holds the two decisions of that flow, free of React and of the native module, so they can be tested:
//   1. whether the entry screen starts the sign-in by itself (once, never in a loop);
//   2. whether a sign-in that was sent out is still awaited when the app comes back in front.

/** How long a sign-in that went to the browser is still picked up when the app is in front again (the portal keeps its own state as long). */
export const AWAIT_RETURN_MS = 10 * 60 * 1000;
/** Coming in front for an instant while the browser is still opening is not "the user came back". */
export const RETURN_GRACE_MS = 1500;
/** How long the answer of the call that opened the sign-in is waited for, once back in front, before asking in its place. */
export const RETURN_ANSWER_MS = 4000;

let autoStarted = false;
let signedOutHere = false;
let awaitedSince: number | null = null;

export interface AutoStartInput {
  /** The device account is the one entry (SSO only, the own PKCE route off). */
  singleEntry: boolean;
  /** The entry exists: an account at the portal, or a portal that can add one. */
  entry: boolean;
  /** On the first step, with nothing running. */
  idle: boolean;
  /** The app is in front (a sign-in cannot open from the background). */
  inFront: boolean;
  /** Adding another account is the user's own errand: nothing starts by itself there. */
  addMode: boolean;
  /** Signing in again to the account the device account had signed in: that one does start, also in add mode. */
  reauthDevice: boolean;
}

/**
 * The entry screen starts the device-account sign-in by itself when this is true. Once per need: after it has
 * started, nothing starts again until a sign-in succeeded (noteSignedIn), so a sign-in that was abandoned or
 * failed leaves the "try again" button and no browser that keeps opening. Signing out in this app is the user's
 * word that they do not want to be signed in: no start after it, until they press the button themselves.
 */
export function shouldAutoStart(input: AutoStartInput): boolean {
  if (autoStarted || signedOutHere) return false;
  if (!input.singleEntry || !input.entry || !input.idle || !input.inFront) return false;
  return !input.addMode || input.reauthDevice;
}
export const noteAutoStarted = (): void => { autoStarted = true; };

/** A sign-in went out to the portal / browser at `now`: it is awaited from here. */
export const noteSignInSent = (now: number): void => { awaitedSince = now; };
/** True while a sign-in that went out may still come back (the app asks once without a screen when it is in front again). */
export const signInAwaited = (now: number): boolean => awaitedSince != null && now - awaitedSince >= 0 && now - awaitedSince < AWAIT_RETURN_MS;
/** In front again long enough after sending the sign-in out to count as a return. */
export const returnedFromSignIn = (now: number): boolean => signInAwaited(now) && now - (awaitedSince as number) >= RETURN_GRACE_MS;

/** Signed in: the next need (a sign-in refused later) may start by itself again. */
export function noteSignedIn(): void {
  autoStarted = false;
  signedOutHere = false;
  awaitedSince = null;
}
/** The user signed out in this app. */
export const noteSignedOutHere = (): void => { signedOutHere = true; awaitedSince = null; };
/** The sign-out came from the device (the portal's account went away or changed), not from the user here: a sign-in is needed and opens. */
export const noteSignedOutByDevice = (): void => { signedOutHere = false; autoStarted = false; };

/**
 * The mail server refused the token the portal lent (InvalidTokenError). The portal may still hold a copy that has not
 * expired while the server no longer takes it; asked without a screen it lends that copy again. For the person this
 * is a sign-in that is not finished (the "try again" button asks the portal to renew, and opens the sign-in when it
 * cannot): not the text for an access token they pasted, which they never did.
 */
export const lentTokenRefused = (err: unknown): boolean => {
  const e = err as { name?: unknown; message?: unknown } | null;
  return e?.name === 'InvalidTokenError' || (typeof e?.message === 'string' && e.message.toLowerCase().includes('invalid access token'));
};

export function __resetDeviceSignInForTests(): void { autoStarted = false; signedOutHere = false; awaitedSince = null; }
