/// CRC-16/CCITT-FALSE, which the board puts at the end of every packet.
enum Checksum {
    private static let table: [UInt16] = (0..<256).map { byte in
        (0..<8).reduce(UInt16(byte) << 8) { value, _ in value & 0x8000 == 0 ? value << 1 : value << 1 ^ 0x1021 }
    }

    static func of(_ bytes: UnsafeRawBufferPointer) -> UInt16 {
        table.withUnsafeBufferPointer { table in
            bytes.reduce(0xFFFF) { value, byte in value << 8 ^ table[Int(value >> 8 ^ UInt16(byte))] }
        }
    }
}
