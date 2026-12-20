// What the portal published in the shared keychain, and what it means for this app. Pure (Foundation only) so
// it can be tested without React Native or UIKit. The rule is the same as `readShared` in the portal's
// src/contract.ts (design v1.3 section 11), in the same order:
//   mark retired -> retired; mark deprecating past retiredAfter -> retired; no account record -> sign-in needed;
//   record expired (60 s margin) -> transient (the portal could not renew); else ok / deprecating.
// The mark is a v:2 record (id "__path", kind "path"). v:1 account records never carry it; a reader that only
// knows v:1 (an older build of this app) does not see the mark at all and treats "retired" as "no account".
import Foundation

struct LibreRecord: Decodable {
  struct Service: Decodable { let url: String }
  let v: Int
  let email: String
  let accessToken: String
  let expiresAt: Double
  let services: [String: Service]
  let addedAt: Double
  let managed: Bool
}

private struct LibreMark: Decodable {
  let v: Int
  let kind: String
  let state: String
  let retiredAfter: Double?
}

enum LibreLend {
  case ok(LibreRecord)
  case deprecating(LibreRecord, retiredAfter: Double)
  case transient(LibreRecord)
  case signinRequired
  case retired

  /// The reject code `LibreAccount.getToken` gives JS (nil = a token can be resolved).
  var code: String? {
    switch self {
    case .ok, .deprecating: return nil
    case .transient: return "TOKEN_EXPIRED"
    case .signinRequired: return "NEEDS_SIGNIN"
    case .retired: return "RETIRED"
    }
  }
}

/// OPEN / DRAINING / CLOSED, as src/lib/libre-account.ts names the route.
enum LibreRoute: String {
  case open = "OPEN", draining = "DRAINING", closed = "CLOSED"
}

enum LibreShared {
  static let marginMs = 60_000.0

  private static func decode<T: Decodable>(_ type: T.Type, _ s: String) -> T? {
    try? JSONDecoder().decode(type, from: Data(s.utf8))
  }

  /// The mark's state now: nil = no mark (open), "deprecating" / "retired". A deprecating mark whose end has
  /// come counts as retired, by the clock of this device.
  private static func markState(_ list: [String], now: Double) -> (state: String, retiredAfter: Double)? {
    guard let m = list.compactMap({ decode(LibreMark.self, $0) }).first(where: { $0.v == 2 && $0.kind == "path" }) else { return nil }
    let after = m.retiredAfter ?? 0
    if m.state == "retired" { return ("retired", after) }
    if m.state == "deprecating" { return after > 0 && now >= after ? ("retired", after) : ("deprecating", after) }
    return nil  // a state this build does not know: lend as before
  }

  /// The account this app uses: the managing organisation's, else the first added.
  static func accounts(_ list: [String]) -> [LibreRecord] {
    list.compactMap { decode(LibreRecord.self, $0) }
      .filter { $0.v == 1 }
      .sorted { $0.managed != $1.managed ? $0.managed : $0.addedAt < $1.addedAt }
  }

  static func read(_ list: [String], now: Double) -> LibreLend {
    let mark = markState(list, now: now)
    if mark?.state == "retired" { return .retired }
    guard let r = accounts(list).first else { return .signinRequired }
    if r.expiresAt - now <= marginMs { return .transient(r) }
    if let m = mark, m.state == "deprecating" { return .deprecating(r, retiredAfter: m.retiredAfter) }
    return .ok(r)
  }

  static func route(_ list: [String], now: Double) -> (route: LibreRoute, retiredAfter: Double) {
    guard let m = markState(list, now: now) else { return (.open, 0) }
    return m.state == "retired" ? (.closed, m.retiredAfter) : (.draining, m.retiredAfter)
  }
}
