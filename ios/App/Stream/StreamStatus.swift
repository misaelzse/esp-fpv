import Foundation

/// What a source tells about the board, once a second.
struct StreamStatus: Decodable, Equatable {
    enum State: String, Decodable {
        case picture
        case noPicture = "no_picture"
        case searching
        case noBoard = "no_board"
    }

    let state: State
    let channel: String?
    let mhz: Int?
    /// 0 to 100, or nil if the board has not told it for a while.
    let signal: Int?

    /// Nil for a message of another type, and for one that this version does not understand.
    init?(message: String) {
        struct Message: Decodable { let type: String }
        let data = Data(message.utf8), decoder = JSONDecoder()
        guard (try? decoder.decode(Message.self, from: data))?.type == "status",
              let status = try? decoder.decode(Self.self, from: data) else { return nil }
        self = status
    }

    init(state: State, channel: String?, mhz: Int?, signal: Int?) {
        self.state = state
        self.channel = channel
        self.mhz = mhz
        self.signal = signal
    }
}
