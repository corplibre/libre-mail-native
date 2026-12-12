import { beforeEach, describe, expect, it, vi } from 'vitest';

const portal = { token: 'token-a', email: 'a@example.com', jmapUrl: 'https://mail.example.com/', expiresAt: 0 };
vi.mock('../../lib/libre-account', () => ({ getLibreToken: vi.fn(async () => ({ ...portal })) }));

import { JMAPClient } from '../jmap-client';

function signedIn(): JMAPClient {
  const client = new JMAPClient();
  Object.assign(client as unknown as { credentials: unknown }, {
    credentials: { serverUrl: 'https://mail.example.com', username: 'a@example.com', password: '', accessToken: 'token-a', deviceAccount: true, deviceAccountEmail: 'a@example.com' },
  });
  return client;
}
const token = (client: JMAPClient) => (client as unknown as { credentials: { accessToken: string } }).credentials.accessToken;

describe('device account token renewal', () => {
  beforeEach(() => Object.assign(portal, { token: 'token-a', email: 'a@example.com' }));

  it('takes the renewed token of the same account', async () => {
    const client = signedIn();
    portal.token = 'token-a2';
    expect(await client.forceRefreshToken()).toBe(true);
    expect(token(client)).toBe('token-a2');
  });

  it('never takes the token of another account', async () => {
    const client = signedIn();
    Object.assign(portal, { token: 'token-b', email: 'b@example.com' });
    expect(await client.forceRefreshToken()).toBe(false);
    await client.ensureFreshToken();
    expect(token(client)).toBe('token-a');
  });
});
