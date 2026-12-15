# My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
"""Seat rails and controls use the exact millimetre measurements of each cockpit and its rig."""

from coach import *


# Upholstery center panel and seam layout. The body rests on the original
# tangents while the wings curl around it. Millimetres in the seat frame.
INSERT = dict(
    compact=CLOTH,
    sedan=FLUTE,
    taxi=CLOTH,
    apex=SUEDE,
    veloce=SUEDE,
    suv=FLUTE,
    pickup=PERF,
    ridgeback=PERF,
    monarch=QUILT,
    van=CLOTH,
    bus=CLOTH,
)


def profile(b, rows, c, finish, k=16):
    # Squeezed oval sections; the shoulder and the nose taper independently.
    def soft(x):
        return math.copysign(abs(x) ** 0.69, x)

    b.loft(
        [[(cx + w * soft(u), y, z - d * soft(v)) for u, v in circle(k)] for y, cx, z, w, d in rows],
        c,
        finish,
        cap=True,
    )


def insert(b, n, half, y0, length, c, back, rear):
    kind = INSERT[n]
    # Normal along local Z. The sewn recess runs between each pair of rolls.
    across = [-1, -0.95, -0.83, -0.57, 0, 0.57, 0.83, 0.95, 1]
    if rear:
        across = [-1, -0.90, -0.56, 0, 0.56, 0.90, 1]
    bands = (5 if back else 4) if kind == FLUTE else 3
    if kind in (FLUTE, SUEDE, CLOTH):
        ts = [(i + k) / bands for i in range(bands) for k in (0, 0.105, 0.5, 0.895)] + [1]
    else:
        ts = [0, 0.042, 0.12, 0.24, 0.38, 0.55, 0.73, 0.87, 0.96, 1]
    vs, fs = [], []
    m = len(across)
    for j, t in enumerate(ts):
        flare = sin(pi * t)
        for i, u in enumerate(across):
            width = half * (0.626 + 0.051 * flare - 0.038 * t if back else 0.633 + 0.06 * t)
            edge = 1 - abs(u) ** 4
            inset = 1 - abs(2 * t - 1) ** 6
            y = y0 + t * length + (1 - edge) * (1 - inset) * (1 - 2 * t) * 15
            crown = (7 + 6 * flare + 7 * sin(2 * pi * t)) if back else (2 + 11 * t - 5 * flare)
            z = crown + (6 if back else 9) * u * u + 6 * edge * inset - 11 * (1 - edge) - 11 * (1 - inset)
            if kind in (FLUTE, SUEDE, CLOTH):
                z += (7.7 if kind == FLUTE else 4.3) * (abs(sin(t * bands * pi)) ** 0.6 - 0.5)
            if i * j:
                a = len(vs) - m - 1
                fs.extend([(a, a + 1, a + 1 + m), (a + 1 + m, a + m, a)])
            vs.append((width * u, y, z))
    b.add(vs, fs, c, kind, j=7)
    # The edges tuck into the foam; folded returns avoid a see-through gap at full recline.
    perimeter = (
        list(range(m))
        + list(range(2 * m - 1, len(vs), m))
        + list(range(len(vs) - 2, len(vs) - m - 1, -1))
        + list(range(len(vs) - 2 * m, 0, -m))
    )
    ring = [vs[i] for i in perimeter]
    b.loft([[(x * 0.982, y, z - 32) for x, y, z in ring], ring], mix(c, black, 0.32), HIDE)


def upholstery(b, n, s, h, half, depth, hide, face, thread, darkhide):
    sport = config[n][1] == "sport"
    rear = s["row"] != 0
    shade = {
        "apex": 0x24252A,
        "veloce": 0x332326,
        "ridgeback": 0x383E41,
        "compact": 0x405163,
        "van": 0x414958,
        "taxi": 0x594F48,
    }.get(n, face)
    # Z on the cushion points up. +Y runs from the bolster roots towards the knees.
    with b.local((0, 0, 0), (0, 1, 0), up=(0, 0, 1)):
        profile(
            b,
            [
                (y, 0, z, half * w, d)
                for y, z, w, d in [
                    (-37, -64, 0.65, 18),
                    (-13, -52, 0.92, 38),
                    (52, -53, 0.976, 45),
                    (depth * 0.75, -53, 0.99, 46),
                    (depth - 12, -54, 0.966, 46),
                    (depth + 14, -61, 0.87, 32),
                    (depth + 25, -65, 0.72, 17),
                ]
            ],
            darkhide,
            HIDE,
            20,
        )
        insert(b, n, half, 0, depth + 9, shade, False, rear)
        for sign in (-1, 1):
            flank = [
                (-15, 0.72, -21, 0.144, 30),
                (24, 0.75, -10, 0.191, 45),
                (0.29 * depth, 0.76, 0, 0.208, 68 if sport else 52),
                (0.59 * depth, 0.78, -3, 0.206, 62 if sport else 48),
                (0.84 * depth, 0.795, -11, 0.186, 49),
                (0.97 * depth, 0.797, -23, 0.16, 42),
                (depth + 13, 0.778, -44, 0.115, 28),
                (depth + 21, 0.752, -59, 0.067, 16),
            ]
            profile(b, [(y, sign * half * x, z, half * w, d) for y, x, z, w, d in flank], hide, HIDE)
            seam(b, flank, sign, half, thread, hide)
    with b.local((0, 0, 0), (0, -s["tilt"], 1)):
        top = h if sport else h - 154
        high = top * 0.70 if sport else top - 22
        shell = [
            (-55, 0.71, 35, -60),
            (22, 0.906, 55, -55),
            (134, 0.912, 58, -57),
            (high * 0.585, 0.838, 47, -63),
            (high * 0.835, 0.904, 48, -56),
            (high, 0.887, 46, -52),
        ]
        if sport:
            shell.extend(
                [
                    (high + 39, 0.825, 52, -46),
                    (top - 102, 0.558, 48, -39),
                    (top - 41, 0.499, 44, -35),
                    (top - 9, 0.408, 28, -34),
                    (top, 0.283, 12, -33),
                ]
            )
        else:
            shell.extend([(top - 3, 0.74, 32, -52), (top + 6, 0.51, 23, -56)])
        profile(
            b,
            [(y, 0, z, half * w, d) for y, w, d, z in shell],
            darkhide,
            CARBON if sport else HIDE,
            16 if n == "veloce" else 24,
        )
        insert(b, n, half, 17, high - 12, shade, True, rear)
        for sign in (-1, 1):
            flank = [
                (6, 0.732, -1, 0.136, 44),
                (51, 0.752, 12, 0.195, 73 if sport else 60),
                (0.195 * high, 0.769, 17, 0.208, 86 if sport else 66),
                (0.29 * high, 0.767, 19, 0.215, 90 if sport else 69),
                (0.48 * high, 0.745, 12, 0.218, 88 if sport else 66),
                (0.68 * high, 0.731, 5, 0.201, 68 if sport else 56),
                (0.79 * high, 0.749, 4, 0.204, 77 if sport else 56),
                (0.862 * high, 0.743, 1, 0.202, 77 if sport else 54),
                (0.946 * high, 0.738, -6, 0.187, 67 if sport else 48),
                (high + 7, 0.679, -19, 0.145, 43 if sport else 29),
                (high + (38 if sport else 21), 0.563, -33, 0.083, 13),
            ]
            profile(b, [(y, sign * half * x, z, half * w, d) for y, x, z, w, d in flank], hide, HIDE)
            seam(b, flank, sign, half, thread, hide)
            if sport:
                with b.local((83 * sign, high + 40, 9), roll=sign * 0.129):
                    b.block(0, 0, -12, 94, 53, 34, 23, grey, ALLOY, k=3)
                    b.block(0, 0, 6, 83, 43, 7, 19, dark, k=3)
                    b.frame(0, 0, 11, 82, 43, 20, 4, black, k=3)
            else:
                with b.local((sign * 68, top + 18, -49), (0, 1, 0)):
                    b.disc(0, 0, 58, 8, 78, satin, k=10)
                    b.disc(0, 0, -11, 16, 22, rubber, k=12)
        # Crown and throat are rounded instead of a flat embossed slab.
        cy = h - 58 if sport else h - 53
        profile(
            b,
            [
                (cy + y, 0, z, w, d)
                for y, w, z, d in [
                    (-74, 84, -43, 36),
                    (-63, 120, -38, 56),
                    (-31, 137, -31, 63),
                    (14, 135, -26, 65),
                    (52, 123, -27, 59),
                    (67, 105, -33, 47),
                    (73, 73, -39, 29),
                ]
            ],
            hide,
            HIDE,
            20,
        )
        start = len(b.V)
        b.text(config[n][0] if sport else "MVW", 0, cy + 3, 40, 14, mix(thread, hide, 0.3), HIDE, maxw=126)
        # Project the embroidered letters onto the two bands supporting them.
        inv = b.matrix.inverted()
        for k in range(start, len(b.V)):
            u, v, z = inv @ Vector(b.V[k])
            b.V[k] = tuple(
                b.matrix
                @ Vector((u, v, 38.7 + 0.154 * (v - cy + 3) - 0.052 * abs(u) - 0.079 * max(0, abs(u) - 46)))
            )
        # Welt follows the actual cheek curvature of the padded headrest.
        for sign in (-1, 1):
            b.pipe(
                [
                    (sign * w * 0.787, cy + y, z + depth * 0.787)
                    for y, w, z, depth in [
                        (-63, 120, -38, 56),
                        (-31, 137, -31, 63),
                        (14, 135, -26, 65),
                        (52, 123, -27, 59),
                        (67, 105, -33, 47),
                    ]
                ],
                1.38,
                mix(thread, hide, 0.57),
                THREAD,
                k=5,
            )
        if not rear:
            with b.local((0, 205, -100), (0, 0, -1)):
                b.block(0, 0, 0, half * 1.48, 304, 43, 49, darkhide, CARBON if sport else HIDE, k=3, b=16)
                b.block(0, -63, 18, half * 1.32, 159, 22, 29, darkhide, HIDE, k=2, b=8)
                b.pipe(
                    [(-half * 0.58, 13, 30), (0, 6, 32), (half * 0.58, 13, 30)],
                    1.65,
                    mix(thread, hide, 0.27),
                    THREAD,
                    k=5,
                )


def seam(b, flank, sign, half, thread, hide):
    # Parallel folded piping and a narrower contrasting saddle stitch.
    for t, col, r, finish in (
        (0.31, mix(hide, dark, 0.59), 1.8, HIDE),
        (0.19, mix(hide, thread, 0.57), 1.18, THREAD),
    ):
        path = [
            (sign * half * (x - w * t), y, z + d * (1 - t**2.9) ** 0.345 + 0.27) for y, x, z, w, d in flank[1:-1]
        ]
        b.pipe(path, r, col, finish, k=5)


def chair(b, n, s, index):
    name, fam, hide, thread, _ = config[n]
    sport = fam == "sport"
    tour = fam == "executive"
    X, Y, Z, front, lining, floor = [s[k] * 1000 for k in ("x", "top", "back", "front", "lining", "floor")]
    depth = front - Z
    row = s["row"]
    side = s["side"]
    h = min(lining - Y - 146, 635 if sport else 664)
    b.group("06 • Upholstery  /  " + s["role"].title() + " " + str(index + 1))
    if n == "bus" and row:
        # Moulded shells with a rail across the back. No loss of aisle width.
        with b.local((X, Y, Z)):
            b.block(0, (floor - Y - 64) / 2, 181, 181, Y - floor - 64, 214, 28, grey, SOFT, k=2)
            with b.local((0, -43, 205), (0, 1, 0)):
                b.block(0, 0, -8, 475, 435, 66, 48, dark, SOFT, k=3, b=22)
                b.block(0, 0, 25, 429, 405, 36, 39, hide, CLOTH, k=4, b=16)
                b.frame(0, 0, 43, 385, 348, 36, 2.0, mix(hide, white, 0.22), THREAD, k=3)
            with b.local((0, 282, -48), (0, 0.061, 1)):
                face = 0x316790 if row != 2 else 0x853E2C
                profile(
                    b,
                    [
                        (-326, 0, -9, 173, 22),
                        (-301, 0, -3, 223, 36),
                        (-178, 0, 0, 238, 36),
                        (84, 0, -16, 218, 33),
                        (277, 0, 0, 225, 34),
                        (308, 0, 0, 213, 27),
                        (328, 0, -5, 173, 19),
                    ],
                    black,
                    SOFT,
                    16,
                )
                profile(
                    b,
                    [
                        (-293, 0, 34, 158, 15),
                        (-262, 0, 32, 201, 28),
                        (-163, 0, 33, 206, 29),
                        (31, 0, 16, 195, 24),
                        (187, 0, 25, 194, 25),
                        (228, 0, 31, 183, 21),
                        (257, 0, 33, 132, 11),
                    ],
                    face,
                    CLOTH,
                    16,
                )
                for t in (-1, 1):
                    b.pipe(
                        [(t * 145, y, z) for y, z in [(-231, 48), (-163, 48), (31, 27), (187, 36), (217, 37)]],
                        2,
                        thread,
                        THREAD,
                        k=4,
                    )
                b.pipe([(-129, 237, -22), (-127, 253, -69), (127, 253, -69), (129, 237, -22)], 13, thread, k=7)
        return
    half = min(258, X * side - 134)
    darkhide = mix(hide, black, 0.65)
    face = mix(hide, white, 0.099)
    if sport:
        darkhide = 0x1D2127
    with b.local((X, Y, Z)):
        # Two sliding rails, electric base, seat release and belt receiver.
        for t in (-1, 1):
            b.box(t * 145, floor - Y + 20, 175, 34, 44, 383, grey)
            b.box(t * 145, (floor - Y - 100) / 2, 164, 42, Y - floor - 86, 314, rubber)
        b.block(0, -123, 174, half * 1.84, 104, depth - 4, 34, black, k=2)
        with b.local((side * (half * 0.91), -119, 225), (side, 0, 0)):
            b.block(0, 0, 1, 148, 42, 13, 13, grey, k=1)
            b.block(-25, 1, 7, 73, 15, 15, 6, satin, k=1)
            b.disc(38, 0, 10, 14, 9, dark, k=10)
        b.block(-side * (half - 6), -9, 94, 42, 85, 52, 12, black, k=1)
        b.box(-side * (half - 6), 33, 93, 30, 8, 35, red)
        upholstery(b, n, s, h, half, depth, hide, face, thread, darkhide)


def button(b, x, y, z, w, h, c, label=None, ink=white):
    b.block(x, y, z, w, h, 5, min(w, h) * 0.24, c, k=1, b=0.9)
    if label:
        b.text(label, x, y, z + 3.1, min(8, h * 0.43), ink, LED, maxw=w * 0.81)


def knob(b, x, y, z, r, accent, climate=False):
    b.spin(x, y, z, [(r + 2, -10), (r + 2, 2), (r, 3), (r, 12), (0.84 * r, 14)], steel, ALLOY, k=24, cap=True)
    b.ring(x, y, z + 14, r * 0.94, 1.9, accent, LED, k=24)
    b.disc(x, y, z + 14.5, r * 0.816, 3, rubber, k=24)
    teeth = 10 if r < 22 else 16
    for i in range(teeth):
        a = (i + 0.23) * tau / teeth
        b.box(x + r * cos(a), y + r * sin(a), z + 7, 1.8, 1.8, 8, grey)
    b.box(x, y + 0.58 * r, z + 15.4, 2.4, 0.4 * r, 2, white, LED)
    if climate:
        for i in range(19):
            t = -0.63 + 4.4 * i / 18
            b.disc(x + (r + 6) * cos(t), y + (r + 6) * sin(t), z + 1, 1.3, 2, blue if i > 9 else red, LED, k=6)


def steering(b, n, s):
    name, fam, hide, thread, _ = config[n]
    sport = fam == "sport"
    classic = fam == "executive"
    utility = fam == "trail"
    w = s["wheel"]
    x, y, z, r = [w[k] * 1000 for k in "xyzr"]
    b.group("07 • Driver  /  Column and shift paddles")
    with b.local((x, y, z), (0, 0, -1)):
        b.disc(0, -14, -3, 25, 116, rubber, k=20)
        for t in (-1, 1):
            b.pipe([(0, 0, -74), (t * 101, 19, -66), (t * 151, 23, -57)], 7, rubber, k=7)
            b.block(t * 156, 24, -61, 56, 22, 25, 9, grey, k=2)
            b.box(t * 170, 24, -49, 5, 18, 3, silver)
            if sport or n == "pickup":
                b.block(t * 103, 28, -36, 28, 116, 19, 11, satin, ALLOY, k=3)
                b.text("+" if t > 0 else "−", 103 * t, 73, -25, 12, white, maxw=12)
    b.group("07 • Driver  /  Hand sewn multifunction rim", 5)
    with b.local((x, y, z), (0, 0, -1)):
        grip = 0x171B21 if sport or utility else mix(hide, black, 0.81)

        def y0(u):
            return max(-0.852 * r, u) if sport else u

        # Continuous oval section with anatomical swells and a contrasting inside welt.
        rows = []
        seam = []
        for c, sn in circle(68):
            wide = 17 + (6 if sport else 3.5) * max(0, abs(c) ** 8)
            a = r - wide * 0.71
            rows.append(
                [((a + wide * u) * c, y0((a + wide * u) * sn), wide * 1.193 * v + 4 * c * c) for u, v in circle(10)]
            )
            seam.append(((a - 0.668 * wide) * c, y0((a - 0.668 * wide) * sn), wide * 0.91 + 4 * c * c))
        b.loft([list(reversed(p)) for p in rows], grip, HIDE, loop=True)
        b.pipe(seam, 1.25, mix(grip, thread, 0.42), THREAD, k=5, loop=True)
        if sport or n in ("compact", "ridgeback", "bus"):
            b.block(0, r - 11, 0.5, 16, 36, 39, 6, thread, HIDE, k=2)
        for t in (-1, 1):
            with b.local((t * (r - 94), -9, 4), roll=t * 0.123):
                b.block(0, 0, 0, 153, 62, 30, 22, grip, HIDE, k=3)
                b.block(19 * t, 1, 16, 71, 47, 11, 13, satin, ALLOY, k=2)
                b.block(19 * t, 1, 20, 66, 42, 9, 12, black, k=2)
                b.disc(18 * t, 2, 26, 14, 4, grey, k=16)
                b.ring(18 * t, 2, 26, 13.4, 1.54, steel, k=18)
                b.text("OK" if t > 0 else "VOL", 18 * t, 2, 27, 5.2, white, LED)
                for p in (-1, 1):
                    button(b, 19 * t + p * 23, 1, 25, 12, 22, grey)
                    b.box(19 * t + p * 23, 1, 28, 6, 1.4, 1, white)
                    if p > 0:
                        b.box(19 * t + p * 23, 1, 28, 1.4, 6, 1, white)
            with b.local(
                (t * (39 if classic or utility else 20), -93, 0), roll=t * (0.365 if classic or utility else 0.18)
            ):
                b.block(0, 0, 0, 30 if not utility else 42, 139, 22, 13, satin, ALLOY, k=2)
                b.block(0, 0, 12, 20, 114, 7, 9, black, CARBON, k=1)
            if sport:
                b.disc(t * 76, -55, 14, 17, 28, black, k=17)
                b.disc(t * 76, -55, 19, 13, 7, red if t < 0 else thread, k=17)
                b.text("R" if t < 0 else "M", t * 76, -55, 20, 9, white, LED)
        # Small-city wheel hubs sit lower on the spindle, preserving sight of all three digits.
        if n in ("compact", "taxi"):
            b.spin(0, -14, 0, [(51, -29), (57, 7), (53, 19), (49, 26), (38, 32)], grip, HIDE, k=36, cap=True)
            b.ring(0, -14, 26, 50, 2.8, steel, k=36)
        elif sport or n == "van":
            b.spin(0, -6, 0, [(65, -38), (71, 7), (65, 19), (60, 28), (40, 32)], grip, HIDE, k=36, cap=True)
            b.ring(0, -6, 26, 61, 3, steel, k=44)
        else:
            b.block(0, -5, -2, 153, 119, 61, 53, grip, HIDE, k=6, b=24)
            b.frame(0, -5, 29, 116, 82, 32, 2.2, mix(hide, grey, 0.48), HIDE, k=4)
        with b.local((0, -10 if n in ("compact", "taxi") else 3, 33)):
            brand(b, 21)
        b.text("AIRBAG", 0, -36, 33, 5.4, satin, HIDE)
        if sport:
            b.text(name, 0, -107, 15, 8, thread, ALLOY, maxw=38)


# Inside face, armrest height, grab centre, forward speaker / lower pocket dimensions.
doors = {
    "compact": (674, 545, 268, 248, 705),
    "taxi": (698, 545, 260, 263, 734),
    "sedan": (716, 575, 291, 267, 781),
    "apex": (683, 565, 154, 224, 683),
    "veloce": (669, 506, 94, 185, 755),
    "suv": (774, 749, 342, 437, 850),
    "pickup": (770, 882, 744, 590, 862),
    "ridgeback": (776, 997, 332, 560, 747),
    "monarch": (776, 1025, 340, 565, 779),
    "van": (802, 874, 792, 596, 800),
}


def door(b, n, side, rear=False):
    name, fam, hide, thread, _ = config[n]
    sport = fam == "sport"
    tour = fam == "executive"
    x, y, z, f, w = doors[n]
    if rear:
        if n in ("apex", "veloce", "van"):
            return
        z -= {"compact": 817, "taxi": 869, "pickup": 932, "ridgeback": 833, "monarch": 843}.get(n, 895)
        w = 512 if n == "compact" else 583
    b.group(
        "08 • Doors  /  " + ("Front" if not rear else "Rear") + (" L" if side == 1 else " R"),
        1 + (side < 0) + 2 * rear,
    )
    # Local +Z into cabin; one complete animated door card per hinge.
    with b.local((x * side, y, z), (-side, 0, 0)):
        pad = 0x252B32 if sport else mix(hide, black, 0.09)
        height = 145 if sport else 159
        b.block(
            0,
            28,
            -3,
            w,
            height + 102,
            41,
            72,
            pad,
            QUILT if n == "monarch" else SUEDE if sport else HIDE,
            k=4,
            b=20,
        )
        b.frame(0, 32, 17, w - 35, height + 64, 50, 1.9, mix(hide, thread, 0.4), THREAD)
        b.block(
            0,
            height + 4,
            5,
            w - 12,
            35,
            37,
            13,
            grey if not tour else mix(hide, black, 0.5),
            WOOD if tour else CARBON if sport else HIDE,
            k=2,
        )
        b.pipe([(-w * 0.47, height + 17, 24), (w * 0.47, height + 17, 24)], 2, thread, LED, k=6)
        # Swept rail thins out into the rear of the panel. Flat shelf only where the switch pack sits.
        contours = [
            (-0.49, -13, 4, 14),
            (-0.45, -8, 22, 34),
            (-0.35, -4, 29, 44),
            (-0.18, -8, 31, 46),
            (-0.08, -8, 32, 47),
            (0.16, -8, 32, 47),
            (0.31, -8, 28, 44),
            (0.423, 4, 23, 39),
            (0.47, 17, 15, 26),
            (0.487, 24, 8, 9),
        ]
        with b.local((0, 0, 0), (1, 0, 0)):
            b.loft(
                [
                    [(-depth - u, dy + v, w * t * side) for u, v in rect(rad * 2, rad * 1.58, rad * 0.63, 3)]
                    for t, dy, depth, rad in contours[::side]
                ],
                black,
                HIDE,
                cap=True,
            )
        b.loft(
            [
                [
                    (w * t * side, dy + rad * 0.55 + v, dep + 3 - u)
                    for u, v in rect(rad * 2, rad * 0.61, rad * 0.275, 3)
                ]
                for t, dy, dep, rad in contours[::side]
            ],
            mix(hide, black, 0.48),
            HIDE,
            cap=True,
        )
        b.pipe(
            [(w * t * side, dy + rad * 0.55, dep + rad + 3) for t, dy, dep, rad in contours[1:-1]],
            1.53,
            mix(pad, thread, 0.45),
            THREAD,
            k=5,
        )
        u = side * (w * 0.201)
        b.block(u, 119, 29, 170, 59, 31, 29, dark, PIANO, k=4, b=9)
        b.frame(u, 120, 44, 159, 50, 19, 3.7, satin, k=3)
        b.block(u, 122, 49, 112, 15, 17, 7, steel, k=2)
        b.box(u + side * 53, 130, 53, 4, 10, 6, red)
        b.pipe(
            [
                (u + 71 * side, 109, 30),
                (u + 65 * side, 109, 46),
                (u + 51 * side, 102, 56),
                (u + 22 * side, 77, 66),
                (u - 16 * side, 43, 69),
                (u - 32 * side, 32, 66),
                (u - 43 * side, 21, 55),
            ],
            13,
            grey if sport else satin,
            ALLOY,
            k=8,
        )
        # Inset switch pack, individual rockers and mirror joystick. Keys follow the door.
        with b.local((side * (u * side - 118), 30, 49), (0, 1, 0)):
            b.block(0, 0, 2, 140, 54, 9, 12, black, k=2)
            b.frame(0, 0, 7, 139, 53, 10, 1.8, satin, k=2)
            for i in [-1, 1] if not rear and side > 0 else [0]:
                for j in [-1, 1] if not rear and side > 0 else [0]:
                    button(b, 15 + i * 17, j * 11, 9, 29, 18, grey)
                    b.box(14 + i * 17, j * 11, 12, 9, 2, 2, white, LED)
            b.disc(-41, 0, 14, 13, 9, grey, k=14)
            b.ring(-41, 0, 14, 13, 1.7, silver, k=14)
        # Recessed grille and pocket. Shorter on the low-slung sports doors.
        rad = min(73, (y - f - 60) * 0.416)
        v = f - y + rad + 16
        u = side * (w * 0.306)
        b.block(0, (v - 46) / 2, -9, w * 0.942, abs(v) + 65, 44, 30, rubber, k=2)
        b.block(-side * 75, v + 5, 20, w * 0.44, 86, 36, 25, dark, k=2)
        b.block(-side * 75, v - 22, 42, w * 0.45, 65, 25, 19, rubber, HIDE, k=2)
        b.disc(u, v, 22, rad, 33, dark, k=32)
        b.ring(u, v, 23, rad, 4.6, satin if not sport else thread, k=34)
        for i in range(-6, 7):
            h = rad * i / 7
            length = 2 * sqrt((rad - 6) ** 2 - h * h) if abs(h) < rad - 6 else 0
            if length:
                b.box(u, v + h, 24, length, rad * 0.054, 2, grey)
        if not rear:
            b.text("AURA", u, v, 26, 8.3, silver, ALLOY)


def cockpit(b, n, d):
    name, fam, hide, thread, _ = config[n]
    sport = fam == "sport"
    tour = fam == "executive"
    panels = d["cabin"]["panels"]
    # Precision glass gaskets leave an air gap around the live WebGL displays. No baked screenshot.
    b.group("07 • Driver  /  Cluster lenses and centre stack")
    for i, p in enumerate(panels):
        x, y, z, w, h = [p[k] * 1000 for k in "xyzwh"]
        if n == "compact" and i == 1:
            continue
        with b.local((x, y, z), (0, p.get("rake", 0), -1)):
            b.frame(0, 0, 3, w + 12, h + 11, 7, 4, black, k=3)
            b.frame(0, 0, 5, w + 15, h + 14, 9, 1.72, satin, k=3)
            if not i:
                b.block(0, 0.5 * h + 9, 4, w * 0.986, 12, 23, 5, black, HIDE, k=2)
    if n in ("compact", "taxi"):
        x, y, z, w, h = [panels[1][k] * 1000 for k in "xyzwh"]
        dh = 644 if n == "compact" else 619
        # Centre stack anchors down into the replacement tunnel; slatted vents with sliding tabs.
        with b.local((0, dh, 433), (0, 0.29, -1)):
            b.block(0, -71, -113, 257, 297, 240, 45, black, SOFT, k=4, b=32)
            b.frame(0, -24, 20, 244, 123, 16, 2.9, satin, k=3)
            b.block(0, -24, 10, 247, 124, 17, 17, 0x282E35, PIANO, k=3)
            for t in (-1, 1):
                knob(b, 78 * t, -18, 21, 26, thread, True)
                b.block(52 * t, -71, 21, 91, 18, 9, 6, black, k=1)
            for i, title in enumerate(["A/C", "AUTO", "SYNC"]):
                button(b, 0, 8 - i * 27, 22, 77, 22, black, title)
            button(b, 0, -70, 23, 32, 17, red, "△")
        for side in (-1, 1):
            with b.local(
                (side * (388 if n == "compact" else 404), (829 if n == "compact" else 795), 670), (0, 0, -1)
            ):
                if side < 0:
                    b.block(0, 0, -6, 170, 40, 27, 15, mix(hide, black, 0.63), HIDE, k=2)
                    b.text(name, 0, 0, 9, 17, steel, maxw=126)
    if n == "pickup":
        with b.local((0, 132, 280)):
            for sign in (-1, 1):
                for x, z, w, h in ((187, 917, 64, 174), (693, 874, 81, 156)):
                    with b.local((sign * x, 1007, z), (0, 0, -1)):
                        b.block(0, 0, -12, w + 16, h + 21, 95, 18, rubber, SOFT, k=3, b=11)
                        b.frame(0, 0, 36, w + 13, h + 18, 15, 5, satin, k=3)
                        b.block(0, 0, 30, w, h, 11, 11, 0x07090B, k=3)
                        for i in range(-3, 4):
                            b.block(0, i * 20, 36, w - 6, 6, 10, 2, grey, k=1)
                        b.block(0, 0, 42, w * 0.54, 14, 15, 5, thread, ALLOY, k=2)
                        b.box(0, 1, 50, w * 0.35, 2, 1, steel, ALLOY)
            with b.local((-436, 1017, 910), (0, 0, -1)):
                b.block(0, 0, -9, 378, 93, 66, 30, black, SOFT, k=4, b=19)
                b.frame(0, 0, 25, 364, 78, 22, 3.2, satin, k=3)
                for sgn in (-1, 1):
                    b.block(152 * sgn, 0, 44, 37, 46, 78, 17, grey, ALLOY, k=3, b=14)
                b.block(0, 0, 78, 344, 43, 48, 21, black, HIDE, k=5, b=20)
                b.pipe([(-138, -10, 101), (0, -10, 101), (138, -10, 101)], 1.8, thread, THREAD, k=6)
                b.text("SUMMIT", 0, 4, 103, 11, steel)
                b.block(0, -111, 4, 137, 39, 44, 15, rubber, SOFT, k=3, b=10)
                b.block(0, -109, 27, 96, 13, 12, 6, satin, ALLOY, k=3)
            with b.local((0, 811, 859), (0, 0, -1)):
                b.block(0, 0, -19, 344, 84, 70, 28, grey, SOFT, k=3, b=14)
                b.frame(0, 0, 17, 331, 77, 24, 2.5, steel, k=3)
                for sgn in (-1, 1):
                    knob(b, sgn * 122, 0, 21, 28, thread, True)
                for i, t in enumerate(("A/C", "FAN", "△", "MAX", "AUTO")):
                    button(b, (i - 2) * 35, 0, 20, 32, 23, black if i != 2 else red, t)
    if n == "sedan":
        # Curved bridge runs into the underside of the vent housing. A recessed
        # storage opening resolves the abrupt end of the old rectangular tunnel.
        with b.local((0, 585, 607), (0, 0.47, -1)):
            b.block(0, 0, -55, 291, 148, 134, 43, black, HIDE, k=4, b=22)
            b.block(0, -5, 12, 236, 68, 18, 25, 0x0D1016, PIANO, k=3)
            b.frame(0, -5, 22, 237, 70, 24, 3.4, satin, k=3)
            b.block(0, -23, 22, 181, 4, 7, 2, grey, k=1)
            b.block(0, 17, 22, 107, 2, 3, 1, 0x88B8CE, LED, k=1)
        with b.local((0, 681, 648), (0, 0, -1)):
            for t in (-1, 1):
                b.ring(t * 141, 0, -14, 29, 3, steel, k=36)
                b.disc(t * 141, 0, -12, 24, 8, rubber, SOFT, k=32)
                b.box(t * 141, 16, -11, 2, 8, 2, ice, LED)
    if n in ("apex", "veloce"):
        floor = d["seats"][0]["floor"] * 1000
        b.block(0, floor - 13, -5, 1326, 24, 2500, 8, black, CLOTH, k=2)
        for side in (-1, 1):
            b.block(side * 615, floor + 225, 958, 153, 485, 619, 64, black, SOFT, k=3)
        if n == "apex":
            b.block(0, floor + 282, 1245, 1278, 569, 68, 35, black, CLOTH, k=2)
            with b.local((0, 524, 642), (0, 0.144, -1)):
                b.block(0, 0, -42, 304, 251, 106, 36, black, SOFT, k=3, b=17)
                b.frame(0, 13, 14, 276, 58, 20, 4, satin, k=3)
                b.block(0, -39, 14, 189, 23, 7, 10, dark, PIANO, k=2)
                b.block(0, -39, 19, 82, 3, 4, 1, thread, LED, k=1)
    if n == "van":
        for sign in (-1, 1):
            with b.local((167 * sign, 977, 778), (0, 1, 0)):
                b.block(0, 0, 0, 68, 349, 72, 32, rubber, SOFT, k=4, b=21)
                b.frame(0, 0, 37, 52, 309, 23, 1.57, grey, THREAD)
        with b.local((96, 862, 1177), (0, 0.28, -1)):
            b.block(0, 0, 0, 80, 93, 85, 39, black, HIDE, k=4, b=33)
            b.ring(0, 0, 43, 24, 2, steel, k=24)
            b.disc(0, 0, 43, 21, 7, dark, PIANO)
            b.text("D", 0, 0, 44, 15, white, LED)
    if n in ("monarch", "ridgeback"):
        trail = n == "ridgeback"
        for x, y, z, r in (
            [(-679, 1126, 755, 63), (686, 1126, 755, 63), (-121, 1042, 719, 59), (75, 1042, 719, 59)]
            if trail
            else [(x, 1098, 745, 64) for x in (-680, -119, 72, 690)]
        ):
            with b.local((x, y, z), (0, 0, -1)):
                b.spin(
                    0,
                    0,
                    0,
                    [(r + 1, -21), (r + 2, 19), (r, 26), (r - 2, 32), (r - 9, 34), (r - 11, 28)],
                    satin if trail else steel,
                    ALLOY,
                    k=36,
                )
                b.ring(0, 0, 34, r - 5, 2.2, thread if trail else champagne, k=36)
                if not trail:
                    b.disc(0, 0, 50, 18, 14, steel, k=24)
                    b.disc(0, 0, 51, 13, 2, black, PIANO, k=24)
                    b.box(0, 0, 52, 19, 2, 2, satin)
    if n == "bus":
        with b.local((207, 1606, 3515), (0, 0.38, -1)):
            b.block(0, 0, -26, 431, 172, 164, 26, black, HIDE, k=2)
            b.block(0, 5, 59, 410, 146, 16, 11, grey, k=1)
            for col in range(6):
                for k in range(2):
                    button(
                        b,
                        56 * col - 141,
                        59 * k - 28,
                        72,
                        48,
                        49,
                        [0x265A70, rubber, 0xA26C14, black, 0x812B24, rubber][(k + col) % 6],
                        str(k * 6 + col + 1),
                    )
        # Swivel fare reader in a single anchored console, with a ribbed pedestal and foot.
        with b.local((-228, 1320, 3570), (0, 0, -1)):
            b.pipe([(0, -957, 0), (0, 215, 0)], 32, thread, k=18)
            b.block(0, -922, 0, 167, 86, 158, 31, rubber, SOFT, k=3, b=11)
            b.block(0, -106, 0, 99, 590, 95, 36, grey, SOFT, k=3, b=20)
            b.block(0, -92, 49, 55, 429, 11, 19, black, k=2)
            for j in range(13):
                b.block(0, 34 - j * 23, 55, 33, 5, 5, 2, satin, k=1)
            b.block(0, 334, 5, 232, 324, 144, 35, black, k=3)
            b.block(0, 362, 81, 201, 194, 15, 12, 0x163447, GLASS)
            b.text("CITY PASS", 0, 410, 90, 19, ice, LED)
            b.ring(0, 338, 89, 52, 5, thread, LED, k=32)
            b.text("TAP", 0, 338, 91, 20, white, LED)
            b.block(0, 223, 78, 110, 11, 19, 5, 0x60FFB3, LED, k=1)
        b.group("10 • Ceiling  /  Soft hand straps and request switches")
        for sign in (-1, 1):
            for z in (-3326, -2435, -1984, -1134, -511, 115, 927, 1321, 2086, 2499):
                with b.local((sign * 390, 2364, z), (-sign, 0, 0)):
                    b.ring(0, 0, 14, 24, 7, black, k=12)
                    b.block(0, -58, 0, 32, 104, 23, 11, grey, CLOTH, k=2)
                    b.pipe(
                        [
                            (-9, -94, 0),
                            (-69, -168, 0),
                            (-74, -186, 0),
                            (-63, -203, 0),
                            (-44, -210, 0),
                            (44, -210, 0),
                            (63, -203, 0),
                            (74, -186, 0),
                            (69, -168, 0),
                            (9, -94, 0),
                        ],
                        12,
                        thread,
                        SOFT,
                        k=8,
                        loop=True,
                    )
                    b.block(0, -210, 0, 98, 31, 30, 14, rubber, SOFT, k=2, b=10)
                    b.block(0, -94, 0, 53, 41, 39, 12, black, k=2)
                    b.disc(0, -94, 21, 7, 4, satin, ALLOY, k=10)
            for z in (-3684, -1598, 702, 1711, 2949):
                with b.local((sign * 388, 1256, z), (-sign, 0, 0)):
                    b.block(0, 0, 0, 71, 143, 73, 31, black, SOFT, k=3, b=16)
                    b.ring(0, 12, 38, 24, 4, thread, k=18)
                    b.disc(0, 12, 41, 20, 13, red, k=18)
                    b.text("STOP", 0, -32, 38, 10, white, LED)
        return
    # Recessed armrest, leather gaiter or rotary transmission select depending on vehicle.
    if n in tunnels:
        w, h, start, end = tunnels[n]
        z = (start + end) * 0.5
        span = end - start
        b.group("09 • Tunnel  /  Selector, brake, knurling")
        with b.local((0, h, z), (0, 1, 0)):
            b.block(0, 0, -84, w + 6, span + 64, 160, 47, black, HIDE, k=4, b=28)
            b.block(
                0,
                0,
                -7,
                w,
                span + 22,
                29,
                24,
                mix(hide, black, 0.53) if tour else 0x2B3038,
                WOOD if tour else CARBON if sport else HIDE,
                k=3,
            )
            b.frame(0, 0, 9, w - 11, span + 10, 15, 3.5, steel, k=3)
            # A continuous rounded padded lid, anchored to the console rather than the seat.
            length, center = {
                "compact": (205, -56),
                "taxi": (210, -58),
                "sedan": (318, -75),
                "suv": (342, -81),
                "apex": (182, -6),
                "pickup": (369, 389),
                "ridgeback": (336, -60),
                "monarch": (336, -60),
            }[n]
            cy = center - z
            b.block(0, cy, -5, w * 0.935, length + 14, 96, 43, rubber, SOFT, k=3, b=20)
            b.block(0, cy, 39, w * 0.924, length, 73, 49, mix(hide, black, 0.21), HIDE, k=4, b=29)
            b.frame(0, cy, 76, w * 0.924 - 57, length - 58, 22, 1.97, mix(hide, thread, 0.57), THREAD, k=3)
            b.block(0, cy + length * 0.5, 22, w * 0.37, 10, 12, 4, satin, k=2)
            # Close-fitting bezels and a sculpted boot with asymmetric folds.
            x = -w * 0.132
            y = span * 0.155
            b.block(0, y, 12, w * 0.865, span * 0.479, 11, 21, dark, PIANO, k=3)
            b.frame(0, y, 18, w * 0.853, span * 0.473, 17, 2, satin, k=2)
            if n in ("sedan", "monarch"):
                knob(b, x, y, 29, 47, steel)
                b.disc(x, y, 48, 35, 18, 0x18222B, GLASS, k=36)
                b.text("P", x, y, 49, 24, ice, LED)
                b.ring(x, y, 18, 53, 2, satin, k=36)
            else:
                bh = 133 if sport else 111
                b.frame(x, y, 20, w * 0.49, 139, 26, 4.8, satin, k=3)
                b.loft(
                    [
                        [
                            (x + u + shift, y + v, t + 22 + sin(0.09 * u + v * 0.027) * 3)
                            for u, v in rect(w0, h0, r0, 3)
                        ]
                        for w0, h0, r0, shift, t in [
                            (w * 0.436, 128, 27, 0, 0),
                            (w * 0.39, 112, 23, 2, 14),
                            (w * 0.326, 94, 24, -4, 18),
                            (w * 0.36, 100, 23, -6, 24),
                            (w * 0.27, 76, 19, 1, 37),
                            (w * 0.242, 65, 18, -3, 46),
                            (30, 33, 13, 1, 74),
                        ]
                    ],
                    black,
                    HIDE,
                )
                b.disc(x, y, bh + 6, 15, bh - 69, steel, k=20)
                b.loft(
                    [
                        [(x + u, y + v, bh + dz) for u, v in rect(w0, h0, min(28, w0 * 0.47), 4)]
                        for dz, w0, h0 in [(-4, 32, 39), (7, 53, 63), (26, 65, 78), (44, 62, 72), (52, 46, 60)]
                    ],
                    black,
                    HIDE,
                    cap=True,
                )
                b.frame(x, y, bh + 52, 44, 56, 17, 2.35, thread, k=3)
                if sport or n == "ridgeback":
                    for i in (-1, 0, 1):
                        b.box(x + 11 * i, y, bh + 53, 2, 21, 1.3, silver)
                    b.box(x, y, bh + 53, 23, 2, 1.3, silver)
                    for i, t in enumerate("135246"):
                        b.text(t, x + 11 * (i % 3 - 1), y + (1 if i < 3 else -1) * 15, bh + 54, 6.8, white)
                else:
                    b.text("P", x, y, bh + 53, 18, ice, LED)
            for i, t in enumerate(("P", "R", "N", "D") if not sport else ("M", "R", "N", "S")):
                button(b, w * 0.279, y + 54 - i * 33, 24, w * 0.182, 26, grey, t, thread if i == 0 else white)
            b.block(0, -span * 0.112, 16, w * 0.799, 45, 16, 11, dark, k=2)
            for k, t in enumerate(["HOLD", "P", "MODE"]):
                button(b, w * 0.241 * (k - 1), -span * 0.112, 26, w * 0.207, 28, grey, t)
            if span > 624:
                for s in (-1, 1):
                    b.disc(s * w * 0.214, 0.391 * span, 21, w * 0.185, 11, dark, k=21)
                    b.ring(s * w * 0.214, 0.391 * span, 22, w * 0.194, 3.4, satin, k=26)
    if n == "veloce":
        with b.local((0, 394, 64), (0, 1, 0)):
            b.block(0, 0, 0, 167, 234, 97, 41, hide, HIDE, k=3, b=31)
            b.frame(0, 0, 49, 108, 175, 17, 1.8, mix(hide, thread, 0.4), THREAD, k=2)
        with b.local((0, 492, 486), (0, 0.53, -1)):
            b.block(0, 6, -25, 209, 126, 52, 19, black, CARBON, k=3)
            for i, t in enumerate(("AC", "−", "+", "△", "−", "+", "M")):
                button(b, (i - 3) * 26, 37, 5, 24, 25, grey if i != 3 else red, t)
            for sign in (-1, 1):
                knob(b, sign * 67, -13, 7, 21, thread)
            b.text("AUTO", 0, -13, 3, 9, white, LED)
        with b.local((0, 407, 285), (0, 1, 0)):
            b.block(0, 0, 0, 185, 222, 45, 22, black, CARBON, k=2)
            for k, t in enumerate("RND"):
                button(b, (k - 1) * 55, 51, 25, 46, 49, grey, t, white)
            knob(b, 0, -34, 29, 32, thread)
            b.text("MODE", 0, -35, 45, 9, silver)
    if n == "van":
        with b.local((0, 949, 1317), (0, 0.06, -1)):
            for x in (-118, 0, 118):
                knob(b, x, 0, 1, 34, steel, True)


def headliner(b, n, d):
    if n == "bus":
        b.group("10 • Ceiling  /  Passenger light channels and wayfinding")
        for i in range(5):
            for s in (-1, 1):
                b.block(506 * s, 2731, 2100 - 1285 * i, 132, 72, 968, 24, rubber, k=2)
                b.box(506 * s, 2692, 2100 - 1285 * i, 87, 10, 905, ice, LED)
        return
    # Roof returns follow each existing canopy; don't obstruct the glass or rearward view.
    h, z = {
        "compact": (1371, -28),
        "sedan": (1304, -52),
        "taxi": (1248, -50),
        "apex": (1180, -43),
        "veloce": (1143, -62),
        "suv": (1626, 80),
        "pickup": (1765, 562),
        "ridgeback": (1748, 148),
        "monarch": (1776, 185),
        "van": (1965, 891),
    }[n]
    col = 0x2E343A if config[n][1] == "sport" else 0x575B61
    b.group("10 • Ceiling  /  Console, sunshades and handles")
    with b.local((0, h, z), (0, -1, 0)):
        # A short leading panel tapered into the original roof skin, not a slab through the header.
        b.block(0, -167, -8, 958, 554, 18, 60, col, CLOTH, k=4)
        deep = {
            "compact": 43,
            "sedan": 43,
            "taxi": 46,
            "apex": 65,
            "veloce": 66,
            "suv": 49,
            "pickup": 73,
            "ridgeback": 17,
            "monarch": 18,
            "van": 99,
        }[n]
        b.block(0, -215, -deep / 2, 900, 402, deep, 54, col, CLOTH, k=3)
        b.block(0, -300, -deep / 2, 516, 201, deep + 19, 30, col, CLOTH, k=2)
        b.block(0, -49, 5, 191, 236, 27, 32, black, HIDE, k=3)
        for s in (-1, 1):
            b.block(s * 47, -4, 19, 61, 86, 12, 14, 0xFFE6BA, LED, k=2)
            button(b, s * 46, -83, 23, 45, 27, grey)
            b.block(s * 300, -4, 11, 373, 178, 29, 30, mix(col, black, 0.17), CLOTH, k=3, b=9)
            b.frame(s * 300, -5, 25, 352, 158, 19, 2.5, mix(col, white, 0.17), CLOTH, k=2)
            b.block(s * 301, 5, 27, 187, 98, 9, 11, rubber, k=2)
            b.box(s * 301, 39, 33, 89, 4, 2, steel)
            b.pipe(
                [(s * 471, -411, -14), (s * 471, -380, 38), (s * 471, -202, 38), (s * 471, -173, -14)],
                13,
                grey,
                k=9,
            )


def cabin(b, n, d):
    for i, s in enumerate(d["seats"]):
        chair(b, n, s, i)
    if len(d["seats"]) == 4:
        s = d["seats"][2]
        z = s["back"] * 1000
        top = s["top"] * 1000
        b.group("06 • Upholstery  /  Rear divider")
        with b.local((0, top - 83, z + 143), (0, 1, 0)):
            b.block(0, 0, 0, 399, 404, 153, 62, mix(config[n][2], black, 0.64), HIDE, k=3, b=33)
            b.frame(0, 0, 77, 331, 333, 34, 1.6, grey, THREAD, k=2)
        b.block(0, top + 212, z - 117, 406, 475, 132, 40, black, HIDE)
        b.block(0, top + 202, z - 42, 222, 369, 51, 41, config[n][2], HIDE, k=3, b=19)
        b.frame(0, top + 202, z - 16, 185, 332, 26, 1.6, mix(config[n][2], config[n][3], 0.44), THREAD, k=3)
        b.block(0, top + 354, z - 13, 104, 19, 24, 7, satin, k=2)
    if n in ("monarch", "ridgeback"):
        b.group("07 • Driver  /  Insulated toe board and glove compartment")
        b.block(0, 803, 1109, 1498, 696, 80, 72, black, SOFT, k=3)
        with b.local((-413, 893, 841), (0, 0.12, -1)):
            b.block(0, -11, -49, 450, 241, 148, 51, rubber, HIDE, k=3, b=31)
            b.frame(0, -12, 26, 392, 172, 19, 4, dark, k=3)
            b.block(0, 41, 30, 119, 19, 11, 8, satin, ALLOY, k=2)
        for side in (-1, 1):
            b.block(side * 704, 784, 958, 169, 604, 325, 59, black, SOFT, k=2)
    steering(b, n, d["seats"][0])
    if n in doors:
        for side in (-1, 1):
            for rear in (False, True):
                door(b, n, side, rear)
    cockpit(b, n, d)
    headliner(b, n, d)


def finish_cabin(b, n, data):
    """Attach the mirror stem to the header, with individual footwell mats and pedals."""
    name, family, hide, thread, _ = config[n]
    if n != "bus":
        y, z, width, stem = {
            "compact": (1260, 277, 238, 1391),
            "taxi": (1153, 326, 238, 1263),
            "sedan": (1196, 304, 242, 1321),
            "apex": (1126, 255, 207, 1192),
            "veloce": (1101, 287, 216, 1151),
            "suv": (1474, 410, 244, 1650),
            "pickup": (1639, 760, 244, 1771),
            "ridgeback": (1666, 508, 238, 1764),
            "monarch": (1691, 590, 238, 1790),
            "van": (1833, 1260, 346, 1950),
        }[n]
        b.group("10 • Ceiling  /  Pivot foot and glare switch")
        b.pipe([(0, y + 11, z + 12), (0, y + 37, z + 18), (0, stem - 17, z - 68)], 9.5, black, k=10)
        b.block(0, stem - 30, z - 66, 68, 42, 58, 15, black, k=2)
        with b.local((0, y - 36, z - 8), (0, 0, -1)):
            b.block(0, -4, 0, 92, 17, 24, 7, rubber, k=3)
            b.disc(28, -5, 13, 2.6, 3, 0x77CDAD, LED, k=8)
            b.box(0, -4, 13, 19, 4, 2, satin)
    b.group("07 • Driver  /  Heel pads, sill mats and seat track covers")
    for s in data["seats"]:
        if s["row"]:
            continue
        x, z, y = [s[k] * 1000 for k in ("x", "front", "floor")]
        with b.local((x, y + 6, z + 302), (0, 1, 0)):
            b.block(0, 0, -4, 357, 505, 13, 37, 0x1D222B, CLOTH, k=3)
            b.frame(0, 0, 3, 344, 490, 33, 2.9, mix(grey, thread, 0.477), HIDE, k=3)
            b.block(0, 50, 4, 265, 236, 6, 26, black, k=3)
            for i in range(-5, 6):
                b.box(0, 50 + i * 19, 8, 228, 6, 3, grey)
            b.text(name, 0, -133, 4, 18, satin, CLOTH, maxw=228)
    if n in ("compact", "taxi", "veloce"):
        w = data["seats"][0]["wheel"]
        for x, wide in ((-62, 61), (66, 103)):
            with b.local(
                (w["x"] * 1000 + x, data["seats"][0]["floor"] * 1000 + 117, w["z"] * 1000 + 304), (0, 0.33, -1)
            ):
                b.block(0, 0, -28, wide, 122, 61, 12, dark, k=2)
                b.block(0, 0, 4, wide - 7, 115, 7, 9, satin if n == "veloce" else grey, k=2)
                for i in range(-3, 4):
                    b.box(0, 14 * i, 9, wide * 0.632, 7, 3, black)
