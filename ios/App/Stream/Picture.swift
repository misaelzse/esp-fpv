/// The newest grey levels and colors of every row, and which rows have not been drawn yet.
final class Picture {
    private(set) var width = 0
    private(set) var height = 0
    /// One byte for each pixel, row by row. 0 where no row has come.
    private(set) var grey: [UInt8] = []
    /// The smallest range that holds every row that is new since `markDrawn`.
    private(set) var changedRows: Range<Int>?
    private(set) var color = ColorRows(height: 0)
    private var newestNumber: UInt8 = 0
    /// A number that is at most this far behind the newest one belongs to an older picture.
    private static let mostNumbersLate: UInt8 = 12

    var isEmpty: Bool { grey.isEmpty }

    func put(_ packet: Packet) {
        if (packet.width, packet.height) != (width, height) { begin(with: packet) }
        countPictures(to: packet.number)
        let start = packet.row * width
        switch packet.content {
        case .fourBitGrey:
            grey.withUnsafeMutableBufferPointer { grey in
                for (at, pair) in packet.payload.enumerated() {
                    grey[start + 2 * at] = (pair >> 4) * 17
                    grey[start + 2 * at + 1] = (pair & 15) * 17
                }
            }
        case .eightBitGrey:
            grey.replaceSubrange(start..<start + width, with: packet.payload)
        case .color:
            return
        }
        let first = min(changedRows?.lowerBound ?? packet.row, packet.row)
        let end = max(changedRows?.upperBound ?? 0, packet.row + 1)
        changedRows = first..<end
    }

    func putColor(_ packet: Packet) {
        color.put(packet.payload, row: packet.row)
    }

    /// The color of every row, for the drawing. Asking for it means that it is drawn next.
    func takeColorPlane() -> [UInt8] {
        color.takePlane()
    }

    func markDrawn() {
        changedRows = nil
    }

    /// Forgets everything, so that a new connection cannot show rows of the last one.
    func clear() {
        width = 0
        height = 0
        grey = []
        changedRows = nil
        color = ColorRows(height: 0)
    }

    private func begin(with packet: Packet) {
        width = packet.width
        height = packet.height
        grey = [UInt8](repeating: 0, count: width * height)
        color = ColorRows(height: height)
        changedRows = 0..<height
        newestNumber = packet.number
    }

    /// Numbers go from 255 to 0. Rows of slightly older pictures come between newer ones and do not count.
    private func countPictures(to number: UInt8) {
        let step = number &- newestNumber
        guard step != 0, step < 0 &- Self.mostNumbersLate else { return }
        newestNumber = number
        color.age(by: Int(step))
    }
}
