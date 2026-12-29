@testable import EspFpv
import Foundation

/// The Mac has an old type of the same name, so the tests have to say which one they mean.
typealias Picture = EspFpv.Picture

/// Rows of one level and one color, 160 x 120, with good checksums.
func grey(row: Int, level: UInt8, number: UInt8 = 0) -> Data {
    packet([UInt8](repeating: level << 4 | level, count: 80), flags: [.fourBits], row: row, number: number)
}

func color(row: Int, pair: UInt8 = 0x4A, number: UInt8 = 0) -> Data {
    packet([UInt8](repeating: pair, count: 40), flags: [.fourBits, .color], row: row, number: number)
}

func packet(_ payload: [UInt8], flags: Packet.Flags, row: Int, number: UInt8 = 0, width: Int = 160, height: Int = 120) -> Data {
    var message = Data()
    PacketWriter.append(payload, flags: flags, header: .init(number: number, row: row, width: width, height: height), to: &message)
    return message
}
