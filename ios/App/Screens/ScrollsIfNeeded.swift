import SwiftUI

/// Shows its content as it is, and lets it scroll where large letters need more height than the phone has.
struct ScrollsIfNeeded<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        ViewThatFits(in: .vertical) {
            content
            ScrollView { content }
        }
    }
}
