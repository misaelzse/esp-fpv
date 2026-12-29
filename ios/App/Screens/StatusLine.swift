import SwiftUI

/// Channel, signal and pictures a second in one line. On a narrow phone the frequency gives way to the signal.
struct StatusLine: View {
    let status: StreamStatus?
    let picturesPerSecond: Int

    var body: some View {
        ViewThatFits(in: .horizontal) {
            line(hasFrequency: true)
            line(hasFrequency: false)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("status")
    }

    private func line(hasFrequency: Bool) -> some View {
        HStack(spacing: 10) {
            if let channel = status?.channel {
                HStack(spacing: 5) {
                    Text(channel).bold()
                    // As text, because a number would get a mark for the thousands.
                    if hasFrequency, let mhz = status?.mhz { Text("status.mhz \(String(mhz))").foregroundStyle(Theme.quietText) }
                }
            }
            HStack(spacing: 5) {
                Image(systemName: "cellularbars", variableValue: Double(status?.signal ?? 0) / 100)
                    .foregroundStyle(Theme.accent)
                if let signal = status?.signal { Text(verbatim: "\(signal)") } else { Text("status.unknown") }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("status.signal")
            .accessibilityValue(status?.signal.map { Text(verbatim: "\($0)") } ?? Text("status.unknown"))
            Text("status.rate \(String(picturesPerSecond))")
        }
        .font(.subheadline.monospacedDigit())
        .fixedSize()
        .padding(.horizontal, 10)
        .frame(minHeight: 34)
        .background(Theme.overPicture, in: Capsule())
    }
}
