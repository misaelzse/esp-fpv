"""A QR code for a short web address: version 3, level L, up to 53 characters. The standard is ISO/IEC 18004.

One fixed size is enough here and avoids the tables of the other 39. The Android app draws the same code.
"""
SIZE = 29
MARGIN = 4                  # light squares that the standard asks for around the code
MOST_CHARACTERS = 53
DATA, CORRECTION = 55, 15
ALIGNMENT = 22
BYTE_MODE = 4
LEVEL_L = 1
MASK = 0                    # (row + column) even. Any of the eight is valid


def matrix(text):
    """Rows of squares, True for a dark one, without the margin."""
    data = text.encode("latin-1")
    if len(data) > MOST_CHARACTERS:
        raise ValueError("the address is too long")
    squares = {}
    _draw_patterns(squares)
    _draw_format(squares)
    _draw_data(squares, _with_correction(_encode(data)))
    return [[squares[row, column] for column in range(SIZE)] for row in range(SIZE)]


def svg(text):
    """The code as a picture."""
    path = "".join(f"M{column + MARGIN} {row + MARGIN}h1v1h-1z"
                   for row, squares in enumerate(matrix(text)) for column, dark in enumerate(squares) if dark)
    whole = SIZE + 2 * MARGIN
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {whole} {whole}" shape-rendering="crispEdges">'
            f'<path fill="#fff" d="M0 0h{whole}v{whole}h-{whole}z"/><path d="{path}"/></svg>')


def _encode(text):
    bits = f"{BYTE_MODE:04b}{len(text):08b}" + "".join(f"{value:08b}" for value in text)
    bits += "0" * min(4, DATA * 8 - len(bits))
    bits += "0" * (-len(bits) % 8)
    data = [int(bits[at:at + 8], 2) for at in range(0, len(bits), 8)]
    filling = (0xEC, 0x11)
    return data + [filling[at % 2] for at in range(DATA - len(data))]


def _multiply(a, b):
    """In the field of 256 elements of the standard, with the polynomial 0x11D."""
    product = 0
    for bit in range(7, -1, -1):
        product = product << 1 ^ (product >> 7) * 0x11D ^ (b >> bit & 1) * a
    return product


def _with_correction(data):
    """Appends the Reed-Solomon remainder."""
    divisor, root = [0] * (CORRECTION - 1) + [1], 1      # without its first coefficient, which is 1
    for _ in range(CORRECTION):
        divisor = [_multiply(value, root) ^ after for value, after in zip(divisor, divisor[1:] + [0])]
        root = _multiply(root, 2)
    remainder = [0] * CORRECTION
    for value in data:
        factor = value ^ remainder[0]
        remainder = [old ^ _multiply(part, factor) for old, part in zip(remainder[1:] + [0], divisor)]
    return data + remainder


def _draw_patterns(squares):
    for at in range(SIZE):
        squares[6, at] = squares[at, 6] = at % 2 == 0
    for center_row, center_column in ((3, 3), (3, SIZE - 4), (SIZE - 4, 3)):
        for row in range(max(0, center_row - 4), min(SIZE, center_row + 5)):
            for column in range(max(0, center_column - 4), min(SIZE, center_column + 5)):
                squares[row, column] = max(abs(row - center_row), abs(column - center_column)) not in (2, 4)
    for row in range(-2, 3):
        for column in range(-2, 3):
            squares[ALIGNMENT + row, ALIGNMENT + column] = max(abs(row), abs(column)) != 1


def _draw_format(squares):
    """Two copies of the level and the mask, with their own error correction."""
    data = remainder = LEVEL_L << 3 | MASK
    for _ in range(10):
        remainder = remainder << 1 ^ (remainder >> 9) * 0x537
    bits = (data << 10 | remainder) ^ 0x5412
    first = [(at, 8) for at in range(6)] + [(7, 8), (8, 8), (8, 7)] + [(8, 14 - at) for at in range(9, 15)]
    second = [(8, SIZE - 1 - at) for at in range(8)] + [(SIZE - 15 + at, 8) for at in range(8, 15)]
    for places in (first, second):
        for at, place in enumerate(places):
            squares[place] = bool(bits >> at & 1)
    squares[SIZE - 8, 8] = True


def _draw_data(squares, data):
    """In columns two squares wide, from the right, going up and down in turns."""
    bits = (value >> bit & 1 for value in data for bit in range(7, -1, -1))
    up = True
    for right in [*range(SIZE - 1, 6, -2), 5, 3, 1]:
        for row in range(SIZE - 1, -1, -1) if up else range(SIZE):
            for column in (right, right - 1):
                if (row, column) not in squares:
                    squares[row, column] = bool(next(bits, 0)) != ((row + column) % 2 == 0)
        up = not up
