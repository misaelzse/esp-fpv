import Foundation

/// One WebSocket connection to a source, from its opening to its end.
@MainActor
final class StreamConnection {
    /// A source sends a status every second, so this silence means that the way to it is broken.
    private static let longestSilence = Duration.seconds(3)
    private static let mostBytesInMessage = 65_536

    private let task: URLSessionWebSocketTask
    private var receivedBytes = 0
    private var lastMessage = ContinuousClock.now

    init(url: URL, session: URLSession) {
        task = session.webSocketTask(with: url)
        task.maximumMessageSize = Self.mostBytesInMessage
    }

    /// Hands over every message, and returns how the connection ended: `lost`, `full`, `ended` or `refused`.
    func run(_ take: (URLSessionWebSocketTask.Message) -> Void) async -> LinkState {
        lastMessage = .now
        task.resume()
        let watch = Task { await watchSilence() }
        defer { watch.cancel() }
        do {
            while true {
                let message = try await task.receive()
                lastMessage = .now
                if case .data(let data) = message { receivedBytes += data.count }
                take(message)
            }
        } catch {
            return end
        }
    }

    /// Everything that has arrived is in the picture by now, because both happen on the main thread.
    func reportSeen() {
        task.send(.string("{\"type\":\"seen\",\"bytes\":\(receivedBytes)}")) { _ in }
    }

    func close() {
        task.cancel(with: .normalClosure, reason: nil)
    }

    private var end: LinkState {
        if task.closeCode == .goingAway { return .ended }
        return switch (task.response as? HTTPURLResponse)?.statusCode {
        case 404: .refused
        case 503: .full
        default: .lost
        }
    }

    private func watchSilence() async {
        while !Task.isCancelled {
            if ContinuousClock.now - lastMessage > Self.longestSilence { task.cancel() }
            try? await Task.sleep(for: .seconds(1))
        }
    }
}
