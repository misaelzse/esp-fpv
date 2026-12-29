// swift-tools-version: 6.0
import PackageDescription

/// The parts of the app that need no phone, so that their tests run on the Mac without a simulator.
/// The app itself is built by EspFpv.xcodeproj from the same files.
let package = Package(
    name: "EspFpv",
    defaultLocalization: "en",
    platforms: [.iOS(.v16), .macOS(.v13)],
    products: [.library(name: "EspFpv", targets: ["EspFpv"])],
    targets: [
        .target(
            name: "EspFpv",
            path: "App",
            exclude: ["EspFpvApp.swift", "Drawing/PictureSurface.swift", "Screens", "Resources"]
        ),
        .testTarget(
            name: "EspFpvTests",
            dependencies: ["EspFpv"],
            path: ".",
            exclude: ["App", "Config", "EspFpv.xcodeproj", "README.md", "ScreenTests", "test.sh"],
            sources: ["Tests", "TestSupport"],
            resources: [.copy("Fixtures"), .copy("App/Resources")]
        ),
    ]
)
