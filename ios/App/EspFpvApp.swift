import SwiftUI

@main
struct EspFpvApp: App {
    var body: some Scene {
        WindowGroup {
            RootScreen()
                .preferredColorScheme(.dark)
                .tint(Theme.accent)
        }
    }
}
