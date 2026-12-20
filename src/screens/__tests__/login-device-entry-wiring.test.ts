import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (...p: string[]) => readFileSync(join(__dirname, '..', '..', '..', ...p), 'utf8');

describe('the way in is the device account (r0008, user decision 2026-12-20: no app of its own registered)', () => {
  const login = read('src', 'screens', 'LoginScreen.tsx');
  const choose = read('src', 'screens', 'login', 'ChooseStep.tsx');

  it('offers the portal account tile in SSO-only mode and the own-PKCE button only when that route is on', () => {
    expect(login).toMatch(/libre=\{libre\}/);
    expect(login).toMatch(/singleEntry=\{SSO_ONLY\}/);
    expect(login).toMatch(/onUseSso=\{SSO_ONLY && OWN_PKCE_SSO \?/);
  });

  it('sends the user to the portal when it has to sign in first, and keeps the sign-in start at the portal', () => {
    expect(login).toMatch(/needsLibreSignIn\(err\)/);
    expect(login).toMatch(/await openLibrePortal\(\)/);
  });

  it('shows no password, token, code or server entry in single-entry mode, and says so when there is no account route', () => {
    expect(choose).toMatch(/const single = !!onUseSso \|\| singleEntry;/);
    expect(choose).toMatch(/login\.libre\.unavailable_title/);
    expect(choose.match(/single \? null/g)?.length).toBe(5);
  });

  it('keeps the own PKCE code (dormant) and the constant is gone', () => {
    const sso = read('src', 'lib', 'sso-only.ts');
    expect(sso).toMatch(/export let OWN_PKCE_SSO = false;/);
    expect(read('src', 'lib', 'oauth-native.ts')).toMatch(/export async function loginWithPkce/);
    expect(read('src', 'lib', 'libre-account.ts')).not.toMatch(/SHARED_ACCOUNT_OPEN/);
  });

  it('asks the portal again once after a refused token, through invalidateAuthToken', () => {
    const kt = read('android', 'app', 'src', 'main', 'java', 'com', 'anonymous', 'bulwarkmobile', 'LibreAccountModule.kt');
    expect(kt).toMatch(/am\.invalidateAuthToken\(type, rejected\)/);
    expect(kt).toMatch(/fun getTokenAfterRejected\(rejected: String, promise: Promise\)/);
    expect(kt).toMatch(/ERROR_CODE_NETWORK_ERROR\) "TRANSIENT"/);
  });
});
