import Foundation

/// Finds the packets of a message and puts their rows into the picture.
enum PacketReader {
    /// Returns how many rows of grey levels arrived.
    @discardableResult
    static func read(_ message: Data, into picture: Picture) -> Int {
        message.withUnsafeBytes { bytes in
            var rows = 0
            var at = 0
            var previous: Packet?
            while at < bytes.count {
                guard let packet = Packet(in: bytes, at: at) else {
                    // A damaged length must not hide a good packet behind it.
                    previous = nil
                    at += 1
                    continue
                }
                if packet.content != .color {
                    picture.put(packet)
                    rows += 1
                } else if let previous, packet.colors(previous) {
                    picture.putColor(packet)
                }
                previous = packet
                at += packet.size
            }
            return rows
        }
    }
}
