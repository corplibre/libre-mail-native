import { beforeEach, describe, expect, it, vi } from 'vitest';

const openAuthSessionAsync = vi.fn();
vi.mock('expo-web-browser', () => ({
  maybeCompleteAuthSession: () => ({ type: 'failed' }),
  openAuthSessionAsync: (...a: unknown[]) => openAuthSessionAsync(...a),
}));

import { loginWithPkce, type OAuthMetadata } from '../oauth-native';
import { ssoServerUrl, SSO_DEFAULT_SERVER_URL } from '../sso-only';

const metadata: OAuthMetadata = {
  issuer: 'https://idp.example/oidc',
  authorization_endpoint: 'https://idp.example/oidc/auth',
  token_endpoint: 'https://idp.example/oidc/token',
  scopes_supported: ['openid', 'email', 'profile', 'offline_access'],
  rex_native_client_id: 'native-client-1',
  rex_native_redirect_uri: 'bulwarkmobile://auth/callback',
  rex_native_resource: 'https://x.example/jmap',
};

beforeEach(() => {
  openAuthSessionAsync.mockReset();
  vi.restoreAllMocks();
});

describe('signing in at the IdP the server names', () => {
  it('uses the server-named client and redirect, asks for the API resource, and keeps it for refresh', async () => {
    let authUrl = '';
    openAuthSessionAsync.mockImplementation(async (url: string) => {
      authUrl = url;
      const state = new URL(url).searchParams.get('state');
      return { type: 'success', url: `bulwarkmobile://auth/callback?code=abc&state=${state}` };
    });
    const fetchMock = vi.fn(async (_url: string, init?: { body?: string }) =>
      new Response(JSON.stringify({ access_token: 'jwt', refresh_token: 'r1', expires_in: 3600, id_token: 'idt' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const tokens = await loginWithPkce('https://x.example', metadata);

    const q = new URL(authUrl).searchParams;
    expect(q.get('client_id')).toBe('native-client-1');
    expect(q.get('redirect_uri')).toBe('bulwarkmobile://auth/callback');
    expect(q.get('resource')).toBe('https://x.example/jmap');
    expect(q.get('code_challenge_method')).toBe('S256');
    const body = new URLSearchParams(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.get('resource')).toBe('https://x.example/jmap');
    expect(body.get('client_id')).toBe('native-client-1');
    expect(tokens).toMatchObject({ accessToken: 'jwt', refreshToken: 'r1', clientId: 'native-client-1', resource: 'https://x.example/jmap', tokenEndpoint: metadata.token_endpoint });
  });
});

describe('the sign-in server', () => {
  it('is the one the MDM names (https), else the built-in', () => {
    expect(ssoServerUrl(null)).toBe(SSO_DEFAULT_SERVER_URL);
    expect(ssoServerUrl({ serverUrl: 'http://insecure.example' })).toBe(SSO_DEFAULT_SERVER_URL);
    expect(ssoServerUrl({ serverUrl: 'https://mail.example.org/' })).toBe('https://mail.example.org');
  });
});

describe('refresh token for the server-named client', () => {
  const run = async (m: OAuthMetadata, opts?: { addAccount?: boolean }) => {
    let authUrl = '';
    openAuthSessionAsync.mockImplementation(async (url: string) => {
      authUrl = url;
      return { type: 'success', url: `bulwarkmobile://auth/callback?code=abc&state=${new URL(url).searchParams.get('state')}` };
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ access_token: 'jwt', refresh_token: 'r1', expires_in: 3600 }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    await loginWithPkce('https://x.example', m, opts);
    return new URL(authUrl).searchParams;
  };

  it('asks for offline_access together with prompt=consent', async () => {
    const params = await run(metadata);
    expect(params.get('scope')?.split(' ')).toContain('offline_access');
    expect(params.get('prompt')).toBe('consent');
  });

  it('keeps the account picker when adding an account (space-delimited)', async () => {
    const params = await run(metadata, { addAccount: true });
    expect(params.get('prompt')).toBe('select_account consent');
  });

  it('sends no consent prompt without a server-named client or without offline_access', async () => {
    const { rex_native_client_id: _c, ...plain } = metadata;
    expect((await run({ ...plain, scopes_supported: ['openid', 'email', 'profile', 'offline_access'] })).get('prompt')).toBeNull();
    expect((await run({ ...metadata, scopes_supported: ['openid', 'email', 'profile'] })).get('prompt')).toBeNull();
  });
});

// Upstream 0.1.99 binds the callback to the issuer the sign-in was sent to (RFC 9207). The IdP the server names
// (Logto) sends `iss` back; the Libre sign-in has to keep working with it, and still refuse another issuer.
describe('the callback issuer at the IdP the server names (upstream 0.1.99)', () => {
  const signIn = async (callbackIss: string | null, m: OAuthMetadata = metadata) => {
    openAuthSessionAsync.mockImplementation(async (url: string) => {
      const state = new URL(url).searchParams.get('state');
      const iss = callbackIss === null ? '' : `&iss=${encodeURIComponent(callbackIss)}`;
      return { type: 'success', url: `bulwarkmobile://auth/callback?code=abc&state=${state}${iss}` };
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ access_token: 'jwt', refresh_token: 'r1', expires_in: 86400 }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    return loginWithPkce('https://x.example', m);
  };

  it('accepts the IdP\'s own issuer (a trailing slash does not matter) and records it with the resource', async () => {
    const tokens = await signIn('https://idp.example/oidc/', { ...metadata, authorization_response_iss_parameter_supported: true });
    expect(tokens).toMatchObject({ issuer: 'https://idp.example/oidc', resource: 'https://x.example/jmap', clientId: 'native-client-1' });
  });

  it('refuses a callback from another issuer', async () => {
    await expect(signIn('https://evil.example/oidc')).rejects.toThrow(/issuer mismatch/);
  });

  it('wants an issuer only when the IdP advertises one, so an IdP that sends none still signs in', async () => {
    await expect(signIn(null)).resolves.toMatchObject({ accessToken: 'jwt' });
    await expect(signIn(null, { ...metadata, authorization_response_iss_parameter_supported: true })).rejects.toThrow(/issuer mismatch/);
  });
});
