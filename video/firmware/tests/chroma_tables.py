#!/usr/bin/env python3
"""Derives the tables of src/chroma.c from the color subcarriers and compares them.

A picture or burst window is a run of phase steps. The weights are the least-squares
projection of such a run on the sine and cosine of the subcarrier, so that a constant
level, and in the picture also a level that rises evenly, adds nothing. Without
arguments the script checks the source; with --print it prints the tables.
"""
from math import cos, pi, sin
from pathlib import Path
import re
import sys

SOURCE = Path(__file__).resolve().parents[1] / 'src' / 'chroma.c'
SAMPLE_RATE = 40.0                                  # samples a microsecond
SUBCARRIER = {'NTSC': 315 / 88, 'PAL': 4.43361875}  # MHz
ACTIVE = {'NTSC': 388, 'PAL': 420}                  # sync edge to the first sample of a row
BURST_ANGLE = {'NTSC': 0.0, 'PAL': pi / 4}          # of the PAL burst beside the U axis
BURST = 220                                         # sync edge to the first sample of the burst window
CELL = 52                                           # samples of a color cell
BURST_STEPS, BURST_SPAN = 26, 3                     # samples between two phases: 75 ns
PICTURE_STEPS, PICTURE_SPAN = 6, 4                  # 100 ns
GAIN = 112                                          # counts for one unit of phase step
WEIGHT_SUM = 254                                    # keeps a sum of steps within 16 bits
Q14 = 1 << 14


def solve(matrix, right):
    """Gauss-Jordan elimination for the few unknowns of a projection."""
    rows = [list(row) + [value] for row, value in zip(matrix, right)]
    for column in range(len(rows)):
        pivot = max(range(column, len(rows)), key=lambda k: abs(rows[k][column]))
        rows[column], rows[pivot] = rows[pivot], rows[column]
        rows[column] = [value / rows[column][column] for value in rows[column]]
        for k in range(len(rows)):
            if k != column:
                factor = rows[k][column]
                rows[k] = [a - factor * b for a, b in zip(rows[k], rows[column])]
    return [row[-1] for row in rows]


def basis(standard, steps, span, ramp):
    """Mean over every step of sine, cosine, constant and, in the picture, a ramp."""
    count = steps * span
    turn = SUBCARRIER[standard] * 2 * pi / SAMPLE_RATE
    waves = [lambda k: sin((k + .5) * turn), lambda k: cos((k + .5) * turn), lambda k: 1.0]
    if ramp:
        waves.append(lambda k: 2 * k / (count - 1) - 1)
    return [[sum(wave(k) for k in range(at, at + span)) / span for at in range(0, count, span)] for wave in waves]


def weights(standard, steps, span, ramp):
    """Whole numbers for sine and cosine that add up to zero."""
    waves = basis(standard, steps, span, ramp)
    products = [[sum(a * b for a, b in zip(one, other)) for other in waves] for one in waves]
    result = []
    for axis in range(2):
        share = solve(products, [float(k == axis) for k in range(len(waves))])
        exact = [GAIN * sum(s * wave[k] for s, wave in zip(share, waves)) for k in range(steps)]
        whole = [round(value) for value in exact]
        while sum(whole):
            sign = 1 if sum(whole) > 0 else -1
            whole[max(range(steps), key=lambda k: sign * (whole[k] - exact[k]))] -= sign
        assert sum(map(abs, whole)) <= WEIGHT_SUM
        result.append(whole)
    return result


def packed(pair):
    """Sine in the lower, cosine in the upper half of a word."""
    return [(low + (high << 16)) & 0xffffffff for low, high in zip(*pair)]


def turned(angle):
    return [round(cos(angle) * Q14), round(sin(angle) * Q14)]


def tables(standard):
    turn = SUBCARRIER[standard] * 2 * pi / SAMPLE_RATE
    first = ACTIVE[standard] + (CELL - PICTURE_STEPS * PICTURE_SPAN) // 2
    angle, beside = turn * (first - BURST), BURST_ANGLE[standard]
    return {
        'burst': packed(weights(standard, BURST_STEPS, BURST_SPAN, ramp=False)),
        'col': packed(weights(standard, PICTURE_STEPS, PICTURE_SPAN, ramp=True)),
        'rot': turned(angle + beside) + turned(angle - beside),
        'step': turned(CELL * turn),
    }


def in_source(name):
    """The numbers of a field, once for each standard."""
    lists = re.findall(r'\.' + name + r' = \{([^}]*)\}', SOURCE.read_text())
    return [[int(number.strip().rstrip('u'), 0) for number in one.split(',')] for one in lists]


def main():
    derived = [tables(standard) for standard in SUBCARRIER]
    if sys.argv[1:] == ['--print']:
        for standard, table in zip(SUBCARRIER, derived):
            for name, numbers in table.items():
                show = '0x{:08x}u'.format if name in ('burst', 'col') else str
                print(standard, name, ', '.join(map(show, numbers)))
        return
    for name in derived[0]:
        if in_source(name) != [table[name] for table in derived]:
            sys.exit('FAIL ' + name + ' in ' + SOURCE.name + ' does not follow from the subcarriers')
    print('ok   color tables follow from the subcarriers')


if __name__ == '__main__':
    main()
