import Foundation
import Network

/// The address of a shared picture. Only addresses of the local network are accepted, whatever a code contains.
struct ShareAddress: Equatable {
    let host: String
    let port: Int
    let key: ShareKey

    init?(host: String, port: Int, key: ShareKey) {
        guard Self.isLocal(host), 1...65535 ~= port else { return nil }
        self.host = host
        self.port = port
        self.key = key
    }

    /// Reads the content of a QR code, such as `http://192.168.1.23:8080/k7m3xq/`.
    init?(code: String) {
        guard let parts = URLComponents(string: code), parts.scheme == "http", let host = parts.host,
              parts.user == nil, parts.password == nil, parts.query == nil, parts.fragment == nil,
              parts.path.hasPrefix("/"), parts.path.hasSuffix("/"),
              let key = ShareKey(String(parts.path.dropFirst().dropLast())) else { return nil }
        self.init(host: host, port: parts.port ?? 80, key: key)
    }

    var stream: URL {
        URL(string: "ws://\(host):\(port)/\(key.text)/stream")!
    }

    private static func isLocal(_ host: String) -> Bool {
        // The description is compared because the short forms of an address, such as 10.1, are accepted too.
        guard let address = IPv4Address(host), "\(address)" == host else { return false }
        let bytes = [UInt8](address.rawValue)
        #if targetEnvironment(simulator) || os(macOS)
        // The source of the tests runs on the same computer. An iPhone never accepts its own address.
        if address == .loopback { return true }
        #endif
        return switch (bytes[0], bytes[1]) {
        case (10, _), (192, 168), (172, 16...31): true
        default: false
        }
    }
}
