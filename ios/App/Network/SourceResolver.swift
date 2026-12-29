import Network

/// Finds out the numeric address behind a name of the local network.
@MainActor
enum SourceResolver {
    private static let longestWait = DispatchTimeInterval.seconds(5)

    /// Nil if the source does not answer. Opens one connection, because the system tells the address only of those.
    static func address(of endpoint: NWEndpoint) async -> (host: String, port: Int)? {
        let parameters = NWParameters.tcp
        (parameters.defaultProtocolStack.internetProtocol as? NWProtocolIP.Options)?.version = .v4
        let connection = NWConnection(to: endpoint, using: parameters)
        let answers = AsyncStream<NWEndpoint?> { answers in
            connection.stateUpdateHandler = { [weak connection] state in
                switch state {
                case .ready: answers.yield(connection?.currentPath?.remoteEndpoint)
                case .failed, .cancelled: answers.yield(nil)
                default: break
                }
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + longestWait) { answers.yield(nil) }
        }
        connection.start(queue: .main)
        defer { connection.cancel() }
        for await answer in answers {
            guard case .hostPort(.ipv4(let address), let port)? = answer else { return nil }
            // The name of the interface can follow the numbers, as in 192.168.1.23%en0.
            let host = "\(address)".prefix { $0 != "%" }
            return (String(host), Int(port.rawValue))
        }
        return nil
    }
}
