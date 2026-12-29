import Foundation

enum LinkState: Equatable {
    case connecting, open, lost
    /// The source already has as many readers as it takes.
    case full
    /// The person at the source stopped sharing.
    case ended
    /// The source does not know the key: it was typed wrong, or it belongs to an earlier sharing.
    case refused

    /// Whether another attempt would be useless.
    var isFinal: Bool { self == .ended || self == .refused }
}

enum SourceEvent {
    case link(LinkState)
    case text(String)
    case rows(Data)
}

/// Something that sends rows and status: a source in the network, or the demo.
@MainActor
protocol PictureSource: AnyObject {
    var receive: ((SourceEvent) -> Void)? { get set }
    func start()
    func stop()
    /// Called after each drawing that showed new rows, and after each status.
    func reportSeen()
}

/// A source where the reader may choose between many pictures and many pixels.
/// Sources in the network do not offer it: version 1 of the contract has no commands.
@MainActor
protocol AdjustableSource: PictureSource {
    var showsDetail: Bool { get set }
}
