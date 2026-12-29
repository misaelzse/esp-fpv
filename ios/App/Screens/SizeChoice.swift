import SwiftUI

/// Many pictures or many pixels. The choice of the system is lower than a finger needs, so these are two buttons.
struct SizeChoice: View {
    @Binding var showsDetail: Bool

    var body: some View {
        HStack(spacing: 6) {
            button("more.fast", isDetail: false).accessibilityIdentifier("fast")
            button("more.detail", isDetail: true).accessibilityIdentifier("detail")
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("more.size")
    }

    private func button(_ text: LocalizedStringKey, isDetail: Bool) -> some View {
        let isChosen = showsDetail == isDetail
        return Button { showsDetail = isDetail } label: {
            Text(text)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(isChosen ? Theme.onAccent : Theme.text)
                .frame(maxWidth: .infinity, minHeight: Theme.smallestTouch)
                .background(isChosen ? Theme.accent : Theme.button, in: RoundedRectangle(cornerRadius: Theme.corner))
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isChosen ? .isSelected : [])
    }
}
