import SwiftUI

/// The first screen: scan the code of a source, or choose one that was found on the network.
struct ConnectScreen: View {
    let open: (PictureSource) -> Void

    @StateObject private var finder = SourceFinder()
    /// Looking for the first time makes the system ask for permission, so it waits until the person asks for it.
    @AppStorage("looksOnNetwork") private var looksOnNetwork = false
    @State private var isScanning = false
    @State private var chosen: SourceFinder.Found?
    @Environment(\.verticalSizeClass) private var height
    /// Opened when the camera or the question for the key is gone, because both hang on this screen.
    @State private var address: ShareAddress?

    /// Sideways every button fits beside the text, and nothing waits below the edge.
    private var isSideways: Bool { height == .compact }

    private var textAndButtons: AnyLayout {
        isSideways ? AnyLayout(HStackLayout(alignment: .top, spacing: 32)) : AnyLayout(VStackLayout(spacing: 22))
    }

    var body: some View {
        ScrollView {
            textAndButtons {
                introduction
                buttons
            }
            .foregroundStyle(Theme.text)
            .frame(maxWidth: isSideways ? 820 : 460)
            .padding(24)
            .frame(maxWidth: .infinity)
        }
        .background(Theme.background.ignoresSafeArea())
        .onAppear { if looksOnNetwork { finder.start() } }
        .onDisappear { finder.stop() }
        .fullScreenCover(isPresented: $isScanning, onDismiss: openAddress) {
            CodeScreen { address = $0 }
        }
        .sheet(item: $chosen, onDismiss: openAddress) { found in
            KeyScreen(found: found) { address = $0 }
        }
    }

    private var introduction: some View {
        VStack(alignment: .leading, spacing: isSideways ? 12 : 22) {
            Text(verbatim: "esp-fpv").font(.title3.weight(.semibold)).foregroundStyle(Theme.accent)
            Text("connect.title").font(.largeTitle.bold())
            Text("connect.why").foregroundStyle(Theme.quietText)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private var buttons: some View {
        VStack(alignment: .leading, spacing: isSideways ? 14 : 22) {
            Button { isScanning = true } label: { Label("connect.scan", systemImage: "qrcode.viewfinder") }
                .buttonStyle(WideButtonStyle(isMain: true))
                .accessibilityIdentifier("scan")
            network
            Button { open(DemoSource()) } label: { Label("connect.demo", systemImage: "play.fill") }
                .buttonStyle(WideButtonStyle())
                .accessibilityIdentifier("demo")
        }
    }

    private func openAddress() {
        if let address { open(NetworkSource(address: address)) }
    }

    @ViewBuilder
    private var network: some View {
        if looksOnNetwork {
            VStack(alignment: .leading, spacing: 10) {
                Text("connect.nearby").font(.headline)
                ForEach(finder.sources) { found in
                    Button { chosen = found } label: { Label(found.name, systemImage: "wifi") }
                        .buttonStyle(WideButtonStyle())
                }
                if finder.isDenied {
                    Text("connect.denied").font(.subheadline).foregroundStyle(Theme.warning)
                    SettingsButton()
                } else if finder.sources.isEmpty {
                    Label { Text("connect.looking") } icon: { ProgressView() }
                        .font(.subheadline)
                        .foregroundStyle(Theme.quietText)
                }
            }
        } else {
            Button {
                looksOnNetwork = true
                finder.start()
            } label: { Label("connect.look", systemImage: "wifi") }
                .buttonStyle(WideButtonStyle())
                .accessibilityIdentifier("look")
        }
    }
}

/// Opens the page of this app in the settings of the phone, where permissions can be changed.
struct SettingsButton: View {
    @Environment(\.openURL) private var openURL

    var body: some View {
        Button("settings.open") {
            if let page = URL(string: UIApplication.openSettingsURLString) { openURL(page) }
        }
        .buttonStyle(WideButtonStyle())
    }
}
