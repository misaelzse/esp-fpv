import Foundation

/// The simulator has no camera, so there a test can name the source: `-address http://127.0.0.1:8080/k7m3xq/`.
enum LaunchAddress {
    static var address: ShareAddress? {
        #if targetEnvironment(simulator)
        UserDefaults.standard.string(forKey: "address").flatMap(ShareAddress.init(code:))
        #else
        nil
        #endif
    }
}
