import Foundation

/// A source in the local network. Connects again by itself until that is useless.
@MainActor
final class NetworkSource: PictureSource {
    var receive: ((SourceEvent) -> Void)?

    private let url: URL
    private let session = URLSession(configuration: .ephemeral)
    private var connection: StreamConnection?
    private var running: Task<Void, Never>?

    init(address: ShareAddress) {
        url = address.stream
    }

    deinit {
        session.invalidateAndCancel()
    }

    func start() {
        guard running == nil else { return }
        running = Task { [weak self] in
            var delay = RetryDelay()
            while !Task.isCancelled, let outcome = await self?.connect() {
                if outcome.opened { delay.reset() }
                guard !Task.isCancelled else { return }
                self?.receive?(.link(outcome.end))
                if outcome.end.isFinal { return }
                try? await Task.sleep(for: delay.next())
            }
        }
    }

    func stop() {
        running?.cancel()
        running = nil
        connection?.close()
        connection = nil
    }

    func reportSeen() {
        connection?.reportSeen()
    }

    private func connect() async -> (end: LinkState, opened: Bool) {
        let connection = StreamConnection(url: url, session: session)
        self.connection = connection
        var opened = false
        let end = await connection.run { message in
            if !opened { receive?(.link(.open)) }
            opened = true
            switch message {
            case .string(let text): receive?(.text(text))
            case .data(let data): receive?(.rows(data))
            @unknown default: break
            }
        }
        return (end, opened)
    }
}
