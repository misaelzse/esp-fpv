import Foundation

/// Whether the picture on the screen can be trusted. An old picture must never look like a live one.
enum PictureCondition: Equatable {
    enum Reason: String, CaseIterable {
        case connecting, waiting, noPicture, searching, noBoard, lost, full, ended, refused

        /// The name of its text in the language files.
        var textKey: String { "state.\(rawValue)" }
    }

    case live
    /// Nothing new for a moment. The picture stays, with a warning.
    case late
    case covered(Reason)

    static let lateAfter: TimeInterval = 0.3
    static let coveredAfter: TimeInterval = 1

    /// - Parameter silence: the time since the last row, or nil if none has come on this connection.
    init(link: LinkState, status: StreamStatus?, silence: TimeInterval?) {
        if link.isFinal {
            self = .covered(Self.reason(link: link, status: status))
        } else if let silence, silence < Self.coveredAfter {
            self = silence < Self.lateAfter ? .live : .late
        } else {
            self = .covered(Self.reason(link: link, status: status))
        }
    }

    private static func reason(link: LinkState, status: StreamStatus?) -> Reason {
        switch link {
        case .connecting: return .connecting
        case .lost: return .lost
        case .full: return .full
        case .ended: return .ended
        case .refused: return .refused
        case .open: break
        }
        switch status?.state {
        case .picture, nil: return .waiting
        case .noPicture: return .noPicture
        case .searching: return .searching
        case .noBoard: return .noBoard
        }
    }
}
