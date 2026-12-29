import Foundation
import Network

/// A source for tests, as docs/shared-pictures.md describes it. It is only reachable from this computer.
/// Everything happens on its own queue, because a test may block the main one.
final class TestSource: @unchecked Sendable {
    static let key = "k7m3xq"

    private let queue = DispatchQueue(label: "test source")
    private let listener: NWListener
    private let refusal: Int?
    private var readers: [Reader] = []
    private var asked = 0
    private var opened = 0
    private var reported: [Int] = []
    private var player: DispatchSourceTimer?

    /// - Parameter refusal: the HTTP status for every reader, instead of a stream.
    init(refusal: Int? = nil) throws {
        self.refusal = refusal
        let parameters = NWParameters.tcp
        parameters.requiredLocalEndpoint = .hostPort(host: .ipv4(.loopback), port: .any)
        listener = try NWListener(using: parameters)
        let isReady = DispatchSemaphore(value: 0)
        listener.stateUpdateHandler = { if case .ready = $0 { isReady.signal() } }
        listener.newConnectionHandler = { [weak self] in self?.accept($0) }
        listener.start(queue: queue)
        _ = isReady.wait(timeout: .now() + 5)
    }

    var port: Int { Int(listener.port?.rawValue ?? 0) }

    /// What the QR code of a source contains.
    var address: String { "http://127.0.0.1:\(port)/\(Self.key)/" }

    /// How many times a reader has asked for the stream, also without success.
    var requests: Int { queue.sync { asked } }

    /// How many times a reader has opened the stream.
    var connections: Int { queue.sync { opened } }

    /// The numbers of bytes that readers have reported.
    var reports: [Int] { queue.sync { reported } }

    func send(text: String) { send(.text, Data(text.utf8)) }

    func send(rows: Data) { send(.binary, rows) }

    /// From now on every reader gets this status and one of the messages, again and again.
    func show(status: String, rows messages: [Data] = [], every interval: DispatchTimeInterval = .milliseconds(10)) {
        queue.sync {
            player?.cancel()
            var tick = 0
            let timer = DispatchSource.makeTimerSource(queue: queue)
            timer.schedule(deadline: .now(), repeating: interval)
            timer.setEventHandler { [weak self] in
                self?.readers.forEach { $0.send(.text, Data(status.utf8)) }
                if !messages.isEmpty { self?.readers.forEach { $0.send(.binary, messages[tick % messages.count]) } }
                tick += 1
            }
            timer.resume()
            player = timer
        }
    }

    /// The person stops sharing.
    func end() {
        queue.sync { player?.cancel() }
        send(.close, withUnsafeBytes(of: UInt16(1001).bigEndian) { Data($0) })
    }

    /// The connection breaks without a word.
    func cut() {
        queue.sync {
            readers.forEach { $0.connection.forceCancel() }
            readers = []
        }
    }

    func stop() {
        queue.sync { player?.cancel() }
        cut()
        listener.cancel()
    }

    private func send(_ kind: WebSocketFrames.Kind, _ content: Data) {
        queue.sync { readers.forEach { $0.send(kind, content) } }
    }

    private func accept(_ connection: NWConnection) {
        let reader = Reader(connection: connection)
        asked += 1
        reader.onReport = { [weak self] in self?.reported.append($0) }
        connection.start(queue: queue)
        reader.answer(path: "/\(Self.key)/stream", refusal: refusal) { [weak self] in
            self?.opened += 1
            self?.readers.append(reader)
        }
    }
}

/// One reader that is connected to the test source. Only used on the queue of the source.
private final class Reader: @unchecked Sendable {
    let connection: NWConnection
    var onReport: ((Int) -> Void)?
    private var waiting = Data()

    init(connection: NWConnection) {
        self.connection = connection
    }

    func send(_ kind: WebSocketFrames.Kind, _ content: Data) {
        connection.send(content: WebSocketFrames.frame(kind, content), completion: .idempotent)
    }

    func answer(path: String, refusal: Int?, whenOpen: @escaping @Sendable () -> Void) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65_536) { [self] data, _, _, _ in
            guard let data else { return }
            let lines = String(decoding: data, as: UTF8.self).components(separatedBy: "\r\n")
            let status = refusal ?? (lines[0] == "GET \(path) HTTP/1.1" ? nil : 404)
            if let status {
                reply("HTTP/1.1 \(status) Refused\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                return
            }
            let name = "sec-websocket-key: "
            let key = lines.first { $0.lowercased().hasPrefix(name) }?.dropFirst(name.count) ?? ""
            reply("""
            HTTP/1.1 101 Switching Protocols\r
            Upgrade: websocket\r
            Connection: Upgrade\r
            Sec-WebSocket-Accept: \(WebSocketFrames.acceptance(of: String(key)))\r
            \r\n
            """)
            whenOpen()
            listen()
        }
    }

    private func reply(_ text: String) {
        connection.send(content: Data(text.utf8), completion: .idempotent)
    }

    private func listen() {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65_536) { [self] data, _, isOver, error in
            waiting += data ?? Data()
            while let frame = WebSocketFrames.take(from: &waiting) { take(frame.kind, frame.content) }
            if !isOver, error == nil { listen() }
        }
    }

    private func take(_ kind: WebSocketFrames.Kind, _ content: Data) {
        struct Report: Decodable {
            let type: String
            let bytes: Int
        }
        switch kind {
        case .text:
            guard let report = try? JSONDecoder().decode(Report.self, from: content), report.type == "seen" else { return }
            onReport?(report.bytes)
        case .ping:
            send(.pong, content)
        case .close:
            connection.cancel()
        case .binary, .pong:
            break
        }
    }
}
