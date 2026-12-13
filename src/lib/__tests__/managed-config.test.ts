import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ NativeModules: {}, Platform: { OS: 'android' } }));
import { planManagedSignIn, readManagedConfig } from '../managed-config';

describe('planManagedSignIn', () => {
  it('signs in with a token when server and token are given', () => {
    expect(planManagedSignIn({ serverUrl: ' https://mail.example.org/ ', apiToken: 't', username: 'a@example.org' }))
      .toEqual({ kind: 'token', serverUrl: 'https://mail.example.org', token: 't', username: 'a@example.org' });
  });
  it('only fills the form without a token', () => {
    expect(planManagedSignIn({ serverUrl: 'https://mail.example.org' }))
      .toEqual({ kind: 'form', serverUrl: 'https://mail.example.org', username: '' });
  });
  it('ignores a missing or non-https server, so the token is never sent there', () => {
    for (const serverUrl of [undefined, '', 'http://mail.example.org', 'mail.example.org', 'https://a b', 'https://x.org/?q=1'])
      expect(planManagedSignIn({ serverUrl, apiToken: 't' })).toEqual({ kind: 'none' });
  });
  it('is empty without the native module', async () => {
    expect(await readManagedConfig()).toEqual({});
  });
});
