import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// iOS: the route state is the portal's publication in the shared keychain (LibreAccount.swift routeState),
// RETIRED ends the route, a deprecating mark keeps lending. Contract: cc-mdm-ios-portal src/contract.ts.
const native = vi.hoisted(() => ({
  accountExists: vi.fn(async () => true),
  accountName: vi.fn(async () => 'a@example.com'),
  portalInstalled: vi.fn(async () => true),
  openPortal: vi.fn(async () => true),
  getToken: vi.fn<(force: boolean) => Promise<Record<string, unknown>>>(),
  routeState: vi.fn<() => Promise<{ state: string; retiredAfter?: number }>>(),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, NativeModules: { LibreAccount: native } }));

import { __setDeviceRouteStateForTests, deviceRouteState, getLibreToken, isLibreRetired, needsLibreSignIn, isLibreTransient, refreshDeviceRouteState } from '../libre-account';

const tok = { token: 't', email: 'a@example.com', jmapUrl: 'https://m.example/jmap', expiresAt: 1 };
beforeEach(() => {
  vi.clearAllMocks();
  __setDeviceRouteStateForTests('OPEN');
  native.getToken.mockResolvedValue(tok);
  native.routeState.mockResolvedValue({ state: 'OPEN' });
});
afterEach(() => __setDeviceRouteStateForTests('OPEN'));

describe('iOS: the route state comes from the portal', () => {
  it('reads OPEN / DRAINING / CLOSED from the keychain publication, not a constant', async () => {
    for (const state of ['DRAINING', 'CLOSED', 'OPEN'] as const) {
      native.routeState.mockResolvedValue({ state });
      expect(await refreshDeviceRouteState()).toBe(state);
      expect(deviceRouteState()).toBe(state);
    }
  });

  it('re-opens when the portal opens the route again', async () => {
    __setDeviceRouteStateForTests('CLOSED');
    native.routeState.mockResolvedValue({ state: 'OPEN' });
    expect((await getLibreToken(false)).token).toBe('t');
    expect(deviceRouteState()).toBe('OPEN');
  });

  it('a failed or nonsense read keeps the last state (a keychain hiccup never closes the route)', async () => {
    __setDeviceRouteStateForTests('DRAINING');
    native.routeState.mockRejectedValue(Object.assign(new Error('keychain'), { code: 'KEYCHAIN' }));
    expect(await refreshDeviceRouteState()).toBe('DRAINING');
    native.routeState.mockResolvedValue({ state: 'SOMETHING' });
    expect(await refreshDeviceRouteState()).toBe('DRAINING');
  });

  it('CLOSED in the keychain: no token is asked for, the caller is told to sign in again', async () => {
    native.routeState.mockResolvedValue({ state: 'CLOSED' });
    await expect(getLibreToken(false)).rejects.toMatchObject({ code: 'NEEDS_SIGNIN' });
    expect(native.getToken).not.toHaveBeenCalled();
  });
});

describe('iOS: RETIRED', () => {
  const retired = () => Object.assign(new Error('the portal no longer lends the sign-in'), { code: 'RETIRED' });

  it('closes the route and is told from a missing sign-in and from a transient error', async () => {
    native.getToken.mockRejectedValue(retired());
    const err = await getLibreToken(false).catch((e) => e);
    expect(isLibreRetired(err)).toBe(true);
    expect(deviceRouteState()).toBe('CLOSED');
    expect(needsLibreSignIn(err)).toBe(false);
    expect(isLibreTransient(err)).toBe(false);
    expect(isLibreRetired({ code: 'NEEDS_SIGNIN' })).toBe(false);
    expect(isLibreRetired({ code: 'TOKEN_EXPIRED' })).toBe(false);
  });

  it('TOKEN_EXPIRED (the portal could not renew) is transient and does not close anything', async () => {
    native.getToken.mockRejectedValue(Object.assign(new Error('x'), { code: 'TOKEN_EXPIRED' }));
    const err = await getLibreToken(false).catch((e) => e);
    expect(isLibreTransient(err)).toBe(true);
    expect(deviceRouteState()).toBe('OPEN');
  });
});

describe('iOS: libre_state next to the token', () => {
  it('deprecating keeps lending and shows as DRAINING; ok shows as OPEN', async () => {
    native.getToken.mockResolvedValue({ ...tok, libreState: 'deprecating', retiredAfter: 1_900_000_000_000 });
    const lt = await getLibreToken(false);
    expect(lt.token).toBe('t');
    expect(lt.retiredAfter).toBe(1_900_000_000_000);
    expect(deviceRouteState()).toBe('DRAINING');
    native.routeState.mockResolvedValue({ state: 'OPEN' });
    native.getToken.mockResolvedValue({ ...tok, libreState: 'ok' });
    await getLibreToken(false);
    expect(deviceRouteState()).toBe('OPEN');
  });
});
