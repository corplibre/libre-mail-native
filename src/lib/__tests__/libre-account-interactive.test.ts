import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = {
  getToken: vi.fn(),
  getTokenInteractive: vi.fn() as ReturnType<typeof vi.fn> | undefined,
  openPortal: vi.fn(async () => true),
};
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, NativeModules: { get LibreAccount() { return native; } } }));

import { getLibreTokenInteractive, isLibreSignInUnfinished, libreSignInAnswersBack, needsLibreSignIn } from '../libre-account';

const token = { token: 't', email: 'a@example.com', jmapUrl: 'https://mail.example.com', expiresAt: 0 };

describe('the token request the user is looking at', () => {
  beforeEach(() => { native.getToken.mockReset(); native.getTokenInteractive = vi.fn(); });

  it('Android: goes through the call that opens the sign-in and answers back', async () => {
    native.getTokenInteractive!.mockResolvedValue(token);
    expect(libreSignInAnswersBack()).toBe(true);
    expect(await getLibreTokenInteractive()).toEqual(token);
    expect(native.getToken).not.toHaveBeenCalled();
  });

  it('a build without that call (iOS) asks plainly; the caller opens the portal on NEEDS_SIGNIN', async () => {
    native.getTokenInteractive = undefined;
    native.getToken.mockRejectedValue(Object.assign(new Error('sign in'), { code: 'NEEDS_SIGNIN' }));
    expect(libreSignInAnswersBack()).toBe(false);
    await expect(getLibreTokenInteractive()).rejects.toMatchObject({ code: 'NEEDS_SIGNIN' });
  });

  it('tells an unfinished sign-in (cancelled, not in front, still needed) from a failure that may pass', () => {
    for (const code of ['CANCELLED', 'NO_ACTIVITY', 'NEEDS_SIGNIN', 'NO_ACCOUNT']) expect(isLibreSignInUnfinished({ code })).toBe(true);
    for (const code of ['TRANSIENT', 'TOKEN_FAILED', 'RETIRED']) expect(isLibreSignInUnfinished({ code })).toBe(false);
    // A cancelled sign-in is not "the portal has to sign in again" for the background renewal: the account stays.
    expect(needsLibreSignIn({ code: 'CANCELLED' })).toBe(false);
  });
});
