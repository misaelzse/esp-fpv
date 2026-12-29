@testable import EspFpv
import XCTest

final class PictureRateTest: XCTestCase {
    func testTheRateIsTheMeanOfTwoSeconds() {
        var rate = PictureRate(now: 10)
        rate.add(rows: 3600, height: 120)
        rate.update(now: 10.5)
        XCTAssertEqual(rate.picturesPerSecond, 0)
        rate.update(now: 11)
        XCTAssertEqual(rate.picturesPerSecond, 30)
        rate.update(now: 12)
        XCTAssertEqual(rate.picturesPerSecond, 15)
        rate.update(now: 13)
        XCTAssertEqual(rate.picturesPerSecond, 0)
    }
}
