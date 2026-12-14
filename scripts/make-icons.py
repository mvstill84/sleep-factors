"""Draws the app icons (crescent moon + stars) as PNGs with no dependencies.

Run: python scripts/make-icons.py   → writes public/icons/*.png
"""
import math
import os
import struct
import zlib

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'icons')
TOP, BOTTOM = (0x24, 0x31, 0x6b), (0x0b, 0x10, 0x20)
MOON = (0xf6, 0xd6, 0x8e)
STAR = (0xe8, 0xec, 0xf8)


def in_circle(x, y, cx, cy, r):
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def in_sparkle(x, y, cx, cy, r):
    # 4-point star: |dx|^0.5 + |dy|^0.5 <= r^0.5
    dx, dy = abs(x - cx), abs(y - cy)
    return math.sqrt(dx) + math.sqrt(dy) <= math.sqrt(r)


def in_rounded(x, y, radius):
    cx = min(max(x, radius), 1 - radius)
    cy = min(max(y, radius), 1 - radius)
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius


def shade(x, y, scale):
    """Colour at unit coords; content is scaled around the centre by `scale`."""
    u = (x - 0.5) / scale + 0.5
    v = (y - 0.5) / scale + 0.5
    if in_circle(u, v, 0.46, 0.52, 0.27) and not in_circle(u, v, 0.585, 0.43, 0.235):
        return MOON
    if in_sparkle(u, v, 0.71, 0.68, 0.075) or in_sparkle(u, v, 0.78, 0.30, 0.05) or in_sparkle(u, v, 0.27, 0.24, 0.035):
        return STAR
    t = y
    return tuple(round(TOP[i] * (1 - t) + BOTTOM[i] * t) for i in range(3))


def render(size, scale=1.0, corner=None, ss=4):
    rows = []
    for py in range(size):
        row = bytearray([0])
        for px in range(size):
            r = g = b = a = 0
            for sy in range(ss):
                for sx in range(ss):
                    x = (px + (sx + 0.5) / ss) / size
                    y = (py + (sy + 0.5) / ss) / size
                    if corner is not None and not in_rounded(x, y, corner):
                        continue
                    c = shade(x, y, scale)
                    r += c[0]; g += c[1]; b += c[2]; a += 1
            n = ss * ss
            if a:
                row += bytes((r // a, g // a, b // a, round(255 * a / n)))
            else:
                row += b'\0\0\0\0'
        rows.append(bytes(row))
    return png(size, b''.join(rows))


def png(size, raw):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    jobs = {
        'icon-192.png': dict(size=192, corner=0.22),
        'icon-512.png': dict(size=512, corner=0.22, ss=3),
        'maskable-512.png': dict(size=512, scale=0.78, ss=3),   # full bleed; content inside the safe zone
        'apple-touch-icon.png': dict(size=180),                 # iOS adds its own rounded corners
        'favicon-32.png': dict(size=32, corner=0.22),
    }
    for name, kw in jobs.items():
        with open(os.path.join(OUT, name), 'wb') as f:
            f.write(render(**kw))
        print('wrote', name)
