import XCTest

/// Uses the app like a person, in both languages, and keeps a picture of every screen.
@MainActor
final class ScreensTest: XCTestCase {
    /// Long, because a busy computer can take many seconds to start the app.
    private static let patience = 60.0

    private var app: XCUIApplication!
    private var language = ""

    override func setUp() async throws {
        continueAfterFailure = false
    }

    /// The next test starts upright only if the phone was turned back while this app was still open.
    override func tearDown() async throws {
        XCUIDevice.shared.orientation = .portrait
        app.terminate()
    }

    func testInSpanish() throws { try useTheApp(in: "es") }

    func testInEnglish() throws { try useTheApp(in: "en") }

    func testASourceInTheNetwork() throws {
        let source = try TestSource(), rows = try ExampleSession.named("fast-color.json").steps.compactMap(\.binary)
        defer { source.stop() }
        source.show(status: status("searching"))
        launch(in: "es", arguments: ["-address", source.address])
        XCTAssertTrue(app.staticTexts["Buscando el dron…"].waitForExistence(timeout: Self.patience))
        keepPicture("network-searching")
        source.show(status: status("picture"), rows: rows)
        XCTAssertTrue(app.staticTexts["Buscando el dron…"].waitForNonExistence(timeout: Self.patience))
        XCUIDevice.shared.orientation = .landscapeLeft
        app.buttons["more"].tap()
        XCTAssertTrue(app.switches["color"].waitForExistence(timeout: Self.patience))
        keepPicture("network-more")
        app.buttons["more"].tap()
        XCTAssertTrue(app.switches["color"].waitForNonExistence(timeout: Self.patience))
        keepPicture("network-picture")
        source.show(status: status("picture"), rows: rows, every: .milliseconds(900))
        XCTAssertTrue(app.staticTexts["La imagen se detuvo"].waitForExistence(timeout: Self.patience))
        keepPicture("network-late")
        source.end()
        XCTAssertTrue(app.buttons["back"].waitForExistence(timeout: Self.patience))
        keepPicture("network-ended")
    }

    func testASourceThatIsFoundByItsName() throws {
        let source = try TestSource(), rows = try ExampleSession.named("fast-color.json").steps.compactMap(\.binary)
        defer { source.stop() }
        source.show(status: status("picture"), rows: rows)
        let announcement = LocalAnnouncement(name: "esp-fpv 47", port: source.port)
        withExtendedLifetime(announcement) {
            launch(in: "es")
            XCTAssertTrue(app.buttons["scan"].waitForExistence(timeout: Self.patience))
            // The app remembers that it may look, so the button is there only the first time.
            if app.buttons["look"].exists { app.buttons["look"].tap() }
            XCTAssertTrue(app.buttons["esp-fpv 47"].waitForExistence(timeout: Self.patience))
            keepPicture("found")
            app.buttons["esp-fpv 47"].tap()
            let field = app.textFields["key"]
            XCTAssertTrue(field.waitForExistence(timeout: Self.patience))
            field.tap()
            field.typeText(TestSource.key)
            keepPicture("key")
            // A new simulator explains its keyboard above the button, so the key of the keyboard is used.
            field.typeText("\n")
            XCTAssertTrue(app.buttons["more"].waitForExistence(timeout: Self.patience))
            wait(until: source.connections == 1)
        }
    }

    private func useTheApp(in language: String) throws {
        launch(in: language)
        XCTAssertTrue(app.buttons["scan"].waitForExistence(timeout: Self.patience))
        keepPicture("connect")
        app.buttons["demo"].tap()
        XCTAssertTrue(app.buttons["more"].waitForExistence(timeout: Self.patience))
        keepPicture("demo-portrait")
        XCUIDevice.shared.orientation = .landscapeLeft
        app.buttons["more"].tap()
        XCTAssertTrue(app.buttons["detail"].waitForExistence(timeout: Self.patience))
        keepPicture("demo-more")
        app.buttons["detail"].tap()
        XCTAssertTrue(app.switches["color"].waitForExistence(timeout: Self.patience))
        wait(until: !self.app.switches["color"].isEnabled)
        keepPicture("demo-detail")
        app.buttons["fast"].tap()
        app.buttons["more"].tap()
        XCTAssertTrue(app.switches["color"].waitForNonExistence(timeout: Self.patience))
        keepPicture("demo-landscape")
        app.buttons["close"].tap()
        XCTAssertTrue(app.buttons["scan"].waitForExistence(timeout: Self.patience))
    }

    private func launch(in language: String, arguments: [String] = []) {
        self.language = language
        app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(\(language))", "-AppleLocale", language] + arguments
        app.launch()
    }

    private func wait(until isTrue: @autoclosure @escaping () -> Bool) {
        let met = expectation(for: NSPredicate { _, _ in isTrue() }, evaluatedWith: nil)
        wait(for: [met], timeout: Self.patience)
    }

    private func status(_ state: String) -> String {
        #"{"type": "status", "version": 1, "state": "\#(state)", "channel": "R1", "mhz": 5658, "signal": 72, "pictures": 34.7}"#
    }

    private func keepPicture(_ name: String) {
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = "\(name)-\(language)"
        picture.lifetime = .keepAlways
        add(picture)
    }
}
