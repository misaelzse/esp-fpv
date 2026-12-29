import SwiftUI

/// The colors that every app of esp-fpv uses, and the few shapes that more than one screen needs.
enum Theme {
    static let accent = color(0xFFC45A)
    static let onAccent = color(0x1C1407)
    static let background = color(0x091018)
    static let behindPicture = color(0x030507)
    static let panel = color(0x101A25)
    static let button = color(0x202D39)
    static let text = color(0xF7FAFC)
    static let quietText = color(0xBDC8D3)
    /// Only for warnings and for what is not real video.
    static let warning = color(0xFF8A4C)
    static let warningFace = color(0x38231A)
    static let edge = color(0x778593).opacity(0.35)
    static let overPicture = color(0x08121C).opacity(0.86)

    static let corner: CGFloat = 14
    static let smallestTouch: CGFloat = 44

    private static func color(_ value: UInt32) -> Color {
        func part(_ shift: UInt32) -> Double { Double(value >> shift & 255) / 255 }
        return Color(red: part(16), green: part(8), blue: part(0))
    }
}

/// A wide button. The main action of a screen is filled with the accent color.
struct WideButtonStyle: ButtonStyle {
    var isMain = false
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .foregroundStyle(isMain ? Theme.onAccent : Theme.text)
            .frame(maxWidth: .infinity, minHeight: 54)
            .background(isMain ? Theme.accent : Theme.button, in: RoundedRectangle(cornerRadius: Theme.corner))
            .opacity(isEnabled ? (configuration.isPressed ? 0.75 : 1) : 0.45)
    }
}

/// A button on the picture, readable on any background.
struct PictureButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(Theme.text)
            .padding(.horizontal, 12)
            .frame(minWidth: Theme.smallestTouch, minHeight: Theme.smallestTouch)
            .background(Theme.overPicture, in: Capsule())
            .overlay(Capsule().strokeBorder(Theme.edge))
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}
