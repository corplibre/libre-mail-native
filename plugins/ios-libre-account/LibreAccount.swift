// Libre Corp device account on iOS, consumer side: the same interface as
// android/.../LibreAccountModule.kt. The portal app writes the accounts into
// the shared keychain group (LibreSharedKeychain.swift) with a short-lived
// access token; only the portal holds the refresh token. When the token has
// run out, this app hands over to the portal, which renews and comes back.
import Foundation
import React
import UIKit

private struct LibreRecord: Decodable {
  struct Service: Decodable { let url: String }
  let v: Int
  let email: String
  let accessToken: String
  let expiresAt: Double
  let services: [String: Service]
  let addedAt: Double
  let managed: Bool
}

@objc(LibreAccount)
class LibreAccount: NSObject {
  /// Treat a token this close to its end as spent.
  private static let marginMs = 60_000.0
  /// No second trip to the portal this soon: a server that refuses a fresh
  /// token must not bounce the user between the two apps.
  private static let cooldown: TimeInterval = 60

  private var waiting: [(refused: String?, resolve: RCTPromiseResolveBlock, reject: RCTPromiseRejectBlock)] = []
  private var lastTrip = Date.distantPast
  private var lastToken: String?

  @objc static func requiresMainQueueSetup() -> Bool { false }
  // Every method runs on the main queue: the state above needs no lock, and
  // UIApplication wants it.
  @objc var methodQueue: DispatchQueue { .main }

  /// The account this app uses: the managing organisation's, else the first added.
  private func account() throws -> LibreRecord? {
    try LibreSharedKeychain.list()
      .compactMap { try? JSONDecoder().decode(LibreRecord.self, from: Data($0.utf8)) }
      .filter { $0.v == 1 }
      .sorted { $0.managed != $1.managed ? $0.managed : $0.addedAt < $1.addedAt }
      .first
  }

  private func fresh(_ r: LibreRecord) -> Bool {
    r.expiresAt - Date().timeIntervalSince1970 * 1000 > LibreAccount.marginMs
  }

  @objc func accountExists(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    do { resolve(try account() != nil) } catch { reject("KEYCHAIN", "\(error)", error) }
  }

  @objc func accountName(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    do { resolve(try account()?.email) } catch { reject("KEYCHAIN", "\(error)", error) }
  }

  @objc func portalInstalled(_ resolve: RCTPromiseResolveBlock, rejecter reject: RCTPromiseRejectBlock) {
    resolve(UIApplication.shared.canOpenURL(URL(string: "libreportal://signin")!))
  }

  @objc func openPortal(_ resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    UIApplication.shared.open(URL(string: "libreportal://signin?app=mail")!, options: [:]) { opened in
      if opened { resolve(true) } else { reject("NO_PORTAL", "portal not installed", nil) }
    }
  }

  @objc func getToken(_ force: Bool, resolver resolve: @escaping RCTPromiseResolveBlock, rejecter reject: @escaping RCTPromiseRejectBlock) {
    do {
      guard let r = try account() else { return reject("NO_ACCOUNT", "no Libre Corp account", nil) }
      if fresh(r) && !force { return resolve(token(r)) }
      // force = the server refused the token. One renewed since then will do.
      if fresh(r), let last = lastToken, last != r.accessToken { return resolve(token(r)) }
      guard UIApplication.shared.applicationState == .active || !waiting.isEmpty else {
        return reject("TOKEN_EXPIRED", "open the app to renew the sign-in", nil)
      }
      waiting.append((refused: force ? r.accessToken : nil, resolve: resolve, reject: reject))
      if waiting.count == 1 { askPortal() }
    } catch { reject("KEYCHAIN", "\(error)", error) }
  }

  private func token(_ r: LibreRecord) -> [String: Any] {
    lastToken = r.accessToken
    return ["token": r.accessToken, "email": r.email, "jmapUrl": r.services["jmap"]?.url ?? "", "expiresAt": r.expiresAt]
  }

  private func askPortal() {
    if Date().timeIntervalSince(lastTrip) < LibreAccount.cooldown { return finish() }
    lastTrip = Date()
    // The answer is read when this app is in front again.
    NotificationCenter.default.addObserver(self, selector: #selector(cameBack), name: UIApplication.didBecomeActiveNotification, object: nil)
    UIApplication.shared.open(URL(string: "libreportal://renew?app=mail")!, options: [:]) { [weak self] opened in
      if !opened { self?.cameBack() }
    }
  }

  @objc private func cameBack() {
    NotificationCenter.default.removeObserver(self, name: UIApplication.didBecomeActiveNotification, object: nil)
    finish()
  }

  private func finish() {
    let pending = waiting
    waiting = []
    do {
      let r = try account()
      for p in pending {
        if let r = r, fresh(r), r.accessToken != p.refused {
          p.resolve(token(r))
        } else if r == nil {
          // The portal dropped the account: the sign-in was revoked.
          p.reject("NEEDS_SIGNIN", "sign in again in the portal", nil)
        } else {
          p.reject("TOKEN_EXPIRED", "the portal has not renewed the sign-in", nil)
        }
      }
    } catch {
      for p in pending { p.reject("KEYCHAIN", "\(error)", error) }
    }
  }
}
