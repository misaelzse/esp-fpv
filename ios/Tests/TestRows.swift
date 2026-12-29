@testable import EspFpv
import Foundation

/// The Mac has an old type of the same name, so the tests have to say which one they mean.
typealias Picture = EspFpv.Picture

/// Rows of one level and one color, 160 x 120, with good checksums.
func grey(row: Int, level: UInt8, number: UInt8 = 0) -> Data {
    packet([UInt8](repeating: level << 4 | level, count: 80), flags: PacketWriter.Flags.fourBitGrey, row: row, number: number)
}

func color(row: Int, pair: UInt8 = 0x4A, number: UInt8 = 0) -> Data {
    packet([UInt8](repeating: pair, count: 40), flags: PacketWriter.Flags.color, row: row, number: number)
}

private func packet(_ payload: [UInt8], flags: UInt8, row: Int, number: UInt8) -> Data {
    var message = Data()
    PacketWriter.append(payload, flags: flags, header: .init(number: number, row: row, width: 160, height: 120), to: &message)
    return message
}
