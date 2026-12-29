@testable import EspFpv
import XCTest

@MainActor
final class ColorRowsTest: XCTestCase {
    private let picture = Picture()

    func testRowsBetweenTwoColorsGetAMixture() {
        PacketReader.read(grey(row: 8, level: 5) + color(row: 8, pair: 0x40), into: picture)
        PacketReader.read(grey(row: 12, level: 5) + color(row: 12, pair: 0x84), into: picture)
        XCTAssertEqual(blueAndRed(row: 8), [0x40, 0x00])
        XCTAssertEqual(blueAndRed(row: 9), [0x50, 0x10])
        XCTAssertEqual(blueAndRed(row: 10), [0x60, 0x20])
        XCTAssertEqual(blueAndRed(row: 12), [0x80, 0x40])
    }

    func testAColorReachesFourRows() {
        PacketReader.read(grey(row: 8, level: 5) + color(row: 8, pair: 0x4A), into: picture)
        XCTAssertEqual(blueAndRed(row: 3), [128, 128])
        XCTAssertEqual(blueAndRed(row: 4), [0x40, 0xA0])
        XCTAssertEqual(blueAndRed(row: 12), [0x40, 0xA0])
        XCTAssertEqual(blueAndRed(row: 13), [128, 128])
    }

    func testAColorLastsTwelvePictures() {
        PacketReader.read(grey(row: 8, level: 5, number: 250) + color(row: 8, number: 250), into: picture)
        PacketReader.read(grey(row: 0, level: 5, number: 6), into: picture)
        XCTAssertFalse(picture.color.isEmpty, "From 250 to 6 there are 12 pictures")
        PacketReader.read(grey(row: 0, level: 5, number: 7), into: picture)
        XCTAssertTrue(picture.color.isEmpty)
    }

    func testRowsOfOlderPicturesDoNotAgeAColor() {
        PacketReader.read(grey(row: 8, level: 5, number: 20) + color(row: 8, number: 20), into: picture)
        for _ in 0..<30 {
            PacketReader.read(grey(row: 1, level: 5, number: 19) + grey(row: 2, level: 5, number: 20), into: picture)
        }
        XCTAssertFalse(picture.color.isEmpty)
    }

    func testColorCanBeSwitchedOff() async throws {
        PacketReader.read(grey(row: 8, level: 5) + color(row: 8, pair: 0x4A), into: picture)
        let renderer = try await PictureRenderer()
        renderer.take(picture)
        let inGrey = try DrawnPicture(renderer, width: 160, height: 120, inColor: false)
        XCTAssertEqual(inGrey.color(x: 50, y: 8), [0x55, 0x55, 0x55])
        let inColor = try DrawnPicture(renderer, width: 160, height: 120)
        XCTAssertNotEqual(inColor.color(x: 50, y: 8), [0x55, 0x55, 0x55])
    }

    private func blueAndRed(row: Int) -> [UInt8] {
        let at = 2 * ColorRows.cells * row
        return Array(picture.takeColorPlane()[at..<at + 2])
    }
}
