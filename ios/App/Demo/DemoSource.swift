import Foundation

/// Stands in for a source, so that the app can be tried without any hardware.
@MainActor
final class DemoSource: AdjustableSource {
    /// Sizes and speeds of the board: with color when it is fast, grey when it shows detail.
    private struct Size {
        let width: Int
        let height: Int
        let picturesPerSecond: Int
        let hasColor: Bool

        static let fast = Size(width: 160, height: 120, picturesPerSecond: 35, hasColor: true)
        static let detail = Size(width: 240, height: 180, picturesPerSecond: 28, hasColor: false)
    }

    private static let rowsInMessage = 60
    private static let rowsBetweenColors = 4
    private static let status = #"{"type": "status", "version": 1, "state": "picture", "channel": "R3", "mhz": 5732, "signal": 72}"#

    var receive: ((SourceEvent) -> Void)?
    var showsDetail = false

    private var running: Task<Void, Never>?
    private var number: UInt8 = 0

    func start() {
        guard running == nil else { return }
        receive?(.link(.open))
        receive?(.text(Self.status))
        running = Task { [weak self] in
            let clock = ContinuousClock()
            let begun = clock.now
            var next = begun
            while !Task.isCancelled, let self {
                let size = self.showsDetail ? Size.detail : .fast
                self.sendPicture(size, of: DemoScene(time: (next - begun).inSeconds))
                next = max(next + .seconds(1) / size.picturesPerSecond, clock.now)
                try? await clock.sleep(until: next)
            }
        }
    }

    func stop() {
        running?.cancel()
        running = nil
    }

    func reportSeen() {}

    private func sendPicture(_ size: Size, of scene: DemoScene) {
        number &+= 1
        for first in stride(from: 0, to: size.height, by: Self.rowsInMessage) {
            var message = Data()
            for row in first..<min(first + Self.rowsInMessage, size.height) {
                append(row: row, of: scene, size: size, to: &message)
            }
            receive?(.rows(message))
        }
    }

    private func append(row: Int, of scene: DemoScene, size: Size, to message: inout Data) {
        let header = PacketWriter.Header(number: number, row: row, width: size.width, height: size.height)
        let y = 1.5 * (Double(row) + 0.5) / Double(size.height) - 0.75
        let points = (0..<size.width).map { scene.point(x: 2 * (Double($0) + 0.5) / Double(size.width) - 1, y: y) }
        let grey = stride(from: 0, to: size.width, by: 2).map {
            Self.nibble(15 * points[$0].level) << 4 | Self.nibble(15 * points[$0 + 1].level)
        }
        PacketWriter.append(grey, flags: PacketWriter.Flags.fourBitGrey, header: header, to: &message)
        guard size.hasColor, row.isMultiple(of: Self.rowsBetweenColors) else { return }
        let pixelsInCell = size.width / Packet.colorCells
        let color = stride(from: 0, to: size.width, by: pixelsInCell).map { first in
            let cell = points[first..<first + pixelsInCell]
            func mean(_ part: KeyPath<DemoScene.Point, Double>) -> Double {
                cell.reduce(0) { $0 + $1[keyPath: part] } / Double(pixelsInCell)
            }
            return Self.nibble(16 * mean(\.blue) + 8) << 4 | Self.nibble(16 * mean(\.red) + 8)
        }
        PacketWriter.append(color, flags: PacketWriter.Flags.color, header: header, to: &message)
    }

    private static func nibble(_ value: Double) -> UInt8 {
        UInt8(min(max(value.rounded(), 0), 15))
    }
}

private extension Duration {
    var inSeconds: TimeInterval { self / .seconds(1) }
}
