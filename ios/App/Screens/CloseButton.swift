import SwiftUI

/// The cross that leaves a screen, at the same size everywhere.
struct CloseButton: View {
    let close: () -> Void

    var body: some View {
        Button(action: close) { Image(systemName: "xmark") }
            .buttonStyle(PictureButtonStyle())
            .accessibilityLabel("close")
            .accessibilityIdentifier("close")
    }
}
