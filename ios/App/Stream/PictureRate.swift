import Foundation

/// Rows a second that arrived here, divided by the rows of a picture, as the mean of the last two measuring times.
struct PictureRate {
    private static let measuringTime: TimeInterval = 1

    private(set) var picturesPerSecond = 0.0
    private var begun: TimeInterval
    private var arrived = 0.0
    private var previous: Double?

    init(now: TimeInterval) {
        begun = now
    }

    mutating func add(rows: Int, height: Int) {
        guard height > 0 else { return }
        arrived += Double(rows) / Double(height)
    }

    mutating func update(now: TimeInterval) {
        let elapsed = now - begun
        guard elapsed >= Self.measuringTime else { return }
        let newest = arrived / elapsed
        picturesPerSecond = (newest + (previous ?? newest)) / 2
        previous = newest
        arrived = 0
        begun = now
    }
}
