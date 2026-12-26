"""
Generates the app icons (www/icons/icon-192.png and icon-512.png) with no
third-party libraries: a white rook on the app's dark-blue background.

Run:  python tools/make_icons.py
The shapes sit inside the central ~60% so the icon also works as a
"maskable" icon (Android may crop the edges into a circle or squircle).
"""
import os
import struct
import zlib

BG     = (13, 27, 42)       # #0d1b2a
PIECE  = (232, 244, 253)    # #e8f4fd
ACCENT = (56, 182, 255)     # #38b6ff


def rect(x, y, x0, x1, y0, y1):
    return x0 <= x <= x1 and y0 <= y <= y1


def trapezoid(x, y, y0, y1, top_half, bottom_half, cx=0.5):
    if not (y0 <= y <= y1):
        return False
    t = (y - y0) / (y1 - y0)
    half = top_half + (bottom_half - top_half) * t
    return abs(x - cx) <= half


def color_at(x, y):
    """Colour of the icon at unit coordinates (x, y), or None for background."""
    if rect(x, y, 0.26, 0.74, 0.72, 0.78):                     # plinth
        return ACCENT
    if (trapezoid(x, y, 0.42, 0.72, 0.14, 0.19)                # tower body
            or rect(x, y, 0.29, 0.71, 0.34, 0.42)              # top plate
            or rect(x, y, 0.29, 0.38, 0.22, 0.34)              # merlons
            or rect(x, y, 0.455, 0.545, 0.22, 0.34)
            or rect(x, y, 0.62, 0.71, 0.22, 0.34)):
        return PIECE
    return None


def render(size, samples=3):
    rows = []
    step = 1.0 / (size * samples)
    for py in range(size):
        row = bytearray()
        for px in range(size):
            r = g = b = 0
            for sy in range(samples):
                for sx in range(samples):
                    x = (px * samples + sx + 0.5) * step
                    y = (py * samples + sy + 0.5) * step
                    c = color_at(x, y) or BG
                    r += c[0]; g += c[1]; b += c[2]
            n = samples * samples
            row += bytes((r // n, g // n, b // n))
        rows.append(bytes(row))
    return rows


def write_png(path, size):
    rows = render(size)
    raw = b"".join(b"\x00" + r for r in rows)      # filter type 0 per scanline

    def chunk(tag, data):
        body = tag + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body) & 0xFFFFFFFF)

    png = (b"\x89PNG\r\n\x1a\n"
           + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
           + chunk(b"IDAT", zlib.compress(raw, 9))
           + chunk(b"IEND", b""))
    with open(path, "wb") as f:
        f.write(png)


if __name__ == "__main__":
    out = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "www", "icons")
    os.makedirs(out, exist_ok=True)
    for s in (192, 512):
        p = os.path.join(out, f"icon-{s}.png")
        write_png(p, s)
        print("wrote", p)
