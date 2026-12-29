import SwiftUI

/// Hides a picture that is not live any more, and says what is happening instead.
struct PictureCover: View {
    let reason: PictureCondition.Reason
    let close: () -> Void

    private var isFinal: Bool { reason == .ended || reason == .refused }

    var body: some View {
        ZStack {
            RadialGradient(colors: [Theme.button, Theme.background], center: .center, startRadius: 0, endRadius: 420)
                .ignoresSafeArea()
            ScrollsIfNeeded {
                VStack(spacing: 16) {
                    if !isFinal { ProgressView().controlSize(.large).tint(Theme.accent) }
                    Text(LocalizedStringKey(reason.textKey)).font(.title3.weight(.semibold))
                    if reason == .lost { Text("state.lost.help").font(.subheadline).foregroundStyle(Theme.quietText) }
                    if isFinal {
                        Button("viewer.back", action: close)
                            .buttonStyle(WideButtonStyle(isMain: true))
                            .accessibilityIdentifier("back")
                    }
                }
                .multilineTextAlignment(.center)
                .frame(maxWidth: 380)
                .padding(24)
            }
        }
    }
}
