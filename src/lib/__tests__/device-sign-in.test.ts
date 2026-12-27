import { beforeEach, describe, expect, it } from 'vitest';
import {
  AWAIT_RETURN_MS, RETURN_GRACE_MS, __resetDeviceSignInForTests, noteAutoStarted, noteSignInSent, noteSignedIn,
  noteSignedOutByDevice, noteSignedOutHere, returnedFromSignIn, shouldAutoStart, signInAwaited, type AutoStartInput,
} from '../device-sign-in';

const ready: AutoStartInput = { singleEntry: true, entry: true, idle: true, inFront: true, addMode: false, reauthDevice: false };

describe('the device-account sign-in opens by itself when it is needed (user requirement 2026-12-23)', () => {
  beforeEach(() => __resetDeviceSignInForTests());

  it('starts on the entry screen with nothing pressed: no account in this app, the entry there, the app in front', () => {
    expect(shouldAutoStart(ready)).toBe(true);
  });

  it('waits for what it needs: the one entry, an account route, an idle first step, the app in front', () => {
    expect(shouldAutoStart({ ...ready, singleEntry: false })).toBe(false);
    expect(shouldAutoStart({ ...ready, entry: false })).toBe(false);
    expect(shouldAutoStart({ ...ready, idle: false })).toBe(false);
    // Refused in the background: nothing opens there; it opens when the app is in front.
    expect(shouldAutoStart({ ...ready, inFront: false })).toBe(false);
    expect(shouldAutoStart({ ...ready, inFront: true })).toBe(true);
  });

  it('starts once: an abandoned or failed sign-in leaves the button, and no browser that keeps opening', () => {
    noteAutoStarted();
    expect(shouldAutoStart(ready)).toBe(false);
    // Signed in: the next need (a sign-in refused later, while in use) opens again.
    noteSignedIn();
    expect(shouldAutoStart({ ...ready, reauthDevice: true })).toBe(true);
  });

  it('does not sign in again by itself after the user signed out here, but does when the device took the account away', () => {
    noteSignedOutHere();
    expect(shouldAutoStart(ready)).toBe(false);
    noteSignedOutByDevice();
    expect(shouldAutoStart(ready)).toBe(true);
  });

  it('leaves adding another account alone, except signing in again to the device account', () => {
    expect(shouldAutoStart({ ...ready, addMode: true })).toBe(false);
    expect(shouldAutoStart({ ...ready, addMode: true, reauthDevice: true })).toBe(true);
  });
});

describe('a sign-in that went to the browser is picked up when the app is in front again', () => {
  beforeEach(() => __resetDeviceSignInForTests());

  it('is awaited from the moment it is sent, for as long as the portal keeps its own state', () => {
    expect(signInAwaited(1000)).toBe(false);
    noteSignInSent(1000);
    expect(signInAwaited(1000)).toBe(true);
    expect(signInAwaited(1000 + AWAIT_RETURN_MS - 1)).toBe(true);
    expect(signInAwaited(1000 + AWAIT_RETURN_MS)).toBe(false);
    // A clock that went back does not make it awaited for ever.
    expect(signInAwaited(999)).toBe(false);
  });

  it('does not take the instant in front while the browser opens for a return', () => {
    noteSignInSent(1000);
    expect(returnedFromSignIn(1000 + RETURN_GRACE_MS - 1)).toBe(false);
    expect(returnedFromSignIn(1000 + RETURN_GRACE_MS)).toBe(true);
  });

  it('is settled by a sign-in and by a sign-out', () => {
    noteSignInSent(1000);
    noteSignedIn();
    expect(signInAwaited(1001)).toBe(false);
    noteSignInSent(2000);
    noteSignedOutHere();
    expect(signInAwaited(2001)).toBe(false);
  });
});

describe('the server refuses the token the portal lent', () => {
  it('is told apart from other failures, by name or by message', async () => {
    const { lentTokenRefused } = await import('../device-sign-in');
    expect(lentTokenRefused(Object.assign(new Error('Invalid access token'), { name: 'InvalidTokenError' }))).toBe(true);
    expect(lentTokenRefused(new Error('Invalid access token'))).toBe(true);
    expect(lentTokenRefused(new Error('Network request failed'))).toBe(false);
    expect(lentTokenRefused(Object.assign(new Error('sign in again in the portal'), { code: 'NEEDS_SIGNIN' }))).toBe(false);
    expect(lentTokenRefused(null)).toBe(false);
  });
});
