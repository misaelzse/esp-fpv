import SwiftUI

/// Either the choice of a source, or its picture.
struct RootScreen: View {
    @State private var session = LaunchAddress.address.map { ViewerSession(source: NetworkSource(address: $0)) }

    var body: some View {
        if let session {
            ViewerScreen(session: session) { self.session = nil }
        } else {
            ConnectScreen { session = ViewerSession(source: $0) }
        }
    }
}
