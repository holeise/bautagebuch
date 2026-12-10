import Foundation
import Security

enum ArchiveAccess {
    private static let service = "de.unserhausbau.sync"

    private static func query() -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: service,
         kSecAttrAccount as String: "archive-client"]
    }

    static func storeToken(_ token: String) -> Bool {
        let item = query()
        let attributes: [String: Any] = [kSecValueData as String: Data(token.utf8)]
        let result = SecItemUpdate(item as CFDictionary, attributes as CFDictionary)
        if result == errSecItemNotFound {
            return SecItemAdd(item.merging(attributes) { _, value in value } as CFDictionary, nil) == errSecSuccess
        }
        return result == errSecSuccess
    }

    static func token() -> String? {
        var request = query()
        request[kSecReturnData as String] = true
        request[kSecMatchLimit as String] = kSecMatchLimitOne
        var item: CFTypeRef?
        guard SecItemCopyMatching(request as CFDictionary, &item) == errSecSuccess, let value = item as? Data else { return nil }
        return String(data: value, encoding: .utf8)
    }

    static func remove() {
        SecItemDelete(query() as CFDictionary)
    }

    static func origin(_ input: String) -> URL? {
        guard let address = URLComponents(string: input.trimmingCharacters(in: .whitespacesAndNewlines)),
              address.scheme == "https", address.host != nil, address.user == nil, address.password == nil,
              address.query == nil, address.fragment == nil, ["", "/"].contains(address.path) else { return nil }
        return address.url
    }
}
