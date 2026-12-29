@testable import EspFpv
import XCTest

/// Finds a source by its name. The name is announced only to programs on this computer.
@MainActor
final class SourceFinderTest: XCTestCase {
    func testAnAnnouncedSourceLeadsToItsAddress() async throws {
        let source = try TestSource(), finder = SourceFinder()
        defer { source.stop() }
        let announcement = LocalAnnouncement(name: "esp-fpv 47", port: source.port)
        finder.start()
        defer { finder.stop() }
        let end = ContinuousClock.now + .seconds(15)
        while finder.sources.isEmpty, ContinuousClock.now < end { try await Task.sleep(for: .milliseconds(50)) }
        let found = try XCTUnwrap(finder.sources.first { $0.name == "esp-fpv 47" })
        let address = await SourceResolver.address(of: found.endpoint)
        XCTAssertEqual(address?.host, "127.0.0.1")
        XCTAssertEqual(address?.port, source.port)
        withExtendedLifetime(announcement) {}
    }
}
