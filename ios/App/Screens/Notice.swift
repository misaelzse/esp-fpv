import SwiftUI

/// A short text over the picture, in the color that only warnings have.
struct Notice: View {
    private let text: LocalizedStringKey
    private let icon: String
    private let isUrgent: Bool

    init(_ text: LocalizedStringKey, icon: String, isUrgent: Bool = false) {
        self.text = text
        self.icon = icon
        self.isUrgent = isUrgent
    }

    var body: some View {
        Label {
            Text(text)
        } icon: {
            Image(systemName: icon).foregroundStyle(isUrgent ? Theme.text : Theme.warning)
        }
        .font(isUrgent ? .headline : .footnote.weight(.semibold))
        .padding(.horizontal, 13)
        .padding(.vertical, 8)
        .background(isUrgent ? Theme.warningFace : Theme.overPicture, in: Capsule())
        .overlay(Capsule().strokeBorder(isUrgent ? Theme.warning : Theme.edge))
    }
}
