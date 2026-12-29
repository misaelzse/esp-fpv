import Combine
import Foundation

/// Connects a source with the screen: fills the picture, and says what can be told about it.
@MainActor
final class ViewerSession: ObservableObject {
    private static let checkEvery = Duration.milliseconds(100)

    let source: PictureSource
    let picture = Picture()
    /// Called when rows arrive, so that the drawing can sleep while there are none.
    var onNewRows: (() -> Void)?

    // The screen is built again after each change, so these change only when they differ.
    @Published private(set) var condition = PictureCondition.covered(.connecting)
    @Published private(set) var status: StreamStatus?
    @Published private(set) var picturesPerSecond = 0
    @Published private(set) var hasColor = false

    private var link = LinkState.connecting
    private var lastRows: TimeInterval?
    private var rate = PictureRate(now: 0)
    private var checking: Task<Void, Never>?

    init(source: PictureSource) {
        self.source = source
        source.receive = { [weak self] in self?.take($0) }
    }

    func start() {
        guard checking == nil, !link.isFinal else { return }
        rate = PictureRate(now: Self.now)
        source.start()
        checking = Task { [weak self] in
            while !Task.isCancelled {
                self?.check()
                try? await Task.sleep(for: Self.checkEvery)
            }
        }
    }

    /// Ends the connection and every repeated task, for when the app is hidden or the person leaves.
    func stop() {
        checking?.cancel()
        checking = nil
        source.stop()
        lastRows = nil
        status = nil
        rate = PictureRate(now: Self.now)
        if !link.isFinal { link = .connecting }
        check()
    }

    private func take(_ event: SourceEvent) {
        switch event {
        case .link(let state):
            follow(state)
        case .text(let message):
            guard let newest = StreamStatus(message: message) else { return }
            if newest != status { status = newest }
            source.reportSeen()
        case .rows(let message):
            let rows = PacketReader.read(message, into: picture)
            guard rows > 0 else { return }
            lastRows = Self.now
            rate.add(rows: rows, height: picture.height)
            if condition != .live { check() }
            onNewRows?()
        }
    }

    private func follow(_ state: LinkState) {
        link = state
        switch state {
        case .open:
            picture.clear()
            lastRows = nil
        case .ended, .refused:
            stop()
        case .lost, .full:
            // An old signal must not look like the present one either.
            status = nil
        case .connecting:
            break
        }
    }

    private func check() {
        let now = Self.now
        rate.update(now: now)
        set(\.condition, PictureCondition(link: link, status: status, silence: lastRows.map { now - $0 }))
        set(\.picturesPerSecond, Int(rate.picturesPerSecond.rounded()))
        set(\.hasColor, !picture.color.isEmpty)
    }

    private func set<Value: Equatable>(_ path: ReferenceWritableKeyPath<ViewerSession, Value>, _ value: Value) {
        if self[keyPath: path] != value { self[keyPath: path] = value }
    }

    /// Goes on while the phone sleeps, so that a picture from before cannot pass as new.
    private static var now: TimeInterval {
        TimeInterval(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1e9
    }
}
