import unittest

import context  # noqa: F401
from source.qr_code import CORRECTION, DATA, SIZE, matrix, svg

ADDRESS = "http://192.168.200.123:8080/k7m3xq/"


def field_tables():
    powers = [1]
    while len(powers) < 255:
        value = powers[-1] << 1
        powers.append(value ^ 0x11D if value > 255 else value)
    return powers, {value: exponent for exponent, value in enumerate(powers)}


def is_data(row, column):
    corner = (row < 9 and column < 9) or (row < 9 and column > SIZE - 9) or (row > SIZE - 9 and column < 9)
    return not corner and row != 6 and column != 6 and not (20 <= row <= 24 and 20 <= column <= 24)


def code_words(code):
    """Reads the squares as a camera would after it knows the mask."""
    bits, upwards = [], True
    for right in (28, 26, 24, 22, 20, 18, 16, 14, 12, 10, 8, 5, 3, 1):
        for step in range(SIZE):
            row = SIZE - 1 - step if upwards else step
            bits += [code[row][column] ^ ((row + column) % 2 == 0) for column in (right, right - 1) if is_data(row, column)]
        upwards = not upwards
    return [int("".join(str(int(bit)) for bit in bits[at:at + 8]), 2) for at in range(0, (DATA + CORRECTION) * 8, 8)]


class QrCodeTest(unittest.TestCase):
    def test_the_address_can_be_read_back(self):
        for text in ("a", ADDRESS, "x" * 53):
            words = code_words(matrix(text))
            bits = "".join(f"{word:08b}" for word in words[:DATA])
            self.assertEqual([int(bits[:4], 2), int(bits[4:12], 2)], [4, len(text)])
            self.assertEqual(bytes(int(bits[12 + 8 * at:20 + 8 * at], 2) for at in range(len(text))).decode(), text)

    def test_the_correction_agrees_with_the_data(self):
        powers, exponents = field_tables()
        words = code_words(matrix(ADDRESS))
        for root in range(CORRECTION):
            rest = 0
            for word in words:
                rest = (powers[(exponents[rest] + root) % 255] if rest else 0) ^ word
            self.assertEqual(rest, 0)

    def test_the_format_says_level_l_and_mask_0(self):
        code = matrix(ADDRESS)
        upper = [code[8][column] for column in (0, 1, 2, 3, 4, 5, 7, 8)] + [code[row][8] for row in (7, 5, 4, 3, 2, 1, 0)]
        self.assertEqual("".join(str(int(square)) for square in upper), "111011111000100", "as the table of the standard has it")

    def test_a_longer_text_is_refused(self):
        with self.assertRaises(ValueError):
            matrix("x" * 54)

    def test_the_picture_has_a_light_margin(self):
        self.assertIn('viewBox="0 0 37 37"', svg(ADDRESS))
        self.assertIn("M4 4h1v1h-1z", svg(ADDRESS))


if __name__ == "__main__":
    unittest.main()
