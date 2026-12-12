#!/usr/bin/env python3
"""Génère le QR code SVG d'une URL, sans dépendance.

Usage : python3 tools/make_qr.py "https://exemple.fr/card.html?c=living" docs/qr/living.svg

QR standard (mode octet, correction d'erreur M, versions 1 à 10 : jusqu'à 213 caractères).
"""
import sys

# version -> (octets de correction par bloc, [(nombre de blocs, octets de données par bloc)])
BLOCKS = {
    1: (10, [(1, 16)]), 2: (16, [(1, 28)]), 3: (26, [(1, 44)]), 4: (18, [(2, 32)]),
    5: (24, [(2, 43)]), 6: (16, [(4, 27)]), 7: (18, [(4, 31)]), 8: (22, [(2, 38), (2, 39)]),
    9: (22, [(3, 36), (2, 37)]), 10: (26, [(4, 43), (1, 44)]),
}
ALIGN = {1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34],
         7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50]}

# Corps de Galois GF(256), polynôme 0x11D
EXP, LOG = [0] * 512, [0] * 256
_x = 1
for _i in range(255):
    EXP[_i], LOG[_x] = _x, _i
    _x <<= 1
    if _x & 0x100:
        _x ^= 0x11D
for _i in range(255, 512):
    EXP[_i] = EXP[_i - 255]


def gf_mul(a, b):
    return 0 if a == 0 or b == 0 else EXP[LOG[a] + LOG[b]]


def rs_remainder(data, degree):
    gen = [1]
    for i in range(degree):
        gen = _poly_mul(gen, [1, EXP[i]])
    rem = [0] * degree
    for byte in data:
        factor = byte ^ rem.pop(0)
        rem.append(0)
        for j in range(degree):
            rem[j] ^= gf_mul(gen[j + 1], factor)
    return rem


def _poly_mul(p, q):
    out = [0] * (len(p) + len(q) - 1)
    for i, a in enumerate(p):
        for j, b in enumerate(q):
            out[i + j] ^= gf_mul(a, b)
    return out


def encode(text):
    data = text.encode('utf-8')
    for version in range(1, 11):
        ec_len, groups = BLOCKS[version]
        capacity = sum(n * size for n, size in groups)
        count_bits = 8 if version < 10 else 16
        if 4 + count_bits + 8 * len(data) <= capacity * 8:
            break
    else:
        raise ValueError('URL trop longue pour ce générateur (213 caractères maximum)')

    bits = [0, 1, 0, 0] + [(len(data) >> i) & 1 for i in range(count_bits - 1, -1, -1)]
    for byte in data:
        bits += [(byte >> i) & 1 for i in range(7, -1, -1)]
    bits += [0] * min(4, capacity * 8 - len(bits))
    bits += [0] * (-len(bits) % 8)
    words = [int(''.join(map(str, bits[i:i + 8])), 2) for i in range(0, len(bits), 8)]
    pad = (0xEC, 0x11)
    words += [pad[i % 2] for i in range(capacity - len(words))]

    blocks, pos = [], 0
    for n, size in groups:
        for _ in range(n):
            blocks.append(words[pos:pos + size])
            pos += size
    ec_blocks = [rs_remainder(block, ec_len) for block in blocks]
    stream = []
    for i in range(max(len(b) for b in blocks)):
        stream += [b[i] for b in blocks if i < len(b)]
    for i in range(ec_len):
        stream += [b[i] for b in ec_blocks]
    return version, stream


def build_matrix(version, stream):
    size = version * 4 + 17
    mod = [[False] * size for _ in range(size)]
    func = [[False] * size for _ in range(size)]

    def put(x, y, dark):
        if 0 <= x < size and 0 <= y < size:
            mod[y][x], func[y][x] = dark, True

    for i in range(size):  # lignes de synchronisation
        put(6, i, i % 2 == 0)
        put(i, 6, i % 2 == 0)
    for cx, cy in ((3, 3), (size - 4, 3), (3, size - 4)):  # repères de position
        for dy in range(-4, 5):
            for dx in range(-4, 5):
                put(cx + dx, cy + dy, max(abs(dx), abs(dy)) not in (2, 4))
    centers = ALIGN[version]
    for i, cy in enumerate(centers):  # repères d'alignement
        for j, cx in enumerate(centers):
            last = len(centers) - 1
            if (i, j) in ((0, 0), (0, last), (last, 0)):
                continue
            for dy in range(-2, 3):
                for dx in range(-2, 3):
                    put(cx + dx, cy + dy, max(abs(dx), abs(dy)) != 1)

    def draw_format(mask):
        rem = mask  # niveau M = 0b00
        for _ in range(10):
            rem = (rem << 1) ^ ((rem >> 9) * 0x537)
        bits = ((mask << 10) | rem) ^ 0x5412
        bit = lambda i: (bits >> i) & 1 == 1
        for i in range(6):
            put(8, i, bit(i))
        put(8, 7, bit(6))
        put(8, 8, bit(7))
        put(7, 8, bit(8))
        for i in range(9, 15):
            put(14 - i, 8, bit(i))
        for i in range(8):
            put(size - 1 - i, 8, bit(i))
        for i in range(8, 15):
            put(8, size - 15 + i, bit(i))
        put(8, size - 8, True)

    draw_format(0)  # réserve les emplacements
    if version >= 7:
        rem = version
        for _ in range(12):
            rem = (rem << 1) ^ ((rem >> 11) * 0x1F25)
        bits = (version << 12) | rem
        for i in range(18):
            dark = (bits >> i) & 1 == 1
            a, b = size - 11 + i % 3, i // 3
            put(a, b, dark)
            put(b, a, dark)

    i, total = 0, len(stream) * 8  # données en zigzag depuis le coin bas droit
    right = size - 1
    while right >= 1:
        if right == 6:
            right = 5
        for vert in range(size):
            for j in range(2):
                x = right - j
                upward = ((right + 1) & 2) == 0
                y = size - 1 - vert if upward else vert
                if not func[y][x] and i < total:
                    mod[y][x] = (stream[i >> 3] >> (7 - (i & 7))) & 1 == 1
                    i += 1
        right -= 2

    masks = [
        lambda x, y: (x + y) % 2 == 0, lambda x, y: y % 2 == 0, lambda x, y: x % 3 == 0,
        lambda x, y: (x + y) % 3 == 0, lambda x, y: (x // 3 + y // 2) % 2 == 0,
        lambda x, y: x * y % 2 + x * y % 3 == 0, lambda x, y: (x * y % 2 + x * y % 3) % 2 == 0,
        lambda x, y: ((x + y) % 2 + x * y % 3) % 2 == 0,
    ]

    def apply(mask):
        for y in range(size):
            for x in range(size):
                if not func[y][x] and masks[mask](x, y):
                    mod[y][x] = not mod[y][x]

    def penalty():
        score = 0
        lines = [row[:] for row in mod] + [[mod[y][x] for y in range(size)] for x in range(size)]
        for line in lines:
            run, prev = 0, None
            for cell in line:
                run = run + 1 if cell == prev else 1
                prev = cell
                if run == 5:
                    score += 3
                elif run > 5:
                    score += 1
            text = ''.join('1' if c else '0' for c in line)
            for pattern in ('10111010000', '00001011101'):
                start = text.find(pattern)
                while start != -1:
                    score += 40
                    start = text.find(pattern, start + 1)
        for y in range(size - 1):
            for x in range(size - 1):
                if mod[y][x] == mod[y][x + 1] == mod[y + 1][x] == mod[y + 1][x + 1]:
                    score += 3
        dark = sum(map(sum, mod))
        score += int(abs(dark * 20 - size * size * 10) / (size * size)) * 10
        return score

    best = None
    for mask in range(8):
        apply(mask)
        draw_format(mask)
        score = penalty()
        if best is None or score < best[0]:
            best = (score, mask)
        apply(mask)  # annule (XOR)
    apply(best[1])
    draw_format(best[1])
    return mod


def to_svg(matrix, title, margin=4):
    size = len(matrix)
    path = ''.join(f'M{x + margin} {y + margin}h1v1h-1z'
                   for y, row in enumerate(matrix) for x, dark in enumerate(row) if dark)
    full = size + 2 * margin
    safe = title.replace('&', '&amp;').replace('<', '&lt;')
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {full} {full}" '
            f'shape-rendering="crispEdges"><title>{safe}</title>'
            f'<rect width="100%" height="100%" fill="#fff"/><path d="{path}" fill="#000"/></svg>\n')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    url, out = sys.argv[1], sys.argv[2]
    version, stream = encode(url)
    with open(out, 'w', encoding='utf-8') as f:
        f.write(to_svg(build_matrix(version, stream), url))
    print(f'{out} : QR version {version} ({version * 4 + 17} modules)')
