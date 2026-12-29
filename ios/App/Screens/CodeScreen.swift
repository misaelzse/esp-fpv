import SwiftUI

/// Shows what the camera sees until it finds the code of a source.
struct CodeScreen: View {
    let found: (ShareAddress) -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var camera = CodeCamera()
    @State private var isForeign = false

    var body: some View {
        ZStack {
            Theme.behindPicture.ignoresSafeArea()
            if camera.state == .ready { CameraPreview(session: camera.session).ignoresSafeArea() }
            VStack(spacing: 14) {
                HStack {
                    Spacer()
                    CloseButton { dismiss() }
                }
                Spacer()
                Text(hint)
                    .multilineTextAlignment(.center)
                    .padding(14)
                    .background(Theme.overPicture, in: RoundedRectangle(cornerRadius: Theme.corner))
                if camera.state == .denied { SettingsButton().frame(maxWidth: 320) }
            }
            .foregroundStyle(Theme.text)
            .padding(18)
        }
        .task { await camera.start() }
        .onDisappear { camera.stop() }
        .onChange(of: camera.code) { code in
            guard let code else { return }
            guard let address = ShareAddress(code: code) else {
                isForeign = true
                return
            }
            found(address)
            dismiss()
        }
    }

    private var hint: LocalizedStringKey {
        switch camera.state {
        case .denied: "code.denied"
        case .missing: "code.no_camera"
        case .starting, .ready: isForeign ? "code.foreign" : "code.hint"
        }
    }
}
