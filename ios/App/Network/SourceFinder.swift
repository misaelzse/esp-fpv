import Combine
import Network

/// Looks up the sources that announce themselves in the local network.
@MainActor
final class SourceFinder: ObservableObject {
    struct Found: Identifiable, Hashable {
        let name: String
        let endpoint: NWEndpoint

        var id: String { name }
    }

    private static let serviceType = "_esp-fpv._tcp"

    @Published private(set) var sources: [Found] = []
    @Published private(set) var isDenied = false

    private var browser: NWBrowser?

    func start() {
        guard browser == nil else { return }
        let browser = NWBrowser(for: .bonjour(type: Self.serviceType, domain: nil), using: .tcp)
        browser.browseResultsChangedHandler = { [weak self] results, _ in
            MainActor.assumeIsolated { self?.sources = Self.named(results) }
        }
        browser.stateUpdateHandler = { [weak self] state in
            MainActor.assumeIsolated { self?.follow(state) }
        }
        browser.start(queue: .main)
        self.browser = browser
    }

    func stop() {
        browser?.cancel()
        browser = nil
        sources = []
    }

    private func follow(_ state: NWBrowser.State) {
        switch state {
        case .waiting(.dns(let code)), .failed(.dns(let code)):
            isDenied = code == DNSServiceErrorType(kDNSServiceErr_PolicyDenied)
        default:
            isDenied = false
        }
    }

    private static func named(_ results: Set<NWBrowser.Result>) -> [Found] {
        results.compactMap { result in
            guard case .service(let name, _, _, _) = result.endpoint else { return nil }
            return Found(name: name, endpoint: result.endpoint)
        }
        .sorted { $0.name < $1.name }
    }
}
