import Foundation

/// A made-up flight through square gates. It imitates no real place and no recording.
struct DemoScene {
    struct Point {
        /// 0 to 1.
        var level: Double
        /// Differences of blue and red, -0.5 to 0.5.
        var blue: Double
        var red: Double
    }

    private static let sky = Point(level: 0.62, blue: 0.16, red: -0.08)
    private static let lightGround = Point(level: 0.38, blue: -0.12, red: -0.08)
    private static let darkGround = Point(level: 0.30, blue: -0.10, red: -0.06)
    private static let gate = Point(level: 0.70, blue: -0.34, red: 0.20)
    private static let secondsBetweenGates = 2.5

    private let time: TimeInterval
    private let tilt: Double
    private let gateSize: Double
    private let gateCenter: (x: Double, y: Double)

    init(time: TimeInterval) {
        self.time = time
        tilt = 0.12 * sin(time * 0.7)
        let progress = (time / Self.secondsBetweenGates).truncatingRemainder(dividingBy: 1)
        gateSize = 0.09 / (1.06 - progress)
        gateCenter = (0.25 * sin(time * 0.5) * (1 - progress), 0.05 - 0.05 * progress)
    }

    /// - Parameters:
    ///   - x: -1 at the left edge to 1 at the right one.
    ///   - y: -0.75 at the top to 0.75 at the bottom.
    func point(x: Double, y: Double) -> Point {
        let across = x + tilt * y, down = y - tilt * x
        let fromGate = max(abs(across - gateCenter.x), abs(down - gateCenter.y))
        if fromGate < gateSize, fromGate > 0.8 * gateSize { return Self.gate }
        guard down > 0 else {
            var sky = Self.sky
            sky.level += 0.3 * down
            return sky
        }
        let distance = 0.35 / (down + 0.02)
        let stripes = (distance + time * 3).rounded(.down) + (across * distance * 2).rounded(.down)
        return stripes.truncatingRemainder(dividingBy: 2) == 0 ? Self.lightGround : Self.darkGround
    }
}
