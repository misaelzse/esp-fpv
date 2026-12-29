import SwiftUI

/// Asks for the key of a source that was found by its name.
struct KeyScreen: View {
    let found: SourceFinder.Found
    let use: (ShareAddress) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var typed = ""
    @State private var asking: Task<Void, Never>?
    @State private var hasFailed = false
    @FocusState private var isTyping: Bool
    @Environment(\.verticalSizeClass) private var height

    /// Sideways the keyboard leaves room for little more than one line.
    private var fieldAndButton: AnyLayout {
        height == .compact ? AnyLayout(HStackLayout(spacing: 12)) : AnyLayout(VStackLayout(spacing: 18))
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: height == .compact ? 8 : 18) {
                HStack {
                    Text(found.name).font(.title2.bold())
                    Spacer()
                    CloseButton { dismiss() }
                }
                Text("key.help").foregroundStyle(Theme.quietText)
                fieldAndButton {
                    field
                    button
                }
                if hasFailed { Text("key.no_answer").foregroundStyle(Theme.warning) }
            }
            .padding(.horizontal, 24)
            .padding(.vertical, height == .compact ? 8 : 24)
        }
        .foregroundStyle(Theme.text)
        .background(Theme.panel.ignoresSafeArea())
        .presentationDetents([.medium, .large])
        .onAppear { isTyping = true }
        .onDisappear { asking?.cancel() }
    }

    private var field: some View {
        TextField("key.field", text: $typed)
            .font(.title2.monospaced())
            .textInputAutocapitalization(.never)
            .autocorrectionDisabled()
            .keyboardType(.asciiCapable)
            .submitLabel(.go)
            .focused($isTyping)
            .padding(14)
            .background(Theme.button, in: RoundedRectangle(cornerRadius: Theme.corner))
            .onChange(of: typed) { typed = ShareKey.cleaned($0) }
            .onSubmit(ask)
            .accessibilityIdentifier("key")
    }

    private var button: some View {
        Button(action: ask) {
            if asking != nil { ProgressView() } else { Text("key.open") }
        }
        .buttonStyle(WideButtonStyle(isMain: true))
        .disabled(ShareKey(typed) == nil || asking != nil)
        .accessibilityIdentifier("open")
    }

    private func ask() {
        guard let key = ShareKey(typed), asking == nil else { return }
        hasFailed = false
        asking = Task {
            let answer = await SourceResolver.address(of: found.endpoint)
            // The person may have closed this screen before the answer.
            guard !Task.isCancelled else { return }
            asking = nil
            guard let answer, let address = ShareAddress(host: answer.host, port: answer.port, key: key) else {
                hasFailed = true
                return
            }
            use(address)
            dismiss()
        }
    }
}
