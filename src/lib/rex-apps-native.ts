// The native side of the RE-X apps menu (RexApps module, android only). Without the module (iOS, a build that
// predates it) every call answers "not here" so the menu can still draw and the tap does nothing harmful.

import { NativeModules, Platform } from 'react-native';
import { PORTAL_PACKAGE, allPackages, tapAction, type RexAppRow, type RexSection, type RexTapAction, type RexTapContext } from './rex-apps';

interface RexAppsNative {
  ownPackage: string;
  inWorkProfile: boolean;
  installedPackages(packages: string[]): Promise<string[]>;
  launch(pkg: string): Promise<boolean>;
  openCatalog(portalPackage: string, pkg: string): Promise<boolean>;
  openStore(pkg: string): Promise<boolean>;
}

const native: RexAppsNative | undefined = Platform.OS === 'android' ? NativeModules.RexApps : undefined;

/** The menu is only offered where it can open apps. */
export const rexAppsAvailable = !!native;

export async function loadTapContext(): Promise<RexTapContext> {
  if (!native) return { ownPackage: '', installed: new Set(), inWorkProfile: false };
  const installed = await native.installedPackages(allPackages());
  return { ownPackage: native.ownPackage, installed: new Set(installed), inWorkProfile: native.inWorkProfile };
}

/** What the screen must do after the native call: nothing, or tell the user why nothing opened. */
export type RexRunResult = 'done' | 'portal-missing' | 'store-failed' | 'open-failed' | 'confirm-store';

export async function runAction(action: RexTapAction): Promise<RexRunResult> {
  if (!native || action.type === 'none') return 'done';
  switch (action.type) {
    case 'open':
      return (await native.launch(action.package)) ? 'done' : 'open-failed';
    case 'catalog':
      return (await native.openCatalog(PORTAL_PACKAGE, action.package)) ? 'done' : 'portal-missing';
    case 'store':
      return (await native.openStore(action.package)) ? 'done' : 'store-failed';
    case 'store-confirm':
      return 'confirm-store';
  }
}

export async function openStorePage(pkg: string): Promise<boolean> {
  return native ? native.openStore(pkg) : false;
}

export function actionFor(row: RexAppRow, section: RexSection | undefined, ctx: RexTapContext): RexTapAction {
  return tapAction(row, section, ctx);
}
