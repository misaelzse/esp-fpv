@testable import EspFpv
import XCTest

final class PictureConditionTest: XCTestCase {
    private let running = StreamStatus(state: .picture, channel: "R1", mhz: 5658, signal: 72)

    func testAnOldPictureIsFirstMarkedAndThenCovered() {
        XCTAssertEqual(condition(silence: 0.29), .live)
        XCTAssertEqual(condition(silence: 0.3), .late)
        XCTAssertEqual(condition(silence: 0.99), .late)
        XCTAssertEqual(condition(silence: 1), .covered(.waiting))
        XCTAssertEqual(condition(silence: nil), .covered(.waiting))
    }

    func testTheCoverSaysWhatTheBoardIsDoing() {
        func reason(_ state: StreamStatus.State) -> PictureCondition {
            condition(status: .init(state: state, channel: nil, mhz: nil, signal: nil), silence: 5)
        }
        XCTAssertEqual(reason(.noPicture), .covered(.noPicture))
        XCTAssertEqual(reason(.searching), .covered(.searching))
        XCTAssertEqual(reason(.noBoard), .covered(.noBoard))
    }

    func testALostConnectionCoversThePictureOnlyWhenItIsOld() {
        XCTAssertEqual(condition(link: .lost, silence: 0.5), .late)
        XCTAssertEqual(condition(link: .lost, silence: 1.2), .covered(.lost))
        XCTAssertEqual(condition(link: .full, silence: nil), .covered(.full))
        XCTAssertEqual(condition(link: .ended, silence: 0), .covered(.ended))
        XCTAssertEqual(condition(link: .refused, silence: 0), .covered(.refused))
    }

    private func condition(link: LinkState = .open, status: StreamStatus? = nil, silence: TimeInterval?) -> PictureCondition {
        PictureCondition(link: link, status: status ?? running, silence: silence)
    }
}
