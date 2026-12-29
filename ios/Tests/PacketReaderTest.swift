@testable import EspFpv
import XCTest

@MainActor
final class PacketReaderTest: XCTestCase {
    private let picture = Picture()

    func testARowOfFourBitsFillsItsPixels() {
        XCTAssertEqual(PacketReader.read(grey(row: 2, level: 0x9), into: picture), 1)
        XCTAssertEqual(picture.grey[2 * 160], 0x99)
        XCTAssertEqual(picture.grey[2 * 160 + 159], 0x99)
        XCTAssertEqual(picture.grey[3 * 160], 0, "A row that never came stays black")
        XCTAssertEqual(picture.changedRows, 0..<120, "The first row makes a new picture")
    }

    func testOnlyNewRowsAreDrawnAgain() {
        PacketReader.read(grey(row: 0, level: 1), into: picture)
        picture.markDrawn()
        PacketReader.read(grey(row: 7, level: 1) + grey(row: 5, level: 1), into: picture)
        XCTAssertEqual(picture.changedRows, 5..<8)
    }

    func testEveryDamagedByteIsNoticed() {
        let good = grey(row: 4, level: 0xF)
        for at in good.indices {
            var damaged = good
            damaged[at] ^= 0x20
            XCTAssertEqual(PacketReader.read(damaged, into: picture), 0, "Byte \(at)")
        }
        XCTAssertTrue(picture.isEmpty)
    }

    func testAGoodRowBehindADamagedOneCounts() {
        var message = grey(row: 4, level: 0xF)
        message[20] ^= 1
        message.append(grey(row: 5, level: 0xA))
        XCTAssertEqual(PacketReader.read(message, into: picture), 1)
        XCTAssertEqual(picture.grey[5 * 160], 0xAA)
        XCTAssertEqual(picture.grey[4 * 160], 0)
    }

    func testACutRowDoesNotGoOnInTheNextMessage() {
        let row = grey(row: 4, level: 0xF)
        XCTAssertEqual(PacketReader.read(row.prefix(50), into: picture), 0)
        XCTAssertEqual(PacketReader.read(row.suffix(from: 50), into: picture), 0)
    }

    func testAPartOfALargerBufferIsRead() {
        let message = Data([1, 2, 3]) + grey(row: 1, level: 3)
        XCTAssertEqual(PacketReader.read(message.dropFirst(3), into: picture), 1)
    }

    func testColorNeedsItsOwnRowJustBefore() {
        PacketReader.read(grey(row: 8, level: 5) + grey(row: 9, level: 5) + color(row: 8), into: picture)
        PacketReader.read(color(row: 9), into: picture)
        PacketReader.read(grey(row: 10, level: 5) + color(row: 10, number: 1), into: picture)
        var damaged = grey(row: 11, level: 5)
        damaged[20] ^= 1
        PacketReader.read(grey(row: 8, level: 5) + damaged + color(row: 8), into: picture)
        XCTAssertTrue(picture.color.isEmpty)
        PacketReader.read(grey(row: 8, level: 5) + color(row: 8), into: picture)
        XCTAssertFalse(picture.color.isEmpty)
    }

    func testEverySizeHasColorAndTwoHalves() {
        for (width, height) in [(160, 240), (240, 240), (320, 240), (320, 288)] {
            let row = height - 2, grey = [UInt8](repeating: 0x77, count: width / 2), color = [UInt8](repeating: 0x4A, count: 40)
            for half in [[], Packet.Flags.lowerHalf] {
                picture.clear()
                let message = packet(grey, flags: half.union(.fourBits), row: row, width: width, height: height)
                    + packet(color, flags: half.union([.fourBits, .color]), row: row, width: width, height: height)
                XCTAssertEqual(PacketReader.read(message, into: picture), 1)
                XCTAssertFalse(picture.color.isEmpty, "\(width) x \(height)")
            }
        }
    }

    func testBothHalvesBelongToOnePicture() {
        PacketReader.read(grey(row: 8, level: 5), into: picture)
        PacketReader.read(packet([UInt8](repeating: 0x33, count: 80), flags: [.fourBits, .lowerHalf], row: 9), into: picture)
        XCTAssertEqual(picture.grey[8 * 160], 0x55)
        XCTAssertEqual(picture.grey[9 * 160], 0x33)
    }

    func testNothingUsefulIsNoProblem() {
        for message in [Data(), Data([0xC5]), Data([0xC5, 0x56]), Data(repeating: 0xC5, count: 3000)] {
            XCTAssertEqual(PacketReader.read(message, into: picture), 0)
        }
    }
}
