import Foundation

/// One of the example sessions of docs/shared-pictures.md.
struct ExampleSession: Decodable {
    struct Step: Decodable {
        let text: String?
        let binary: Data?
        let report: Report?
        let expect: Expectation?
    }

    struct Report: Decodable {
        let bytes: Int
    }

    struct Expectation: Decodable {
        let state: String?
        let channel: String?
        let signal: Int?
        let width: Int?
        let height: Int?
        let greySha256: String?
        let points: [[Int]]?
    }

    let steps: [Step]

    private static var resources: Bundle {
        #if SWIFT_PACKAGE
        return .module
        #else
        final class Marker {}
        return Bundle(for: Marker.self)
        #endif
    }

    static func named(_ name: String) throws -> ExampleSession {
        let folder = resources.resourceURL!.appendingPathComponent("Fixtures")
        return try JSONDecoder().decode(Self.self, from: Data(contentsOf: folder.appendingPathComponent(name)))
    }
}
