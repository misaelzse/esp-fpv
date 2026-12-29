import SwiftUI

/// The picture on the whole screen, with one line of facts, one button for more, and the warnings.
struct ViewerScreen: View {
    @ObservedObject var session: ViewerSession
    let close: () -> Void

    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("inColor") private var inColor = true
    @AppStorage("fillsScreen") private var fillsScreen = false
    @State private var showsMore = false

    private var isDemo: Bool { session.source is DemoSource }

    private var showsPicture: Bool {
        if case .covered = session.condition { return false }
        return true
    }

    /// Without a channel and a picture the cover says everything there is to say.
    private var hasFacts: Bool { session.status?.channel != nil || session.picturesPerSecond > 0 }

    var body: some View {
        ZStack {
            Theme.behindPicture.ignoresSafeArea()
            picture.ignoresSafeArea()
            if case .covered(let reason) = session.condition { PictureCover(reason: reason, close: close) }
            if session.condition == .late { Notice("viewer.late", icon: "pause.fill", isUrgent: true) }
            if showsMore { more }
            VStack(alignment: .leading, spacing: 8) {
                topLine
                Spacer()
                if isDemo { Notice("viewer.demo", icon: "wand.and.stars") }
                Notice("viewer.no_flight", icon: "exclamationmark.triangle")
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 8)
            // Larger letters would leave no room for the picture between them.
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        }
        .foregroundStyle(Theme.text)
        .statusBarHidden()
        .persistentSystemOverlays(.hidden)
        .onAppear { session.start() }
        .onDisappear {
            session.stop()
            keepAwake(false)
        }
        .onChange(of: scenePhase) { phase in
            switch phase {
            case .active: session.start()
            case .background: session.stop()
            default: break
            }
        }
        .onChange(of: showsPicture, perform: keepAwake)
    }

    private var picture: some View {
        // Every size of the board is a 4:3 picture, whatever the shape of its pixels.
        Color.clear.overlay {
            PictureSurface(session: session, inColor: inColor)
                .aspectRatio(4 / 3, contentMode: fillsScreen ? .fill : .fit)
        }
        .clipped()
        .accessibilityElement()
        .accessibilityLabel("viewer.picture")
        .accessibilityIdentifier("picture")
    }

    private var more: some View {
        MorePanel(source: session.source, hasColor: session.hasColor, inColor: $inColor, fillsScreen: $fillsScreen) {
            showsMore = false
        }
    }

    private var topLine: some View {
        HStack(spacing: 6) {
            CloseButton(close: close)
            Spacer(minLength: 0)
            if hasFacts {
                // The empty space beside it takes only what the line leaves over.
                StatusLine(status: session.status, picturesPerSecond: session.picturesPerSecond).layoutPriority(1)
            }
            Spacer(minLength: 0)
            Button("viewer.more") { showsMore.toggle() }
                .buttonStyle(PictureButtonStyle())
                .fixedSize()
                .accessibilityIdentifier("more")
        }
    }

    private func keepAwake(_ isNeeded: Bool) {
        UIApplication.shared.isIdleTimerDisabled = isNeeded
    }
}
