import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// vi.fn is needed inside vi.hoisted


const native = vi.hoisted(() => ({
  accountExists: vi.fn(async () => true),
  accountName: vi.fn(async () => 'a@example.com'),
  portalInstalled: vi.fn(async () => true),
  openPortal: vi.fn(async () => true),
  getToken: vi.fn(async () => ({ token: 't', email: 'a@example.com', jmapUrl: 'https://m.example/jmap', expiresAt: 0 })),
  getTokenAfterRejected: vi.fn(async () => ({ token: 't2', email: 'a@example.com', jmapUrl: 'https://m.example/jmap', expiresAt: 0 })),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, NativeModules: { LibreAccount: native } }));

import { __setDeviceRouteStateForTests, deviceRouteState, getLibreToken, isDeviceRouteOpen, isLibreAccountSupported, isLibreTransient, needsLibreSignIn } from '../libre-account';

beforeEach(() => { vi.clearAllMocks(); __setDeviceRouteStateForTests('OPEN'); });
afterEach(() => __setDeviceRouteStateForTests('OPEN'));

describe('the device-account route is the sign-in (r0008)', () => {
  it('is OPEN by default and the native module is used', async () => {
    expect(deviceRouteState()).toBe('OPEN');
    expect(isLibreAccountSupported()).toBe(true);
    expect((await getLibreToken(false)).token).toBe('t');
  });

  it('DRAINING keeps lending; only CLOSED stops it', async () => {
    __setDeviceRouteStateForTests('DRAINING');
    expect(isDeviceRouteOpen()).toBe(true);
    expect((await getLibreToken(false)).token).toBe('t');
    __setDeviceRouteStateForTests('CLOSED');
    expect(isDeviceRouteOpen()).toBe(false);
    await expect(getLibreToken(false)).rejects.toMatchObject({ code: 'NEEDS_SIGNIN' });
  });

  it('after a 401 the refused token goes to the invalidate-then-ask-once call', async () => {
    expect((await getLibreToken(true, 'old')).token).toBe('t2');
    expect(native.getTokenAfterRejected).toHaveBeenCalledWith('old');
    expect(native.getToken).not.toHaveBeenCalled();
  });

  it('without the refused token (or without the new native method) it only asks the portal to drop its cache', async () => {
    await getLibreToken(true);
    expect(native.getToken).toHaveBeenCalledWith(true);
    delete (native as Record<string, unknown>).getTokenAfterRejected;
    await getLibreToken(true, 'old');
    expect(native.getToken).toHaveBeenCalledTimes(2);
  });

  it('tells a sign-in the portal must redo from a trouble that passes', () => {
    for (const code of ['NEEDS_SIGNIN', 'NO_ACCOUNT']) { expect(needsLibreSignIn({ code })).toBe(true); expect(isLibreTransient({ code })).toBe(false); }
    for (const code of ['TRANSIENT', 'TOKEN_FAILED', 'TOKEN_EXPIRED']) { expect(isLibreTransient({ code })).toBe(true); expect(needsLibreSignIn({ code })).toBe(false); }
    expect(isLibreTransient(undefined)).toBe(false);
  });
});
