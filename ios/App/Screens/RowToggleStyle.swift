import SwiftUI

/// A switch that answers on its whole row, because the switch of the system is lower than a finger needs.
struct RowToggleStyle: ToggleStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        Button { configuration.isOn.toggle() } label: {
            HStack {
                configuration.label.foregroundStyle(isEnabled ? Theme.text : Theme.quietText)
                Spacer(minLength: 12)
                systemSwitch(configuration).labelsHidden().allowsHitTesting(false)
            }
            .frame(minHeight: Theme.smallestTouch)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityRepresentation { systemSwitch(configuration) }
    }

    private func systemSwitch(_ configuration: Configuration) -> some View {
        Toggle(isOn: configuration.$isOn) { configuration.label }.toggleStyle(.switch)
    }
}
