#!/usr/bin/env python3
"""
Generates the Homey widget preview images (preview-light.png / preview-dark.png)
for the "Sonnen Energiefluss" widget per the App Store guidelines (§1.10):

- 1024x1024, transparent background
- simplified representation: no text (grey placeholder pills instead),
  simple shapes only, few colors
- light card / dark card variants with soft shadow, icons stay black in
  both modes (same convention as the existing "Sonnen Batterie" widget)

Run from the repository root:
    python3 docs/feature-plans/energy-flow-widget-mockups/generate-widget-previews.py
"""

import math
import os
import cairosvg
from PIL import Image, ImageDraw, ImageFilter

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
APP = os.path.join(REPO, "Source", "com.sonnen.battery")
ICONS = os.path.join(APP, "widgets", "sonnen-energiefluss", "public")
OUT = os.path.join(APP, "widgets", "sonnen-energiefluss")

SIZE = 1024
CARD = (82, 132, 942, 908)          # widget-shaped card (aspect ~86%)
RADIUS = 56
RING_R = 96                          # node circle radius
RING_W = 10                          # node circle stroke
LANE_W = 7                           # lane stroke
DOT_R = 9                            # flow dot radius

# node geometry, scaled from the widget's 420x360 viewBox to the card
SX = (CARD[2] - CARD[0]) / 420.0
SY = (CARD[3] - CARD[1]) / 360.0
def px(x): return CARD[0] + x * SX
def py(y): return CARD[1] + y * SY

NODES = {
    "solar": (px(210), py(52)),
    "house": (px(52), py(170)),
    "battery": (px(368), py(170)),
    "grid": (px(210), py(288)),
}
R_IN = RING_R  # in the preview the rings are not opaque, so lanes clip at the ring

COLORS = {
    "light": {
        "card": (255, 255, 255, 255),
        "lane": (228, 230, 236, 255),
        "pill": (244, 244, 250, 255),
        "solar": (229, 193, 0, 255),
        "house": (43, 125, 233, 255),
        "battery": (87, 166, 57, 255),
        "grid": (125, 138, 160, 255),
    },
    "dark": {
        "card": (35, 36, 44, 255),
        "lane": (47, 48, 57, 255),
        "pill": (58, 59, 70, 255),
        "solar": (246, 211, 74, 255),
        "house": (43, 125, 233, 255),
        "battery": (87, 166, 57, 255),
        "grid": (125, 138, 160, 255),
    },
}
ICON_SCALE = {"light": (2, 2, 2, 255), "dark": (2, 2, 2, 255)}

# 6 lanes, center-to-center polylines through the lane system (widget geometry)
EDGES = {
    "solar-house": ([[210, 52], [198, 60], [198, 158], [52, 158], [52, 170]], "solar"),
    "solar-battery": ([[210, 52], [222, 60], [222, 158], [368, 158], [368, 170]], "solar"),
    "solar-grid": ([[210, 52], [210, 288]], "solar"),
    "battery-house": ([[368, 170], [52, 170]], "battery"),
    "battery-grid": ([[368, 170], [330, 182], [222, 182], [222, 288]], "battery"),
    "grid-house": ([[210, 288], [198, 280], [198, 182], [90, 182]], "grid"),
}
ACTIVE = {"solar-house", "solar-battery", "solar-grid"}  # midday surplus story

ICON_FILES = {
    "solar": "solar-battery-4-svgrepo-com.svg",
    "house": "electricity-home-svgrepo-com.svg",
    "battery": "battery.svg",
    "grid": "electric-tower-power-line-svgrepo-com.svg",
}


def clipped(pts, src, snk):
    """Clip a center-to-center polyline to the inner circle radius at both ends."""
    r = R_IN
    def cross(a, b, c, rad):
        dx, dy = b[0] - a[0], b[1] - a[1]
        fx, fy = a[0] - c[0], a[1] - c[1]
        A = dx * dx + dy * dy
        B = 2 * (fx * dx + fy * dy)
        C = fx * fx + fy * fy - rad * rad
        if A == 0:
            return None
        disc = B * B - 4 * A * C
        if disc < 0:
            return None
        t = (-B + math.sqrt(disc)) / (2 * A)
        return t if 0 <= t <= 1 else None

    pts = [list(p) for p in pts]
    start = pts[0]
    for i in range(len(pts) - 1):
        t = cross(pts[i], pts[i + 1], NODES[src], r)
        if t is not None:
            start = [pts[i][0] + t * (pts[i + 1][0] - pts[i][0]),
                     pts[i][1] + t * (pts[i + 1][1] - pts[i][1])]
            pts = pts[i + 1:]
            pts.insert(0, start)
            break
    end = pts[-1]
    for i in range(len(pts) - 1, 0, -1):
        t = cross(pts[i], pts[i - 1], NODES[snk], r)
        if t is not None:
            end = [pts[i][0] + t * (pts[i - 1][0] - pts[i][0]),
                   pts[i][1] + t * (pts[i - 1][1] - pts[i][1])]
            pts = pts[:i + 1]
            pts[-1] = end
            break
    return [(px(x), py(y)) for x, y in pts]


def polyline_points(path, fractions):
    """Points at fractional positions along a polyline."""
    segs = []
    total = 0.0
    for a, b in zip(path, path[1:]):
        length = math.dist(a, b)
        segs.append((a, b, length))
        total += length
    result = []
    for f in fractions:
        target = f * total
        acc = 0.0
        for a, b, length in segs:
            if acc + length >= target or (a, b, length) == segs[-1]:
                t = (target - acc) / length if length else 0
                result.append((a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])))
                break
            acc += length
    return result


def rounded_rect(draw, box, radius, fill):
    draw.rounded_rectangle(box, radius=radius, fill=fill)


def render_icon(name, size, tint):
    """Rasterize an app icon SVG to a RGBA bitmap with the given tint."""
    png = cairosvg.svg2png(url=os.path.join(ICONS, ICON_FILES[name]),
                           output_width=size, output_height=size)
    import io
    img = Image.open(io.BytesIO(png)).convert("RGBA")
    if tint != (255, 255, 255, 255):
        solid = Image.new("RGBA", img.size, tint)
        img = Image.composite(solid, Image.new("RGBA", img.size, (0, 0, 0, 0)), img.split()[3])
    return img


def build(mode):
    c = COLORS[mode]
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))

    # soft shadow under the card
    shadow = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    sd.rounded_rectangle([CARD[0] + 6, CARD[1] + 18, CARD[2] + 6, CARD[3] + 18],
                         radius=RADIUS, fill=(15, 18, 30, 70))
    shadow = shadow.filter(ImageFilter.GaussianBlur(22))
    img.alpha_composite(shadow)

    # card
    draw = ImageDraw.Draw(img)
    rounded_rect(draw, CARD, RADIUS, c["card"])

    # lanes (clipped to the circles' inner radius, round caps via dots)
    lane_paths = {}
    for name, (pts, src) in EDGES.items():
        snk = {"solar-house": "house", "solar-battery": "battery", "solar-grid": "grid",
               "battery-house": "house", "battery-grid": "grid",
               "grid-house": "house"}[name]
        path = clipped(pts, src, snk)
        lane_paths[name] = path
        draw.line(path, fill=c["lane"], width=LANE_W, joint="curve")
        for endpoint in (path[0], path[-1]):
            draw.ellipse([endpoint[0] - LANE_W / 2, endpoint[1] - LANE_W / 2,
                          endpoint[0] + LANE_W / 2, endpoint[1] + LANE_W / 2], fill=c["lane"])

    # flow dots on the active lanes
    for name in ACTIVE:
        color = c[EDGES[name][1]]
        for pt in polyline_points(lane_paths[name], (0.3, 0.6, 0.85)):
            draw.ellipse([pt[0] - DOT_R, pt[1] - DOT_R, pt[0] + DOT_R, pt[1] + DOT_R], fill=color)

    # node circles + icons + placeholder pill (instead of text)
    for name, (cx, cy) in NODES.items():
        draw.ellipse([cx - RING_R, cy - RING_R, cx + RING_R, cy + RING_R],
                     outline=c[name], width=RING_W)
        icon = render_icon(name, 84, ICON_SCALE[mode])
        img.alpha_composite(icon, (int(cx - 42), int(cy - 66)))
        pill_w, pill_h = 116, 30
        draw.rounded_rectangle([cx - pill_w / 2, cy + 34, cx + pill_w / 2, cy + 34 + pill_h],
                               radius=pill_h / 2, fill=c["pill"])

    # autarky placeholder pill, centered under the grid circle
    pill_w, pill_h = 190, 30
    ax, ay = NODES["grid"][0], CARD[3] - 28
    draw.rounded_rectangle([ax - pill_w / 2, ay - pill_h / 2, ax + pill_w / 2, ay + pill_h / 2],
                           radius=pill_h / 2, fill=c["pill"])

    img.save(os.path.join(OUT, f"preview-{mode}.png"))
    print(f"preview-{mode}.png written")


if __name__ == "__main__":
    build("light")
    build("dark")
