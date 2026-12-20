// Config plugin: the Libre Corp device account on iOS (LIBRE_VARIANT builds,
// see app.config.js). The app joins the keychain access group the Libre Corp
// portal writes the accounts into, and gets the LibreAccount native module
// that src/lib/libre-account.ts calls (Android: LibreAccountModule.kt).
//
// The app and the portal must be signed by the same Apple team: a keychain
// group is only shared within one.

const { withEntitlementsPlist, withInfoPlist, createRunOncePlugin } = require('@expo/config-plugins');
const { withAppSources } = require('../ios-app-sources');

const GROUP_SUFFIX = 'info.re-x.libre.shared';
const APP_FILES = ['LibreAccount.swift', 'LibreAccount.m', 'LibreSharedKeychain.swift', 'LibreShared.swift'];

function addEntitlement(entitlements, bundleId) {
  const groups = new Set(entitlements['keychain-access-groups'] ?? []);
  // The app's own group stays first: it is where items without a group go.
  groups.add(`$(AppIdentifierPrefix)${bundleId}`);
  groups.add(`$(AppIdentifierPrefix)${GROUP_SUFFIX}`);
  entitlements['keychain-access-groups'] = [...groups];
  return entitlements;
}

function setInfoPlist(plist, { teamId }) {
  plist.LibreKeychainGroup = `${teamId}.${GROUP_SUFFIX}`;
  plist.LSApplicationQueriesSchemes = [...new Set([...(plist.LSApplicationQueriesSchemes ?? []), 'libreportal'])];
  return plist;
}

function withIosLibreAccount(config, { teamId }) {
  if (!teamId) throw new Error('plugins/ios-libre-account: teamId is required');
  config = withEntitlementsPlist(config, (cfg) => {
    addEntitlement(cfg.modResults, cfg.ios.bundleIdentifier);
    return cfg;
  });
  config = withInfoPlist(config, (cfg) => {
    setInfoPlist(cfg.modResults, { teamId });
    return cfg;
  });
  return withAppSources(config, { dir: __dirname, files: APP_FILES });
}

module.exports = createRunOncePlugin(withIosLibreAccount, 'libre-ios-account', '1.0.0');
module.exports.internals = { addEntitlement, setInfoPlist, APP_FILES };
