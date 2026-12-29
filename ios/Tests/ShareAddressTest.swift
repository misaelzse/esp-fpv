@testable import EspFpv
import XCTest

final class ShareAddressTest: XCTestCase {
    func testTheCodeOfASourceLeadsToItsStream() {
        XCTAssertEqual(ShareAddress(code: "http://192.168.1.23:8080/k7m3xq/")?.stream.absoluteString,
                       "ws://192.168.1.23:8080/k7m3xq/stream")
        XCTAssertNotNil(ShareAddress(code: "http://10.0.0.2:8080/k7m3xq/"))
        XCTAssertNotNil(ShareAddress(code: "http://172.20.10.2:8080/k7m3xq/"))
    }

    func testNothingOutsideTheLocalNetworkIsOpened() {
        for code in ["http://8.8.8.8:8080/k7m3xq/", "http://172.32.0.1:8080/k7m3xq/", "http://example.com/k7m3xq/",
                     "http://192.168.1.23.example.com/k7m3xq/", "http://192.168.1.23@example.com/k7m3xq/",
                     "http://192.168.1:8080/k7m3xq/", "https://192.168.1.23:8080/k7m3xq/",
                     "ws://192.168.1.23:8080/k7m3xq/", "http://user@192.168.1.23:8080/k7m3xq/"] {
            XCTAssertNil(ShareAddress(code: code), code)
        }
    }

    func testOnlyAWholeKeyIsAccepted() {
        for path in ["", "/", "/k7m3xq", "/k7m3x/", "/k7m3xqa/", "/K7M3XQ/", "/k7m3x1/", "/k7m3xq/stream", "/k7m3xq//",
                     "/a/k7m3xq/", "/k7m3xq/?a=1", "/k7m3xq/#a"] {
            XCTAssertNil(ShareAddress(code: "http://192.168.1.23:8080" + path), path)
        }
        XCTAssertNil(ShareAddress(code: "WIFI:S:home;T:WPA;P:secret;;"))
    }

    func testTypedTextBecomesAKey() {
        XCTAssertEqual(ShareKey.cleaned(" K7M-3xq "), "k7m3xq")
        XCTAssertEqual(ShareKey.cleaned("k7m3xqabc"), "k7m3xq")
        XCTAssertEqual(ShareKey.cleaned("0o1il"), "", "Characters that look alike are in no key")
    }
}
