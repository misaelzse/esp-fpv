/// The six characters that a source makes each time a person starts to share.
struct ShareKey: Equatable {
    static let length = 6
    private static let characters = Set("abcdefghjkmnpqrstuvwxyz23456789")

    let text: String

    init?(_ text: String) {
        guard text.count == Self.length, text.allSatisfy(Self.characters.contains) else { return nil }
        self.text = text
    }

    /// What is left of typed text if everything that cannot be part of a key is taken out.
    static func cleaned(_ typed: String) -> String {
        String(typed.lowercased().filter(characters.contains).prefix(length))
    }
}
