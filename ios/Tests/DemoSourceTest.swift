@testable import EspFpv
import XCTest

@MainActor
final class DemoSourceTest: XCTestCase {
    func testTheDemoPassesThroughTheSameReaderInBothSizes() async throws {
        let demo = DemoSource(), session = ViewerSession(source: demo)
        session.start()
        defer { session.stop() }
        try await Task.sleep(for: .milliseconds(300))
        XCTAssertEqual(session.condition, .live)
        XCTAssertEqual([session.picture.width, session.picture.height], [160, 240])
        XCTAssertFalse(session.picture.color.isEmpty)
        demo.showsDetail = true
        try await Task.sleep(for: .milliseconds(300))
        XCTAssertEqual([session.picture.width, session.picture.height], [320, 240])
        XCTAssertFalse(session.picture.color.isEmpty)
    }
}
