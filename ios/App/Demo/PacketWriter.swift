import Foundation

/// Makes packets like those of the board, so that the demo takes the same way as real video.
enum PacketWriter {
    enum Flags {
        static let fourBitGrey: UInt8 = 1
        static let color: UInt8 = 5
    }

    struct Header {
        var number: UInt8
        var row: Int
        var width: Int
        var height: Int
    }

    static func append(_ payload: some Collection<UInt8>, flags: UInt8, header: Header, to message: inout Data) {
        let start = message.count
        message.append(contentsOf: [0xC5, 0x56, flags, header.number])
        for value in [header.row, header.width, header.height] { append(UInt16(value), to: &message) }
        message.append(contentsOf: payload)
        let checksum = message.withUnsafeBytes { Checksum.of(.init(rebasing: $0[(start + 2)...])) }
        append(checksum, to: &message)
    }

    private static func append(_ value: UInt16, to message: inout Data) {
        message.append(UInt8(value & 255))
        message.append(UInt8(value >> 8))
    }
}
