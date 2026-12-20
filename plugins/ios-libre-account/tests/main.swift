// Run: plugins/ios-libre-account/tests/run.sh (macOS, no simulator, no React Native).
// Mirrors the portal's readShared contract (cc-mdm-ios-portal src/contract.ts), case for case.
import Foundation

var failed = 0
func check(_ ok: Bool, _ what: String) { if !ok { failed += 1; print("FAIL: \(what)") } }

let now = 1_800_000_000_000.0
func account(expires: Double, managed: Bool = false, added: Double = 1, email: String = "a@x.example", token: String = "tok") -> String {
  """
  {"v":1,"email":"\(email)","accessToken":"\(token)","expiresAt":\(expires),"services":{"jmap":{"url":"https://x.re-x.info/jmap"}},"addedAt":\(added),"managed":\(managed)}
  """
}
func mark(_ state: String, after: Double? = nil) -> String {
  "{\"v\":2,\"id\":\"__path\",\"kind\":\"path\",\"state\":\"\(state)\"" + (after.map { ",\"retiredAfter\":\(Int($0))" } ?? "") + "}"
}
func code(_ l: LibreLend) -> String { l.code ?? "resolve" }
let live = account(expires: now + 600_000)

// ok: a fresh record, no mark
check(code(LibreShared.read([live], now: now)) == "resolve", "ok resolves")
check(LibreShared.route([live], now: now).route == .open, "no mark = OPEN")
// transient: record present but expired / inside the 60 s margin
check(code(LibreShared.read([account(expires: now - 1)], now: now)) == "TOKEN_EXPIRED", "expired = TOKEN_EXPIRED")
check(code(LibreShared.read([account(expires: now + 59_000)], now: now)) == "TOKEN_EXPIRED", "inside the margin = TOKEN_EXPIRED")
check(code(LibreShared.read([account(expires: now + 61_000)], now: now)) == "resolve", "just outside the margin resolves")
// signin required: no record, no mark (and unreadable items are ignored)
check(code(LibreShared.read([], now: now)) == "NEEDS_SIGNIN", "nothing = NEEDS_SIGNIN")
check(code(LibreShared.read(["not json", "{}"], now: now)) == "NEEDS_SIGNIN", "unreadable items are ignored")
// retired: the mark, the account records are gone
check(code(LibreShared.read([mark("retired")], now: now)) == "RETIRED", "retired mark = RETIRED")
check(LibreShared.route([mark("retired")], now: now).route == .closed, "retired = CLOSED")
// retired wins even if a record is still there (order: mark first)
check(code(LibreShared.read([live, mark("retired")], now: now)) == "RETIRED", "retired mark beats a live record")
// deprecating: lends, DRAINING; past retiredAfter by this device's clock = retired
let before = LibreShared.read([live, mark("deprecating", after: now + 86_400_000)], now: now)
check(code(before) == "resolve", "deprecating before the end resolves")
if case .deprecating(_, let after) = before { check(after == now + 86_400_000, "deprecating carries retiredAfter") } else { check(false, "deprecating case") }
check(LibreShared.route([live, mark("deprecating", after: now + 86_400_000)], now: now).route == .draining, "deprecating = DRAINING")
check(code(LibreShared.read([live, mark("deprecating", after: now)], now: now)) == "RETIRED", "deprecating exactly at the end = RETIRED")
check(code(LibreShared.read([live, mark("deprecating", after: now - 1)], now: now)) == "RETIRED", "deprecating past the end = RETIRED")
check(LibreShared.route([live, mark("deprecating", after: now - 1)], now: now).route == .closed, "deprecating past the end = CLOSED")
// no end named: stays deprecating (not retired)
check(code(LibreShared.read([live, mark("deprecating")], now: now)) == "resolve", "deprecating without an end keeps lending")
// an unknown mark state or a v:1-looking mark does not close anything
check(code(LibreShared.read([live, mark("future-state")], now: now)) == "resolve", "unknown mark state lends as before")
check(LibreShared.route([live, mark("future-state")], now: now).route == .open, "unknown mark state = OPEN")
// expired record + deprecating before the end: still transient (renewal needed), not retired
check(code(LibreShared.read([account(expires: now - 1), mark("deprecating", after: now + 1000)], now: now)) == "TOKEN_EXPIRED", "expired while deprecating = TOKEN_EXPIRED")
// the managing organisation's account wins, else the first added
let list = [account(expires: now + 600_000, added: 1, email: "own@x.example"), account(expires: now + 600_000, managed: true, added: 9, email: "org@x.example")]
if case .ok(let r) = LibreShared.read(list, now: now) { check(r.email == "org@x.example", "managed account first") } else { check(false, "managed case") }
// RETIRED is not the same as NEEDS_SIGNIN (the point of the new code)
check(code(LibreShared.read([mark("retired")], now: now)) != code(LibreShared.read([], now: now)), "retired is told from no account")

if failed == 0 { print("ok: all LibreShared cases passed") } else { print("\(failed) failed"); exit(1) }
