/// How long to wait before the next attempt: soon at first, then every two seconds.
struct RetryDelay {
    private static let steps: [Duration] = [.milliseconds(500), .seconds(1), .seconds(2)]

    private var attempts = 0

    mutating func next() -> Duration {
        defer { attempts += 1 }
        return Self.steps[min(attempts, Self.steps.count - 1)]
    }

    mutating func reset() {
        attempts = 0
    }
}
