// Managed app configuration pushed by the organisation's MDM (Android
// app restrictions). It only fills in the sign-in screen, or signs in when a
// server and an API token are both given; it never changes a signed-in account.
import { NativeModules, Platform } from 'react-native';

export interface ManagedConfig {
  serverUrl?: string;
  username?: string;
  apiToken?: string;
}

export type ManagedSignIn =
  | { kind: 'none' }
  | { kind: 'token'; serverUrl: string; token: string; username: string }
  | { kind: 'form'; serverUrl: string; username: string };

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/** What the sign-in screen should do with a configuration. Only https servers are accepted. */
export function planManagedSignIn(config: ManagedConfig | null | undefined): ManagedSignIn {
  const serverUrl = clean(config?.serverUrl).replace(/\/+$/, '');
  if (!/^https:\/\/[^\s/?#]+(\/[^\s?#]*)?$/i.test(serverUrl)) return { kind: 'none' };
  const username = clean(config?.username);
  const token = clean(config?.apiToken);
  return token ? { kind: 'token', serverUrl, token, username } : { kind: 'form', serverUrl, username };
}

export async function readManagedConfig(): Promise<ManagedConfig> {
  const native = Platform.OS === 'android' ? NativeModules.ManagedConfig : null;
  return native ? native.get().catch(() => ({})) : {};
}
