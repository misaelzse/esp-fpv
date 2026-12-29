@testable import EspFpv
import CryptoKit
import Metal
import XCTest

/// Plays the sessions of the contract through the reader and the graphics chip, as in the app.
@MainActor
final class ExampleSessionsTest: XCTestCase {
    func testColorAndOnlyNewRows() async throws { try await play("fast-color.json") }

    func testChangesOfSizeAndDepth() async throws { try await play("sizes.json") }

    func testDamagedRowsAndUnknownMessages() async throws { try await play("faults.json") }

    private func play(_ name: String) async throws {
        let picture = Picture(), renderer = try await PictureRenderer()
        var status: StreamStatus?
        var bytes = 0
        for (number, step) in try ExampleSession.named(name).steps.enumerated() {
            let place = "\(name), step \(number)"
            if let text = step.text { status = StreamStatus(message: text) ?? status }
            if let message = step.binary {
                PacketReader.read(message, into: picture)
                bytes += message.count
            }
            if let report = step.report { XCTAssertEqual(bytes, report.bytes, place) }
            guard let expected = step.expect else { continue }
            if let state = expected.state {
                XCTAssertEqual(status?.state.rawValue, state, place)
                XCTAssertEqual(status?.channel, expected.channel, place)
                XCTAssertEqual(status?.signal, expected.signal, place)
                continue
            }
            XCTAssertEqual(picture.width, expected.width, place)
            XCTAssertEqual(picture.height, expected.height, place)
            XCTAssertEqual(SHA256.hash(data: picture.grey).map { String(format: "%02x", $0) }.joined(), expected.greySha256, place)
            renderer.take(picture)
            let drawn = try DrawnPicture(renderer, width: picture.width, height: picture.height)
            for point in expected.points ?? [] {
                let shown = drawn.color(x: point[0], y: point[1])
                for (wanted, part) in zip(point[2...], shown) {
                    XCTAssertEqual(Double(part), Double(wanted), accuracy: 1, "\(place), at \(point[0]), \(point[1])")
                }
            }
        }
    }
}
