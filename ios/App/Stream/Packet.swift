/// One row of the board, as described in docs/shared-pictures.md. Its payload is only valid while the message is read.
struct Packet {
    enum Content {
        case fourBitGrey, eightBitGrey, color
    }

    struct Flags: OptionSet {
        let rawValue: UInt8

        static let fourBits = Flags(rawValue: 1)
        static let pal = Flags(rawValue: 2)
        static let color = Flags(rawValue: 4)
        /// The row lies half a row lower than its number says, as every second field of an interlaced picture does.
        static let lowerHalf = Flags(rawValue: 8)
        static let known: Flags = [.fourBits, .pal, .color, .lowerHalf]
    }

    static let headerSize = 10
    static let checksumSize = 2
    static let colorCells = 40
    private static let mostWidth = 1024
    private static let mostHeight = 625

    let content: Content
    let number: UInt8
    let row: Int
    let width: Int
    let height: Int
    let payload: UnsafeRawBufferPointer

    var size: Int { Self.headerSize + payload.count + Self.checksumSize }

    /// Nil if no whole, undamaged packet begins at `start`.
    init?(in message: UnsafeRawBufferPointer, at start: Int) {
        guard message.count - start > Self.headerSize + Self.checksumSize,
              message[start] == 0xC5, message[start + 1] == 0x56 else { return nil }
        func word(_ at: Int) -> Int { Int(message[at]) | Int(message[at + 1]) << 8 }
        row = word(start + 4)
        width = word(start + 6)
        height = word(start + 8)
        guard 1...Self.mostWidth ~= width, 1...Self.mostHeight ~= height, row < height,
              let kind = Self.kind(flags: Flags(rawValue: message[start + 2]), width: width) else { return nil }
        let end = start + Self.headerSize + kind.payloadSize
        guard end + Self.checksumSize <= message.count,
              Checksum.of(.init(rebasing: message[start + 2..<end])) == UInt16(word(end)) else { return nil }
        content = kind.content
        number = message[start + 3]
        payload = .init(rebasing: message[start + Self.headerSize..<end])
    }

    private static func kind(flags: Flags, width: Int) -> (content: Content, payloadSize: Int)? {
        guard flags.isSubset(of: .known) else { return nil }
        guard flags.contains(.fourBits) else { return flags.contains(.color) ? nil : (.eightBitGrey, width) }
        if flags.contains(.color) { return width.isMultiple(of: colorCells) ? (.color, colorCells) : nil }
        return width.isMultiple(of: 2) ? (.fourBitGrey, width / 2) : nil
    }

    /// Whether this color packet, coming straight after `grey`, describes the same row of the same picture.
    func colors(_ grey: Packet) -> Bool {
        grey.content != .color && (row, number, width, height) == (grey.row, grey.number, grey.width, grey.height)
    }
}
