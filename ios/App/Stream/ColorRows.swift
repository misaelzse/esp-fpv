/// The color that the board sent for some rows, and from it the color of the rows between them.
struct ColorRows {
    static let cells = Packet.colorCells
    /// How many rows away a color still counts.
    private static let reach = 4
    /// How many pictures a color stays valid.
    private static let lifetime = 12
    /// Cb and Cr of a cell without color, in the scale of `takePlane`.
    private static let none: UInt8 = 128

    /// Whether `takePlane` would give something else than the last time.
    private(set) var hasChanged = true
    private var pairs: [UInt8]
    private var ages: [Int?]

    init(height: Int) {
        pairs = [UInt8](repeating: 0x88, count: height * Self.cells)
        ages = [Int?](repeating: nil, count: height)
    }

    var isEmpty: Bool { ages.allSatisfy { $0 == nil } }

    mutating func put(_ payload: UnsafeRawBufferPointer, row: Int) {
        pairs.replaceSubrange(row * Self.cells..<(row + 1) * Self.cells, with: payload)
        ages[row] = 0
        hasChanged = true
    }

    mutating func age(by pictures: Int) {
        for row in ages.indices {
            guard let age = ages[row] else { continue }
            let isTooOld = age + pictures > Self.lifetime
            ages[row] = isTooOld ? nil : age + pictures
            if isTooOld { hasChanged = true }
        }
    }

    /// Cb and Cr of every cell of every row, as value x 16, so that 128 is no color.
    mutating func takePlane() -> [UInt8] {
        hasChanged = false
        var plane = [UInt8](repeating: Self.none, count: ages.count * Self.cells * 2)
        for row in ages.indices {
            let above = (0...Self.reach).first { row - $0 >= 0 && ages[row - $0] != nil }
            let below = (0...Self.reach).first { row + $0 < ages.count && ages[row + $0] != nil }
            guard let nearest = above ?? below else { continue }
            let up = above.map { row - $0 } ?? row + nearest
            let down = below.map { row + $0 } ?? row - nearest
            fill(&plane, row: row, from: up, to: down)
        }
        return plane
    }

    private func fill(_ plane: inout [UInt8], row: Int, from up: Int, to down: Int) {
        let distance = max(down - up, 1)
        let share = down == up ? 0 : row - up
        for cell in 0..<Self.cells {
            let first = Int(pairs[up * Self.cells + cell]), second = Int(pairs[down * Self.cells + cell])
            func mix(_ first: Int, _ second: Int) -> UInt8 {
                UInt8((16 * (first * (distance - share) + second * share) + distance / 2) / distance)
            }
            let at = 2 * (row * Self.cells + cell)
            plane[at] = mix(first >> 4, second >> 4)
            plane[at + 1] = mix(first & 15, second & 15)
        }
    }
}
