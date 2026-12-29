@testable import EspFpv
import XCTest

final class LanguagesTest: XCTestCase {
    func testBothLanguagesHaveTheSameTexts() throws {
        for table in ["Localizable", "InfoPlist"] {
            let english = try texts("en", table), spanish = try texts("es", table)
            XCTAssertEqual(Set(english.keys), Set(spanish.keys), table)
            XCTAssertFalse((Array(english.values) + Array(spanish.values)).contains(""), table)
        }
    }

    func testEveryStateHasAText() throws {
        let english = try texts("en", "Localizable")
        for reason in PictureCondition.Reason.allCases {
            XCTAssertNotNil(english[reason.textKey], reason.rawValue)
        }
    }

    private func texts(_ language: String, _ table: String) throws -> [String: String] {
        let file = try XCTUnwrap(Bundle.module.url(forResource: "Resources/\(language).lproj/\(table)", withExtension: "strings"))
        return try XCTUnwrap(NSDictionary(contentsOf: file) as? [String: String])
    }
}
