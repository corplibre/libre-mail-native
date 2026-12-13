// Libre Corp accounts in the keychain access group shared by the company's
// apps. The portal writes them; the other apps (mail, ...) only read. The same
// file is compiled into the consumer apps.
import Foundation
import Security

enum LibreSharedKeychain {
  static let service = "info.re-x.libre.account"

  struct Failure: Error, CustomStringConvertible {
    let status: OSStatus
    var description: String { "keychain error \(status)" }
  }

  private static func query() throws -> [String: Any] {
    // Without the group the items would land in the app's own group and no
    // other app would see them.
    guard let group = Bundle.main.object(forInfoDictionaryKey: "LibreKeychainGroup") as? String, !group.isEmpty else {
      throw Failure(status: errSecMissingEntitlement)
    }
    return [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccessGroup as String: group,
    ]
  }

  static func list() throws -> [String] {
    var q = try query()
    q[kSecMatchLimit as String] = kSecMatchLimitAll
    q[kSecReturnAttributes as String] = true
    q[kSecReturnData as String] = true
    var result: CFTypeRef?
    let status = SecItemCopyMatching(q as CFDictionary, &result)
    if status == errSecItemNotFound { return [] }
    guard status == errSecSuccess, let items = result as? [[String: Any]] else { throw Failure(status: status) }
    return items.compactMap { item in
      (item[kSecValueData as String] as? Data).flatMap { String(data: $0, encoding: .utf8) }
    }
  }

  static func set(_ id: String, _ value: String) throws {
    var q = try query()
    q[kSecAttrAccount as String] = id
    let data = Data(value.utf8)
    let update = SecItemUpdate(q as CFDictionary, [kSecValueData as String: data] as CFDictionary)
    if update == errSecSuccess { return }
    guard update == errSecItemNotFound else { throw Failure(status: update) }
    q[kSecValueData as String] = data
    // Usable by a locked phone's background work after the first unlock, and
    // never leaves this device (no backup, no transfer).
    q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
    let add = SecItemAdd(q as CFDictionary, nil)
    guard add == errSecSuccess else { throw Failure(status: add) }
  }

  static func remove(_ id: String) throws {
    var q = try query()
    q[kSecAttrAccount as String] = id
    let status = SecItemDelete(q as CFDictionary)
    guard status == errSecSuccess || status == errSecItemNotFound else { throw Failure(status: status) }
  }
}
