import { describe, expect, it, vi } from 'vitest';
import { NativeModules } from 'react-native';
import { createRequire } from 'node:module';

vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, NativeModules: {} }));

const plugin = createRequire(import.meta.url)('../../../plugins/ios-libre-account');
const { addEntitlement, setInfoPlist } = plugin.internals;

describe('ios-libre-account plugin', () => {
  it('adds the shared group after the app\'s own, once', () => {
    const e = addEntitlement({}, 'info.re-x.libre.mail');
    addEntitlement(e, 'info.re-x.libre.mail');
    expect(e['keychain-access-groups']).toEqual([
      '$(AppIdentifierPrefix)info.re-x.libre.mail',
      '$(AppIdentifierPrefix)info.re-x.libre.shared',
    ]);
  });

  it('names the group for the native code and may ask about the portal', () => {
    const p = setInfoPlist({ LSApplicationQueriesSchemes: ['x'] }, { teamId: 'TEAM' });
    expect(p.LibreKeychainGroup).toBe('TEAM.info.re-x.libre.shared');
    expect(p.LSApplicationQueriesSchemes).toEqual(['x', 'libreportal']);
  });
});

describe('libre account errors', () => {
  it('only a missing or refused sign-in ends the session', async () => {
    const { needsLibreSignIn } = await import('../libre-account');
    expect(needsLibreSignIn({ code: 'NEEDS_SIGNIN' })).toBe(true);
    expect(needsLibreSignIn({ code: 'NO_ACCOUNT' })).toBe(true);
    for (const code of ['TOKEN_EXPIRED', 'TOKEN_FAILED', 'KEYCHAIN']) expect(needsLibreSignIn({ code })).toBe(false);
    expect(needsLibreSignIn(undefined)).toBe(false);
  });
});

describe('signing in again with the device account', () => {
  it('starts where the Libre Corp button is, not at a token or password form', async () => {
    const { reauthStart } = await import('../../screens/login/reauth-start');
    const { __setDeviceRouteStateForTests } = await import('../libre-account');
    __setDeviceRouteStateForTests('OPEN');
    try {
    expect(reauthStart({ accountId: 'a', serverUrl: 'https://m.example', username: 'u', method: 'device' }))
      .toEqual({ step: 'choose', email: '', serverUrl: '', webmailUrl: '', tokenMode: false });
    } finally { __setDeviceRouteStateForTests('OPEN'); }
  });

  it('starts at the filled-in password form while the device-account route is CLOSED (and sign-in is not SSO only)', async () => {
    const { reauthStart } = await import('../../screens/login/reauth-start');
    const { __setSsoOnlyForTests } = await import('../sso-only');
    const { __setDeviceRouteStateForTests } = await import('../libre-account');
    __setSsoOnlyForTests(false);
    __setDeviceRouteStateForTests('CLOSED');
    try {
      expect(reauthStart({ accountId: 'a', serverUrl: 'https://m.example', username: 'u@x', method: 'device' }))
        .toEqual({ step: 'password', email: 'u@x', serverUrl: 'https://m.example', webmailUrl: '', tokenMode: false });
    } finally { __setSsoOnlyForTests(true); __setDeviceRouteStateForTests('OPEN'); }
  });

  it('SSO only: every account, the device account too, starts at the one entry', async () => {
    const { reauthStart } = await import('../../screens/login/reauth-start');
    expect(reauthStart({ accountId: 'a', serverUrl: 'https://m.example', username: 'u@x', method: 'device' }))
      .toEqual({ step: 'choose', email: '', serverUrl: '', webmailUrl: '', tokenMode: false });
  });
});

describe('account name', () => {
  it('tells "no account" (iOS resolves nothing) from "could not read"', async () => {
    const { readLibreAccountName, __setDeviceRouteStateForTests } = await import('../libre-account');
    __setDeviceRouteStateForTests('OPEN');
    const set = (accountName: () => Promise<unknown>) => { (NativeModules as Record<string, unknown>).LibreAccount = { accountName }; };
    set(async () => undefined);
    expect(await readLibreAccountName()).toBeNull();
    set(async () => 'a@example.com');
    expect(await readLibreAccountName()).toBe('a@example.com');
    set(async () => { throw new Error('keychain'); });
    expect(await readLibreAccountName()).toBeUndefined();
    __setDeviceRouteStateForTests('OPEN');
  });

  it('CLOSED (the portal closed the route): the native module is never read and a session is told to sign in again', async () => {
    const { readLibreAccountName, isLibreAccountSupported, libreAccountExists, getLibreToken, needsLibreSignIn, __setDeviceRouteStateForTests } = await import('../libre-account');
    __setDeviceRouteStateForTests('CLOSED');
    try {
    const accountName = vi.fn(async () => 'a@example.com');
    (NativeModules as Record<string, unknown>).LibreAccount = { accountName, accountExists: vi.fn(), getToken: vi.fn() };
    expect(isLibreAccountSupported()).toBe(false);
    expect(await libreAccountExists()).toBe(false);
    expect(await readLibreAccountName()).toBeUndefined();
    expect(accountName).not.toHaveBeenCalled();
    await expect(getLibreToken()).rejects.toSatisfy((err) => needsLibreSignIn(err));
    } finally { __setDeviceRouteStateForTests('OPEN'); }
  });
});
