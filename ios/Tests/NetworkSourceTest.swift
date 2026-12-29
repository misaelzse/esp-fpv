@testable import EspFpv
import XCTest

/// Reads a source on this computer over a real WebSocket connection.
@MainActor
final class NetworkSourceTest: XCTestCase {
    private static let status = #"{"type": "status", "version": 1, "state": "picture", "channel": "R1", "mhz": 5658, "signal": 72, "pictures": 34.7}"#

    private var source: TestSource!
    private var session: ViewerSession!

    override func tearDown() async throws {
        session?.stop()
        source?.stop()
    }

    func testStatusAndRowsArriveAndAreReported() async throws {
        try connect()
        try await waitUntil("connected") { source.connections == 1 }
        source.send(text: Self.status)
        let row = grey(row: 3, level: 7)
        source.send(rows: row)
        try await waitUntil("live") { session.condition == .live }
        XCTAssertEqual(session.status?.channel, "R1")
        XCTAssertEqual(session.picture.grey[3 * 160], 0x77)
        session.source.reportSeen()
        try await waitUntil("reported") { source.reports.last == row.count }
        XCTAssertEqual(source.reports.first, 0, "A status is answered too")
    }

    func testABrokenConnectionIsOpenedAgainWithAnEmptyPicture() async throws {
        try connect()
        try await waitUntil("connected") { source.connections == 1 }
        source.send(text: Self.status)
        source.send(rows: grey(row: 3, level: 7))
        try await waitUntil("live") { session.condition == .live }
        source.cut()
        try await waitUntil("without the old channel and signal") { session.status == nil }
        try await waitUntil("connected again") { source.connections == 2 }
        let row = grey(row: 5, level: 9)
        source.send(rows: row)
        try await waitUntil("live again") { session.picture.grey[5 * 160] == 0x99 }
        XCTAssertEqual(session.picture.grey[3 * 160], 0, "Nothing of the first connection is left")
        session.source.reportSeen()
        try await waitUntil("counted from the start") { source.reports.last == row.count }
    }

    func testASilentSourceCountsAsLost() async throws {
        try connect()
        try await waitUntil("connected") { source.connections == 1 }
        source.send(text: Self.status)
        try await waitUntil("connected again without any help") { source.connections == 2 }
    }

    func testTheEndOfSharingIsFinal() async throws {
        try connect()
        try await waitUntil("connected") { source.connections == 1 }
        source.send(text: Self.status)
        try await waitUntil("status") { session.status != nil }
        source.end()
        try await waitUntil("ended") { session.condition == .covered(.ended) }
        session.start()
        try await Task.sleep(for: .seconds(1))
        XCTAssertEqual(source.connections, 1)
    }

    func testAWrongKeyIsNotTriedAgain() async throws {
        try connect(refusal: 404)
        try await waitUntil("refused") { session.condition == .covered(.refused) }
        session.start()
        try await Task.sleep(for: .seconds(1))
        XCTAssertEqual(source.requests, 1)
    }

    func testAFullSourceIsAskedAgain() async throws {
        try connect(refusal: 503)
        try await waitUntil("full") { session.condition == .covered(.full) }
    }

    func testAHiddenAppHasNoConnection() async throws {
        try connect()
        source.show(status: Self.status, rows: try ExampleSession.named("fast-color.json").steps.compactMap(\.binary))
        try await waitUntil("counted") { session.picturesPerSecond > 0 }
        session.stop()
        XCTAssertEqual(session.condition, .covered(.connecting))
        XCTAssertEqual(session.picturesPerSecond, 0)
        try await Task.sleep(for: .seconds(1))
        XCTAssertEqual(source.connections, 1)
        session.start()
        try await waitUntil("connected again") { source.connections == 2 }
    }

    func testTheWaitGrowsToTwoSeconds() {
        var delay = RetryDelay()
        XCTAssertEqual((0..<4).map { _ in delay.next() }, [.milliseconds(500), .seconds(1), .seconds(2), .seconds(2)])
        delay.reset()
        XCTAssertEqual(delay.next(), .milliseconds(500))
    }

    private func connect(refusal: Int? = nil) throws {
        source = try TestSource(refusal: refusal)
        let address = try XCTUnwrap(ShareAddress(code: source.address))
        session = ViewerSession(source: NetworkSource(address: address))
        session.start()
    }

    private func waitUntil(_ what: String, _ isTrue: () -> Bool) async throws {
        let end = ContinuousClock.now + .seconds(15)
        while !isTrue() {
            guard ContinuousClock.now < end else { return XCTFail("Not in time: \(what)") }
            try await Task.sleep(for: .milliseconds(20))
        }
    }
}
