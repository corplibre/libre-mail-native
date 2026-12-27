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

  it('opens the sign-in by itself when one is needed, and never tells the user to go to the portal (user requirement 2026-12-23)', () => {
    // The entry starts it with nothing pressed, and the button runs the same flow.
    expect(login).toMatch(/if \(!shouldAutoStart\(\{[\s\S]*?\}\)\) return;\s*noteAutoStarted\(\);\s*void signInWithDeviceAccount\(true\);/);
    expect(login).toMatch(/onUseLibre=\{\(\) => \{ void signInWithDeviceAccount\(true\); \}\}/);
    expect(login).toMatch(/loginWithDeviceAccount\(\{ addAccount: isAddMode, signal: attempt\.signal, interactive: onScreen \}\)/);
    // The old "the portal has been opened; sign in there, then come back" wait is gone, in the code and in the wording.
    expect(login).not.toMatch(/needs_portal/);
    for (const lang of ['en', 'ja']) expect(read('locales', 'rn', `${lang}.json`)).not.toMatch(/needs_portal/);
    // Android never opens the portal app by itself: only iOS, which has no call that answers back.
    expect(login).toMatch(/needsLibreSignIn\(err\) && !libreSignInAnswersBack\(\)\) \{\s*await openLibrePortal\(\)/);
  });

  it('comes back by itself: back in front, the portal is asked once without a screen', () => {
    expect(login).toMatch(/if \(!inFront \|\| !libre \|\| !signInAwaited\(Date\.now\(\)\)\) return;/);
    expect(login).toMatch(/void signInWithDeviceAccount\(false\);/);
  });

  it('Android: the request hands this app\'s screen to AccountManager, adds the account when there is none, and maps a refusal', () => {
    const kt = read('android', 'app', 'src', 'main', 'java', 'com', 'anonymous', 'bulwarkmobile', 'LibreAccountModule.kt');
    expect(kt).toMatch(/fun getTokenInteractive\(promise: Promise\)/);
    expect(kt).toMatch(/am\.addAccount\(type, "jmap", null, null, activity, null, null\)\.result/);
    expect(kt).toMatch(/am\.getAuthToken\(acc, "jmap", opts, activity, null, null\)\.result/);
    expect(kt).toMatch(/OperationCanceledException\) \{\s*promise\.reject\("CANCELLED"/);
    // The portal is not launched as an app any more (no start_signin, no launcher intent started from here).
    expect(kt).not.toMatch(/start_signin|startActivity/);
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

  it('the sign-in on screen asks an existing account to renew, so a kept copy of a refused token is not lent again', () => {
    const kt = read('android', 'app', 'src', 'main', 'java', 'com', 'anonymous', 'bulwarkmobile', 'LibreAccountModule.kt');
    const body = kt.slice(kt.indexOf('fun getTokenInteractive'), kt.indexOf('private fun resolveToken'));
    expect(body).toMatch(/\} else opts\.putBoolean\("force_refresh", true\)/);
    expect(body).toMatch(/am\.getAuthToken\(acc, "jmap", opts, activity, null, null\)/);
  });

  it('a lent token the server refuses reads as a sign-in that is not finished, under "Sign in again" (redroid 2026-12-27)', () => {
    // Not the text for a pasted access token, and not "Add another account".
    const flow = login.slice(login.indexOf('const signInWithDeviceAccount'), login.indexOf('// A sign-in is needed and this screen is the only way in'));
    expect(flow).toMatch(/if \(isLibreSignInUnfinished\(err\) \|\| lentTokenRefused\(err\)\) \{/);
    expect(flow.indexOf('lentTokenRefused(err)')).toBeLessThan(flow.indexOf('describeLoginError(err'));
    expect(login).toMatch(/heading=\{reauth \? t\('login\.mobile\.reauth_title', 'Sign in again'\) : undefined\}/);
    expect(choose).toMatch(/\{heading \?\? t\('login\.mobile\.add_title', 'Add another account'\)\}/);
  });
});
