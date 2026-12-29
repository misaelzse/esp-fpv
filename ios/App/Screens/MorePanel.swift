import SwiftUI

/// The few things that can be chosen while the picture runs. It leaves most of the picture visible.
struct MorePanel: View {
    private static let roomForTopLine: CGFloat = 60
    private static let roomForWarnings: CGFloat = 84

    let hasColor: Bool
    @Binding var inColor: Bool
    @Binding var fillsScreen: Bool
    let close: () -> Void

    @Environment(\.verticalSizeClass) private var height
    private let adjustable: AdjustableSource?
    @State private var showsDetail: Bool

    init(source: PictureSource, hasColor: Bool, inColor: Binding<Bool>, fillsScreen: Binding<Bool>, close: @escaping () -> Void) {
        self.hasColor = hasColor
        _inColor = inColor
        _fillsScreen = fillsScreen
        self.close = close
        adjustable = source as? AdjustableSource
        _showsDetail = State(initialValue: adjustable?.showsDetail ?? false)
    }

    var body: some View {
        ZStack(alignment: .topTrailing) {
            Color.black.opacity(0.15)
                .ignoresSafeArea()
                .onTapGesture(perform: close)
                .accessibilityLabel("more.close")
                .accessibilityAddTraits(.isButton)
            ScrollsIfNeeded { choices }
                .frame(maxWidth: 330)
                .background(Theme.panel, in: RoundedRectangle(cornerRadius: 22))
                .overlay(RoundedRectangle(cornerRadius: 22).strokeBorder(Theme.edge))
                .padding(.horizontal, 14)
                .padding(.top, Self.roomForTopLine)
                .padding(.bottom, Self.roomForWarnings)
        }
    }

    private var choices: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let adjustable {
                SizeChoice(showsDetail: $showsDetail).onChange(of: showsDetail) { adjustable.showsDetail = $0 }
                if height != .compact { note(showsDetail ? "more.detail.help" : "more.fast.help") }
            }
            Toggle("more.color", isOn: $inColor)
                .disabled(!hasColor)
                .accessibilityIdentifier("color")
            if !hasColor { note("more.no_color") }
            Toggle("more.fill", isOn: $fillsScreen)
                .accessibilityIdentifier("fill")
        }
        .toggleStyle(RowToggleStyle())
        .tint(Theme.accent)
        .padding(.horizontal, 18)
        .padding(.vertical, 12)
    }

    private func note(_ text: LocalizedStringKey) -> some View {
        Text(text).font(.footnote).foregroundStyle(Theme.quietText).fixedSize(horizontal: false, vertical: true)
    }
}
