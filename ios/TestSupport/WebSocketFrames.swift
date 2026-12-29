import CryptoKit
import Foundation

/// The little of RFC 6455 that a source needs: whole frames, and short masked ones from the reader.
enum WebSocketFrames {
    enum Kind: UInt8 {
        case text = 1, binary = 2, close = 8, ping = 9, pong = 10
    }

    static func acceptance(of key: String) -> String {
        let joined = Data((key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").utf8)
        return Data(Insecure.SHA1.hash(data: joined)).base64EncodedString()
    }

    static func frame(_ kind: Kind, _ content: Data) -> Data {
        var frame = Data([0x80 | kind.rawValue])
        if content.count < 126 {
            frame.append(UInt8(content.count))
        } else {
            frame.append(contentsOf: [126, UInt8(content.count >> 8), UInt8(content.count & 255)])
        }
        return frame + content
    }

    /// Takes the next whole frame of a reader out of `bytes`, or returns nil if it has not arrived completely.
    static func take(from bytes: inout Data) -> (kind: Kind, content: Data)? {
        let all = [UInt8](bytes)
        guard all.count >= 6 else { return nil }
        let end = 6 + Int(all[1] & 127)
        guard all.count >= end, let kind = Kind(rawValue: all[0] & 15) else { return nil }
        let content = all[6..<end].enumerated().map { $1 ^ all[2 + $0 % 4] }
        bytes = Data(all[end...])
        return (kind, Data(content))
    }
}
