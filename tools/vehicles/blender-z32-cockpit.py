# My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
"""Offline in Blender 5.3.1, starting from the Z32-Cabin-Studio.blend review master.
The new assemblies use mm in car-local coordinates (Blender X, Y aft, Z up).
Run with -b <studio.blend> --python-exit-code 1 -P this_file.py -- <output-directory>.
No external meshes, shader downloads, photo textures or image sampling.
"""

import bpy, bmesh, numpy as np, json, os, struct, sys, zlib
from pathlib import Path
from collections import defaultdict
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
from functools import lru_cache
from math import sin, cos, exp, sqrt, radians, tau, pi, copysign

B, C, S = bpy.data, bpy.context, bpy.context.scene
D = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
D.mkdir(exist_ok=True, parents=True)
assert B.objects.get("CZ32") and B.objects.get("Cabin • Twin Turbo • gauge faces")
assert Path(bpy.data.filepath).resolve() != D / "Z32-T-Roof.blend"
M = {m.name[6:]: m for m in B.materials if m.name.startswith("MVW • ")}
trims = B.collections.new("04c   Cockpit • moulded controls")
S.collection.children.link(trims)
# Work in a copy. Retain the outer skin, door/seat parents, wheel and console mounts.
for o in list(B.objects):
    if o.name in (
        "Trace • Dashboard",
        "Relief • Dashboard",
        "Trace • Steering",
        "Cabin • Transmission tunnel",
        "Relief • Steering",
        "Trace • Instruments",
        "Cabin • Twin Turbo • gauge faces",
        "Cabin • Automatic climate • wipers",
        "Cabin • Lighting • cruise control",
        "Cabin • Vent fascia",
        "Cabin • Bose cassette deck and clock",
    ) or (o.name.startswith(("Cabin • LH • ", "Cabin • RH • ")) and o.parent.name.startswith("Door.")):
        mesh = o.data
        B.objects.remove(o, do_unlink=True)
        if not mesh.users:
            B.meshes.remove(mesh)


@lru_cache(None)
def tree(n):
    p = []
    fs = []
    for name in n.split("|"):
        for ob in B.objects[name].children:
            if ob.type != "MESH" or not ob.name.startswith("Trace"):
                continue
            a = len(p)
            p.extend([ob.matrix_world @ v.co * 1000 for v in ob.data.vertices])
            fs.extend([[a + j for j in g.vertices] for g in ob.data.polygons])
    return BVHTree.FromPolygons(p, fs)


C.view_layer.update()


def tool(names, axis, start, side, lim=600):
    obj = tree(names)
    direct = V([side if j == axis else 0.0 for j in range(3)])

    @lru_cache(100000)
    def shoot(u, v):
        o = V(((start, u, v), (u, start, v), (u, v, start))[axis])
        p = obj.ray_cast(o, direct, lim)[0]
        if p is None:
            p = obj.find_nearest(o + direct * (lim * 0.37))[0]
        return p

    def project(u, v, d):
        return shoot(float(u), float(v)) - d * direct

    return project


data = defaultdict(lambda: [[], [], [], []])


def emit(mat, verts, fs, smooth=False):
    pts, faces, colors, sm = data[a0]
    shift = len(pts)
    pts.extend(verts)
    faces.extend(tuple(i + shift for i in f) for f in fs)
    colors.extend([mat] * len(fs))
    sm.extend([smooth] * len(fs))


def grid(mat, rows, loop=False, smooth=True, caps=False):
    h = len(rows)
    w = len(rows[0])
    fs = []
    for j in range(h - 1):
        for i in range(w if loop else w - 1):
            a = i + j * w
            b = (i + 1) % w + j * w
            fs.append((a, b, b + w, a + w))
    if caps:
        fs.extend([list(reversed(range(w))), list(range((h - 1) * w, h * w))])
    emit(mat, [p for row in rows for p in row], fs, smooth)


def path(mat, coords, r=0.7, k=6, closed=False):
    coords = list(map(V, coords))
    if len(coords) < 2:
        return
    rows = []
    u = None
    for i, p in enumerate(coords):
        prev = coords[i - 1] if i or closed else p
        nx = coords[(i + 1) % len(coords)] if i + 1 < len(coords) or closed else p
        ax = (nx - prev).normalized()
        if ax.length < 0.05:
            ax = V((0, 1, 0))
        if u is None:
            u = ax.orthogonal().normalized()
        v = ax.cross(u).normalized()
        u = v.cross(ax).normalized()
        rows.append([p + r * cos(a) * u + r * sin(a) * v for a in (tau * j / k for j in range(k))])
    if closed:
        rows.append(rows[0])
    grid(mat, rows, True, True, not closed)


def rule(m, f, x, y, u, v, d=2, r=0.8, n=1):
    path(m, [f(x + (u - x) * t, y + (v - y) * t, d) for t in np.linspace(0, 1, n + 1)], r)


def plate(m, f, x, y, w, h, d=2, r=3, height=1, nu=1, nv=1):
    r = min(w * 0.499, h * 0.499, r)
    a = w * 0.5
    b = h * 0.5
    # Rounded face; interior rows follow curved mounting surfaces.
    vv = np.unique(
        np.r_[-b, -b + 0.19 * r, -b + 0.48 * r, np.linspace(-b + r, b - r, nv + 1), b - 0.48 * r, b - 0.19 * r, b]
    )
    rows = []
    for v in vv:
        t = max(0, abs(v) - b + r)
        u = a - r + sqrt(max(0, r * r - t * t))
        rows.append([f(x + j, y + v, d) for j in np.linspace(-u, u, nu + 1)])
    grid(m, rows)
    if height > 0:
        boundary = rows[0][:-1] + [row[-1] for row in rows[:-1]] + rows[-1][:0:-1] + [row[0] for row in rows[:0:-1]]
        delta = V(f(x, y, d - height)) - V(f(x, y, d))
        grid(m, [[V(p) + delta for p in boundary], boundary], True)


def coin(m, f, x, y, r, d, h=1, k=32):
    ring = lambda t, z: [f(x + t * cos(a * tau / k), y + t * sin(a * tau / k), z) for a in range(k)]
    grid(m, [ring(r, d - h), ring(r, d - 0.33 * h), ring(r - 0.12 * h, d)], True)
    emit(m, ring(r - 0.12 * h, d), [tuple(range(k))])


def bezel(m, f, x, y, r, d, r0=0.8, k=50):
    path(m, [f(x + r * cos(i * tau / k), y + r * sin(i * tau / k), d) for i in range(k)], r0, 7, True)


# Use a single temporary vector typesetter and bake only the geometry of its outlines.
cv = B.curves.new("Print tool", "FONT")
ft = B.objects.new("Print tool", cv)
trims.objects.link(ft)
cv.align_x = "CENTER"
cv.align_y = "CENTER"
cv.resolution_u = 4
cv.fill_mode = "BOTH"


@lru_cache(None)
def stencil(s):
    cv.body = s
    C.view_layer.update()
    o = ft.evaluated_get(C.evaluated_depsgraph_get())
    me = o.to_mesh()
    pts = np.array([tuple(p.co) for p in me.vertices])[:, :2]
    fs = [tuple(f.vertices) for f in me.polygons]
    pts = (pts - (pts.max(0) + pts.min(0)) / 2) / np.maximum(np.ptp(pts, axis=0), 0.0001)
    o.to_mesh_clear()
    return pts.tolist(), fs


def text(m, f, s, x, y, w, h, d, sl=0):
    a, b = stencil(s)
    emit(m, [f(x + u * w + v * sl, y + v * h, d) for u, v in a], b)


names = {}


def group(parent, n):
    global a0
    a0 = n
    names[n] = parent


def rt(a, n=0.5):
    return copysign(abs(a) ** n, a)


def cubic(vals, t):
    i = max(0, min(len(vals) - 2, int(t)))
    a = t - i
    p, q, r, s = [np.array(vals[min(len(vals) - 1, max(0, k))], float) for k in [i - 1, i, i + 1, i + 2]]
    return (2 * q + (r - p) * a + (2 * p - 5 * q + 4 * r - s) * a**2 + (3 * (q - r) + s - p) * a**3) * 0.5


def series(vals, n=3):
    return [tuple(cubic(vals, j / n)) for j in range((len(vals) - 1) * n + 1)]


def curve(m, pts, r=0.7, k=6, n=3):
    path(m, series(pts, n), r, k)


def ring(pts, mat, r=0.7, k=5):
    path(mat, pts, r, k, True)


def seam(pts, r=0.68, shade="Thread", k=5):
    path(shade, pts, r, k)


def dashes(pts, m="Thread", r=0.43, pitch=6.25, ratio=0.68):
    # Continuous arc lengths avoid clumping on a bent seam.
    pts = np.asarray(pts, float)
    ll = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]

    def pos(q):
        return V(tuple(float(np.interp(q, ll, coord)) for coord in pts.T))

    for i in np.arange(0.4, ll[-1] - 0.1, pitch):
        p = pos(i)
        q = pos(min(ll[-1], i + pitch * ratio))
        axis = (q - p).normalized()
        if (q - p).length < 0.12:
            continue
        u = axis.orthogonal().normalized() * r
        v = axis.cross(u)
        emit(
            m,
            [p + u, p + v, p - u, p - v, q + u, q + v, q - u, q - v],
            [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)],
            True,
        )


def roundrect(w, h, r, n=4):
    r = max(0.01, min(w * 0.499, h * 0.499, r))
    a = w / 2 - r
    b = h / 2 - r
    return [
        (u * a + r * cos(t), v * b + r * sin(t))
        for j, (u, v) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)])
        for t in np.linspace(j * pi / 2, (j + 1) * pi / 2, n + 1)
    ]


def outline(m, f, x, y, w, h, d, r=3, rad=0.8, k=5):
    ring([f(x + i, y + j, d) for i, j in roundrect(w, h, r, 5)], m, rad, k)


def box(m, f, x, y, w, h, d, r=3, b=4, e=1.3, n=4):
    # moulded switch / padded surround with a rolled front edge
    e = min(e, 0.45 * b, 0.18 * w, 0.18 * h)
    r = min(r, w * 0.496, h * 0.496)

    def layer(z, t):
        return [V(f(x + i, y + j, z)) for i, j in roundrect(w - 2 * t, h - 2 * t, max(0.1, r - t), n)]

    rows = [
        layer(d - b, e * 0.25),
        layer(d - b + e, 0),
        layer(d - e, 0),
        layer(d - 0.28 * e, e * 0.29),
        layer(d, e),
        layer(d + 0.03 * e, e * 1.3),
    ]
    grid(m, rows, True, True, True)


def flange(m, f, x, y, r, d, h=4, seg=24, k=0.58):
    k = min(k, h * 0.35, r * 0.23)
    grid(
        m,
        [
            [f(x + rr * cos(a), y + rr * sin(a), q) for a in np.arange(seg) * tau / seg]
            for q, rr in [
                (d - h, r - k),
                (d - h + k, r),
                (d - k, r),
                (d - 0.2 * k, r - 0.28 * k),
                (d, r - k),
                (d, r - 1.3 * k),
            ]
        ],
        True,
        True,
        True,
    )


def revolve(m, f, ds, k=32):
    grid(m, [[f(r * cos(t), r * sin(t), d) for t in np.arange(k) * tau / k] for d, r in ds], True, True, True)


def curved_body(m, profiles, fn, n=36, slices=3):
    rows = series(profiles, slices)
    grid(m, [[fn(row, t * tau / n) for t in range(n)] for row in rows], True, True, True)


def logoZ(m, f, x, y, w, h, d):
    for a, b, c, j in [
        (-0.5, 0.48, 0.48, 0.48),
        (0.48, 0.48, -0.46, -0.48),
        (-0.46, -0.48, 0.50, -0.48),
        (-0.4, 0.01, 0.4, 0.01),
    ]:
        rule(m, f, x + a * w, y + b * h, x + c * w, y + j * h, d, max(0.3, w * 0.054))


# Recesses, deflectors, buttons and printed symbols from the 1992 LHD controls
def stroke(m, f, seq, d, r=0.44, closed=False):
    path(m, [f(x, y, d) for x, y in seq], r, 5, closed)


def pointer(f, x, z, sign, d, m="Ink", size=3):
    stroke(
        m,
        f,
        [(x - size, z - sign * size * 0.54), (x, z + sign * size * 0.67), (x + size, z - sign * size * 0.54)],
        d,
        0.389,
    )


def blip(f, x, z, d, m="Ink", r=0.62):
    coin(m, f, x, z, r, d, 0.24, 10)


def flute(f, x, z, w, h, d):
    box("Recess", f, x, z, w, h, d, 3, 3, 0.85, 2)
    box("Charcoal satin", f, x, z, w - 1.2, h - 1.5, d + 2, 2, 3, 0.9, 3)
    along = w > h
    for a in np.linspace(-max(w, h) * 0.4, max(w, h) * 0.4, int(max(w, h) * 0.54)):
        k = 1.44
        if along:
            rule("Moulding", f, x + a, z - k, x + a, z + k, d + 2.32, 0.4)
        else:
            rule("Moulding", f, x - k, z + a, x + k, z + a, d + 2.32, 0.4)


def stack(x, z, d):
    return (-x * (1 + 0.00042 * (z - 670)), -111 - 0.972 * (z - 554) + 0.00014 * x * x + d, z)


# The dash end must stop ahead of the door. It is not the vent housing.
# Cut only the old upright portion of the transmission tunnel. The production
# switch panel and gaiter stay on their existing hard points.
tunnel = B.objects["Trace • Console"]
bm = bmesh.new()
bm.from_mesh(tunnel.data)
bmesh.ops.bisect_plane(
    bm,
    geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
    plane_co=V((0, 0, 0.562)) - tunnel.matrix_world.translation,
    plane_no=V((0, 0, 1)),
    clear_outer=True,
)
bm.to_mesh(tunnel.data)
bm.free()
tunnel.data.update()


def sat(x):
    return min(1.0, max(0.0, x))


def ease(x):
    v = sat(x)
    return v * v * (3 - 2 * v)


def bead(m, f, rings, n=6):
    # Multi-step lip swept around a radiused opening.
    grid(m, [[f(x, y, z) for x, y in roundrect(w, h, r, n)] for w, h, r, z in rings], True)


group("Dashboard", "Dash • wraparound crash pad")


# Sweep a crowned instrument panel across the firewall. End stations retreat
# into the hinge pockets. A shallow scallop receives the centre fascia.
def dashpoint(u, row):
    y, z, w = row
    # The crown rolls over its own side edge, into the door shut line.
    x = (w + ease((y + 670) / 235) * (46 - 18 * ease((691 - z) / 79))) * u
    q = abs(u)
    dz = -(q**2) * (12 - 7 * ease((z - 810) / 55)) - 11 * q**18 - 6 * q**44
    dy = (86 * ease((-y - 480) / 220) - 15 * ease((y + 530) / 170)) * q**2
    dy -= 14 * q**24
    dy -= 35 * exp(-((x / 123) ** 6)) * ease((y + 498) / 169) * ease((z - 671) / 105)
    return (x, y + dy, z + dz)


stations = [
    (-749, 572, 711),
    (-735, 791, 712),
    (-693, 838, 711),
    (-625, 851, 699),
    (-583, 850, 687),
    (-527, 847, 674),
    (-467, 841, 658),
    (-412, 834, 642),
    (-369, 824, 630),
    (-335, 810, 620),
    (-309, 791, 609),
    (-292, 766, 604),
    (-282, 737, 599),
    (-277, 707, 594),
    (-277, 687, 591),
    (-283, 673, 589),
    (-297, 653, 585),
    (-305, 609, 585),
    (-334, 526, 588),
    (-398, 461, 602),
    (-643, 432, 663),
    (-742, 507, 704),
]
grid(
    "Dash grain",
    [[dashpoint(u, row) for row in series(stations, 3)] for u in np.linspace(-1, 1, 61)],
    True,
    True,
    True,
)
group("Console", "Stack • rolled side returns")
for side in (-1, 1):

    def cheek(row, t):
        y, z, w, r, h = row
        return (side * (w + rt(cos(t), 0.72) * r), y - 49 + rt(sin(t), 0.68) * h, z)

    curved_body(
        "Dash grain",
        [
            (-105, 501, 98, 17, 64),
            (-101, 548, 99, 18, 59),
            (-134, 585, 103, 19, 55),
            (-206, 660, 110, 22, 54),
            (-275, 731, 113, 22, 52),
            (-321, 773, 111, 22, 48),
            (-353, 800, 97, 20, 44),
            (-386, 810, 78, 13, 18),
        ],
        cheek,
        18,
        3,
    )


def surround(x, y, d):
    return stack(x, 672 + y, d - 0.00009 * x * x)


bead(
    "Dash grain",
    surround,
    [
        (266, 279, 49, -108),
        (254, 269, 42, -58),
        (236, 260, 34, -19),
        (226, 254, 31, -7),
        (217, 247, 28, -2),
        (208, 241, 24, -4),
        (201, 232, 18, -12),
    ],
    8,
)

group("Dashboard", "Dash • demister slots and side diffusers")
pad = data["Dash • wraparound crash pad"]
dashTree = BVHTree.FromPolygons(pad[0], pad[1])


@lru_cache(None)
def padtop(x, y):
    return dashTree.ray_cast((x, y, 930), (0, 0, -1), 193)[0].z


def demist(x, y, d):
    v = y - 563 + 0.000073 * x * x
    return (x, v, padtop(x, v) + d - 1.3)


for side in (-1, 1):

    def wind(x, z, d):
        return demist(side * (204 + x), z, d)

    plate("Poly", wind, 0, 0, 384, 30, 3, 13, 9, 12, 2)
    plate("Recess", wind, 0, 0, 377, 23, 3.45, 10, 4, 12, 2)
    for j in (-5, 5):
        rule("Moulding", wind, -184, j, 184, j, 4.7, 1.83, 10)
    for j in range(-162, 175, 54):
        rule("Graphite", wind, j, -11, j, 11, 4.22, 1.12)

    def endgrille(x, y, d):
        return demist(side * (552 + x + 0.22 * y), y + 87 + 0.48 * x, d - 0.7)

    plate("Moulding", endgrille, 0, 0, 43, 87, 3, 20, 9, 5, 7)
    plate("Recess", endgrille, 0, 0, 37, 81, 3.6, 18, 6, 6, 7)
    for j in range(-28, 31, 10):
        w = 16 - 0.006 * j * j
        rule("Graphite", endgrille, -w, j, w, j, 5.1, 2, 3)

group("Dashboard", "Glovebox • rolled lid and recessed lock")


def glove(u, h, d):
    x = -357 - u * (1 - 0.00043 * max(0, -h))
    return (x, -274 - 0.00062 * h * h + 0.000091 * (x + 310) ** 2 + d, 584 + h - 0.000074 * (x + 319) ** 2)


plate("Seals", glove, 0, 0, 453, 188, 11, 31, 50, 22, 14)
bead("Moulding", glove, [(444, 180, 31, 6), (443, 179, 30, 15), (439, 175, 28, 19), (429, 166, 25, 20)], 9)
plate("Moulding", glove, 0, 0, 430, 167, 20.2, 25, 5, 18, 9)
rule("Edge", glove, -204, 80, 204, 80, 19.5, 1.25, 18)
box("Edge", glove, -76, 29, 113, 31, 22, 8, 9, 1.8)
box("Recess", glove, -76, 29, 105, 23, 23, 6, 6)
box("Graphite", glove, -83, 34, 75, 12, 27, 4, 7, 1.8)
flange("Roller", glove, -36, 28, 7.1, 25, 6, 18)
rule("Seals", glove, -39, 28, -33, 28, 25.34, 0.84)
group("Dashboard", "Dash • knee bolster")


def bolster(x, v, d):
    return (358 + x, -275 - 0.00054 * v * v - 0.00024 * x * x + d, 590 + v)


plate("Moulding", bolster, 0, 0, 445, 193, 16, 43, 51, 16, 13)
plate("Edge", bolster, 0, 22, 402, 8, 17, 3, 8, 16, 1)

# A-pillars meet the actual boundary of the raked screen. Two returned
# edges capture the rubber weatherseal and leave the glass itself visible.
# Station values are (Y aft, screen half-width, screen height, width factor).
postrows = series(
    [
        (-626, 733, 842, 1.12),
        (-570, 721, 870, 1.1),
        (-480, 695, 920, 1.04),
        (-380, 665, 975, 1.02),
        (-270, 633, 1035, 1),
        (-130, 591, 1103, 0.98),
        (-20, 557, 1150, 0.94),
        (52, 535, 1177, 0.92),
        (97, 519, 1190, 1.05),
        (142, 518, 1195, 1.08),
    ],
    4,
)
for sign, tag in ((1, "LH"), (-1, "RH")):
    group("Dashboard", tag + " • A-pillar and glass seals")

    def post(row, u, h):
        y, x, z, t = row
        b = ease((y + 518) / 180)
        width = 1.0 - 0.56 * ease((-y - 340) / 237)
        # Let the soft face flare down to the cowl in one piece instead
        # of fitting a second cap on top of the glass surround.
        flare = ease((y + 600) / 200) * ease((-y - 224) / 144)
        low = ease((-h - 8) / 55)
        return (
            sign * (x + u * t * width - 30 * b + flare * (0.18 * u - 5)),
            y,
            z + h * t - 7 * b - 75 * flare * low,
        )

    section = [
        (-9, -22),
        (-9, -16),
        (-5, -11),
        (3, -10),
        (13, -12),
        (34, -26),
        (57, -44),
        (63, -56),
        (58, -68),
        (50, -73),
        (35, -76),
        (21, -71),
        (5, -61),
        (-5, -52),
        (-11, -41),
        (-12, -30),
    ]
    grid("Graphite", [[post(row, x, z) for x, z in section] for row in postrows], True, True, True)
    # Continuous outer reveal, convex rubber lip, inner piping and shell joint.
    grid(
        "Rubber trim",
        [
            [
                post(row, x, z)
                for x, z in [
                    (0, -5),
                    (0, -1),
                    (10, -4),
                    (41, -29),
                    (68, -50),
                    (69, -62),
                    (60, -67),
                    (18, -32),
                    (4, -17),
                ]
            ]
            for row in postrows
        ],
        True,
        True,
        True,
    )
    for m, u, h, r in [
        ("Seals", -6, -9, 6.1),
        ("Rubber trim", -10, -17, 3.4),
        ("Piping", -8, -48, 1.13),
        ("Edge", 46, -76, 5.3),
        ("Moulding", 53, -72, 3.9),
    ]:
        path(m, [post(row, u, h) for row in postrows], r, 8)
    for i in [14, len(postrows) - 5]:
        ring([post(postrows[i], x, z) for x, z in section], "Poly", 1.18)
    # Rubber rear return against the side glass, behind the padded face.
    grid(
        "Seals",
        [
            [
                post(row, x, z)
                for x, z in [
                    (23, -11),
                    (52, -20),
                    (93, -35),
                    (108, -45),
                    (110, -52),
                    (105, -60),
                    (84, -66),
                    (55, -65),
                    (28, -55),
                ]
            ]
            for row in postrows
        ],
        True,
        True,
        True,
    )
    # Close the triangular return above the mirror mount.
    grid(
        "Moulding",
        [
            [(sign * (x + w * rt(cos(t), 0.64)), y, z + h * rt(sin(t), 0.74)) for t in np.arange(12) * tau / 12]
            for y, x, z, w, h in series(
                [
                    (-566, 705, 826, 22, 16),
                    (-486, 712, 838, 32, 44),
                    (-402, 705, 856, 31, 52),
                    (-343, 696, 881, 34, 59),
                    (-290, 689, 934, 31, 37),
                    (-243, 673, 980, 22, 22),
                    (-194, 657, 1016, 15, 14),
                    (-145, 639, 1046, 14, 13),
                ],
                3,
            )
        ],
        True,
        True,
        True,
    )
    # Hinge pocket: the panel turns down out of sight forward of the grille.
    # The long edge follows the return of the crash pad without covering its crown.
    grid(
        "Moulding",
        [
            [
                (sign * x, y, z)
                for x, y, z in [
                    (x0, y - 34, h - 34),
                    (x0, y, h),
                    (x1, y + 14, h - 5),
                    (x1 + 20, y + 27, h - 39),
                    (x1 + 18, y - 16, h - 65),
                ]
            ]
            for y, x0, x1, h in series(
                [
                    (-593, 683, 726, 823),
                    (-494, 667, 739, 839),
                    (-416, 659, 728, 826),
                    (-359, 647, 708, 811),
                    (-325, 632, 689, 790),
                    (-298, 617, 671, 757),
                    (-281, 606, 651, 716),
                    (-275, 597, 647, 665),
                    (-302, 590, 650, 599),
                    (-366, 593, 652, 496),
                    (-432, 604, 681, 406),
                ],
                3,
            )
        ],
        True,
        True,
        True,
    )
    # Compression strip running down the hinge jamb.
    curve(
        "Seals",
        [
            (sign * x, y, z)
            for x, y, z in [
                (688, -535, 849),
                (678, -461, 833),
                (667, -368, 799),
                (653, -310, 756),
                (645, -287, 701),
                (637, -277, 650),
                (640, -304, 562),
            ]
        ],
        5.3,
        7,
        4,
    )

    # Close the lower windshield reveal without projecting beyond the glass.
    cowl = [
        (371, -682, 856),
        (443, -661, 856),
        (518, -636, 857),
        (591, -621, 854),
        (625, -613, 850),
        (660, -596, 850),
        (689, -568, 848),
        (714, -549, 841),
    ]
    grid(
        "Poly",
        [
            [
                (sign * x, y + dy, z + dz)
                for dy, dz in [(-14, -46), (-4, -4), (0, 1), (5, 3), (15, 2), (37, -5), (51, -22), (41, -56)]
            ]
            for x, y, z in series(cowl, 4)
        ],
        True,
        True,
        True,
    )
    path("Rubber trim", [(sign * x, y + 8, z + 2) for x, y, z in series(cowl, 4)], 4.2, 7)

group("Console", "Vent fascia")
grid(
    "Moulding",
    [
        [stack(x, z + 672, d) for x, z in roundrect(w, h, r, 8)]
        for d, w, h, r in [
            (-38, 214, 239, 25),
            (-26, 213, 241, 25),
            (-8, 205, 239, 24),
            (1, 200, 236, 22),
            (3.6, 198, 234, 21),
        ]
    ],
    True,
)
box("Edge", stack, 0, 672, 198, 234, 6, 21, 25, 3, 8)
outline("Roller", stack, 0, 672, 193, 229, 6.15, 18, 0.83, 7)
box("Charcoal satin", stack, 0, 672, 191, 228, 8, 16, 12, 3.5, 6)
box("Recess", stack, 0, 769, 169, 12, 10, 6, 5, 2)
for x in range(-70, 78, 17):
    rule("Poly", stack, x, 764, x, 774, 11, 1.05)
for k in [-1, 1]:
    x = 39 * k
    box("Poly", stack, x, 732, 77, 46, 10, 7, 5, 1.6)
    box("Recess", stack, x, 732, 74, 43, 11, 6, 4, 1.5)
    for j in range(-28, 31, 9):
        rule("Moulding", stack, x + j, 714, x + j, 751, 11.8, 0.81)
    for z in range(716, 749, 6):
        box("Moulding", stack, x, z, 71, 2.5, 16, 1.11, 8, 0.71, 3)
        rule("Roller", stack, x - 34, z + 0.25, x + 34, z + 0.25, 16.4, 0.39, 3)
    flute(stack, 84 * k, 732, 6.5, 21, 11)
    flute(stack, x, 703, 31, 5.8, 10)
group("Console", "Bose cassette deck and clock")
box("Edge", stack, 0, 625, 183, 137, 11, 9, 7, 1.4)
box("Piano", stack, 0, 625, 179, 134, 13, 8, 6, 1.8)
# factory cassette unit, FM display at right
box("Recess", stack, 0, 661, 171, 54, 15, 4, 6)
box("Poly", stack, 0, 660, 162, 47, 17, 2, 6, 0.58)
box("Piano", stack, 0, 682, 162, 3, 20, 1.3, 4, 0.7)
box("Recess", stack, -8, 672, 70, 11, 18, 1, 3)
box("Button", stack, -8, 672, 67, 9, 19, 1, 4)
text("Ink", stack, "BOSE", -8, 671, 24, 4.7, 19.8, 2.6)
text("Letter", stack, "AUTO  METAL", -5, 678, 24, 1.92, 19.7)
for x, t in [(-47, "EJECT"), (31, "PLAY")]:
    box("Moulding", stack, x, 672, 10, 12, 21, 1, 4, 0.6, 2)
    text("Ink", stack, t, x, 673, 8.7, 2.2, 21.7)
    if x > 0:
        text("Ink", stack, "PROG", x, 669, 8.6, 2, 21.7)
    else:
        pointer(stack, x, 669, 1, 21.6, "Ink", 1.6)
box("Smoked LCD", stack, 58, 661, 40, 39, 19, 2, 4)
text("Segment", stack, "FM1  98.7", 58, 669, 30, 5.1, 19.7)
text("Letter", stack, "FM / AM  STEREO", 58, 646, 33, 2.15, 19.6)
for i, w in enumerate([4, 7, 5, 8, 4, 3, 6, 7]):
    rule("LCD", stack, 45 + i * 3.4, 654, 45 + i * 3.4, 654 + w * 0.72, 19.68, 0.57)
for i, j in enumerate(["SCAN", "REW", "STOP", "FF", "TUNE", "FM/AM", "APS", "DOLBY", "APS", "MEM"]):
    x = -43 + i % 5 * 17.2
    z = 658 - i // 5 * 11.6
    box("Edge", stack, x, z, 17, 11, 19, 1.8, 5, 0.78, 2)
    box("Button", stack, x, z, 16, 10, 21, 1.5, 5, 0.95, 3)
    text("Ink", stack, j, x, z + 0.2, 11.4 if len(j) >= 4 else 7.8, 2.69, 21.65)
    if j in ["REW", "FF", "APS"]:
        text("Letter", stack, str(i), x + 5, z - 3.35, 1.55, 1.6, 21.6)
for x, z, r in [(-65, 670, 8.6), (-72, 648, 4.2), (-59, 648, 4.2)]:
    flange("Edge", stack, x, z, r + 1, 20.3, 3)
    flange("Roller", stack, x, z, r, 25, 6, 24)
    flange("Moulding", stack, x, z, r - 0.8, 26, 2, 22)
    rule("Ink", stack, x, z + 0.5 * r, x, z + 0.85 * r, 26.5, 0.43)
    for a in np.arange(20) * tau / 20:
        path(
            "Charcoal satin",
            [stack(x + (r + 0.03) * cos(a), z + (r + 0.03) * sin(a), d) for d in (21, 24)],
            0.31,
            5,
        )
text("Ink", stack, "BASS     TREB", -65, 656, 21, 2.5, 18.7)
text("Letter", stack, "BAL     FADER", -65, 640, 21, 2.4, 18.7)
text("Letter", stack, "VOL", -57, 678, 7, 2.1, 19.3)
# recessed open DIN pocket with stepped walls and sill
box("Recess", stack, 0, 616, 163, 37, 14.1, 3, 3, 0.6)
for w, d, m in [(157, 14.5, "Poly"), (153, 15.3, "Edge"), (148, 15.91, "Recess")]:
    box(m, stack, 0, 617, w, (w - 128) * 0.56 + 12, d, 2, 1, 0.31)


def pocket(x, y, d):
    return stack(x, y, d)


grid(
    "Edge",
    [
        [pocket(u, 616 + v, d) for u, v in roundrect(w, h, 2.7)]
        for w, h, d in [(142, 24, 16.2), (148, 26, 19.1), (156, 32, 26.2)]
    ],
    True,
)
outline("Poly", stack, 0, 616, 157, 33, 26.4, 2.1, 1.8, 6)
box("Moulding", stack, 0, 636, 165, 3, 26, 1, 13, 0.68)
box("Poly", stack, 0, 598, 165, 4, 26, 1, 13, 0.7)
for i in [1, -1]:
    box("Poly", stack, 81 * i, 617, 5, 39, 26, 1, 13, 0.7)
box("Recess", stack, -28, 578, 77, 20, 15, 5, 4)
box("Smoked LCD", stack, -28, 578, 73, 16, 16, 4, 3)
text("Segment", stack, "9:32", -28, 578, 25, 7, 17)
for i, z in enumerate([574, 582]):
    box("Poly", stack, -59, z, 7, 5, 19, 2, 4, 0.62)
    text("Ink", stack, "MH"[i], -52, z, 2.7, 2.37, 17)
box("Button", stack, 4, 578, 6, 10, 18, 1.2, 4)
text("Ink", stack, "RESET", -6, 575, 9.4, 2.4, 17)


# Z32 satellites. Left side for lamps + cruise; right for auto climate + wipers.
def podmake(s):
    group("Dashboard", "Automatic climate • wipers" if s < 0 else "Lighting • cruise control")

    # A tapered satellite, not a cuboid. The outboard shoulder curls into
    # the dash as it rises, while the inboard edge follows the gauges.
    def pod(x, z, d):
        t = sat((z - 751) / 104)
        u = x * (1 - 0.245 * t * t) + s * (10 * t * t + 3.8 * t)
        h = z + ease((z - 799) / 60) * (6.3 - 0.006 * x * x + 0.082 * s * x)
        return (
            356 + s * (202 - 0.061 * (z - 769)) - u,
            -139 - 0.276 * (z - 773) - 0.00084 * (z - 781) ** 2 - 0.177 * s * x - 0.0023 * x * x + d,
            h,
        )

    def key(x, y, w, h, d=14, m="Button"):
        # Follow the curved faceplate all the way across the switch.
        def local(a, b, depth):
            return pod(x + a, y + b, depth)

        rr = min(5.0, h * 0.32)
        bead("Edge", local, [(w, h, rr, d - 8), (w, h, rr, d - 2.4), (w - 0.8, h - 0.8, rr - 0.3, d - 2.1)], 4)
        bead(
            m,
            local,
            [
                (w - 1.4, h - 1.4, rr - 0.6, d - 3.9),
                (w - 1.6, h - 1.6, rr - 0.6, d - 1.5),
                (w - 2.8, h - 2.8, rr - 0.9, d - 0.39),
                (w - 4, h - 4, rr - 1.5, d),
            ],
            4,
        )
        plate(m, pod, x, y, w - 3.92, h - 3.92, d, rr - 1.48, 0, 6, 2)

    def tag(t, x, z, w, h, d=15):
        text("Ink", pod, t, x, z, w, h, d)

    def heat(x, z, d, wind=True):
        if wind:
            stroke(
                "Ink",
                pod,
                [(x + i, z + j) for i, j in [(-6, 3), (-3, 4), (0, 4.5), (3, 4), (6, 3), (4, -3), (-4, -3)]],
                d,
                0.45,
                True,
            )
        else:
            outline("Ink", pod, x, z, 12, 8, d, 1, 0.41, 3)
        for i in [-3, 0, 3]:
            stroke(
                "Ink",
                pod,
                [(x + i - u, z + v) for u, v in [(0, -4), (-0.5, -2), (0.48, 0.2), (0, 2)]],
                d + 0.16,
                0.32,
            )
            pointer(pod, x + i, z + 1, 1, d + 0.18, "Ink", 0.75)

    def ridged(x, z, r, w):
        # All three collars share the stalk axis, with individual ribs and end buttons
        def roller(a, b, t):
            return pod(x + s * t, z + a, 25 + b)

        revolve(
            "Poly",
            roller,
            [
                (-w * 0.5 - 1, r - 3),
                (-w * 0.5 + 0.4, r),
                (0.5 * w - 1.7, r),
                (0.5 * w, r - 1.4),
                (0.5 * w + 0.2, r - 2),
            ],
            36,
        )
        for t in np.arange(30) * tau / 30:
            path(
                "Roller", [roller((r + 0.04) * cos(t), (r + 0.04) * sin(t), a * w) for a in [-0.398, 0.35]], 0.56, 5
            )
        path("Letter", [roller(0, r + 0.51, a * w) for a in [-0.37, 0.36]], 0.68, 5)

    def housing(x, z, w, r):
        def sleeve(a, b, t):
            return pod(x + t, z + a, 24 + b)

        revolve("Moulding", sleeve, [(-w * 0.5, r - 3), (-w * 0.5 + 2, r), (w * 0.5 - 2, r), (w * 0.5, r - 3)], 28)

    # Return the shroud to the instrument hood. Intermediate sections
    # keep a soft shoulder above the rear-window / climate switches.
    def housingShape(row, t):
        d, w, h, rise, roll = row
        x = 0.5 * w * rt(cos(t), 0.28)
        z = 0.5 * h * rt(sin(t), 0.30)
        return pod(x, 774 + z + rise + roll * (1 - (2 * x / w) ** 2) * sat(z / 40), d)

    curved_body(
        "Dash grain",
        [
            (-157, 94, 189, -12, 4),
            (-114, 94, 188, -8, 8),
            (-74, 93, 185, -6, 7),
            (-37, 92, 177, -3, 7),
            (-15, 90, 171, -2, 6),
            (-5, 88, 168, -1, 5),
            (1, 86, 165, -1, 4),
            (4, 81, 161, -1, 4),
            (4.8, 78, 157, -1, 2),
        ],
        housingShape,
        44,
        2,
    )

    def face(x, h, d):
        return pod(x, 775 + h, d)

    bead(
        "Graphite",
        face,
        [(84, 159, 15, -19), (83, 158, 14, 1), (81, 156, 13, 4.5), (79, 154, 12, 5.8), (75, 151, 11, 6)],
        7,
    )
    plate("Poly", face, 0, 0, 76, 151, 6, 11, 14, 8, 11)

    def panel(x, h, d):
        return pod(x, 796 + h, d)

    bead("Charcoal satin", panel, [(75, 106, 11, 4), (75, 106, 11, 7), (73, 104, 10, 8.9), (71, 102, 9, 8.9)], 6)
    plate("Recess", panel, 0, 0, 72, 103, 8.8, 9, 11, 6, 10)
    plate("Moulding", pod, 0, 729, 74, 59, 8, 11, 22, 9, 7)
    box("Moulding", pod, 0, 720, 76, 40, 13.2, 11, 24, 4.5, 7)

    if s < 0:
        # separate hazard button peeking over the A/C pod
        box("Poly", pod, -15, 855, 27, 24, 7, 10, 26, 3)
        flange("Button", pod, -15, 855, 9.6, 10, 6, 28)
        stroke("Button red", pod, [(-15, 860), (-20, 852), (-10, 852)], 10.6, 0.86, True)
        key(-13, 832, 40, 20)
        key(20, 832, 25, 20)
        box("Moulding", pod, -14, 832, 24, 13, 17, 6, 5, 1.8)
        tag("AUTO", -14, 832, 14, 3.9, 17.9)
        heat(20, 832, 15.3)
        key(-12, 799, 43, 39, 13, "Piano")
        box("Smoked LCD", pod, -12, 799, 39, 34, 14.3, 3, 4, 0.81)
        tag("CLIMATE  CONTROL", -12, 811, 31, 2.47, 15)
        text("Segment", pod, "72", -17, 797, 16, 12.8, 15.1)
        tag("SET", -1, 801, 7.2, 2.54, 15.4)
        tag("F", -1, 794, 3, 3.4, 15.4)
        blip(pod, -4, 796, 15.6, "Segment", 0.68)
        key(21, 799, 22, 39, 15, "Poly")
        for k in [1, -1]:
            pointer(pod, 21, 799 + k * 8, k, 16, "Button red" if k == 1 else "Low", 3.4)
            box("Roller", pod, 21, 799 + 14 * k, 11, 2.6, 18, 1, 4, 0.54)
        key(-10, 753, 48, 25, 12, "Poly")
        for j, t in enumerate(["OFF", "ECON", "REC"]):
            x = j * 15.6 - 26
            tag(t, x, 761, 10, 3.1, 13.4)
            flange("Roller", pod, x, 749, 5.63, 15, 5, 20)
            flange("Button", pod, x, 749, 4.62, 18, 5, 20)
            rule("Moulding", pod, x - 3, 749, x + 3, 749, 18.5, 0.55)
        key(24, 753, 16, 35, 14)
        for k in [1, -1]:
            box("Button", pod, 24, 753 + k * 8, 13, 15, 16, 2, 4, 0.96, 2)
        # directional flow / fan pictograms
        blip(pod, 27, 765, 17, "Ink", 1.4)
        stroke("Ink", pod, [(27, 762), (26, 759), (23, 759), (22, 756)], 17, 0.56)
        for t in (761, 763):
            rule("Ink", pod, 19, t, 23, t, 17, 0.38)
        for k in range(4):
            a = k * pi / 2
            blip(pod, 24 + 2.4 * cos(a), 745 + 2.4 * sin(a), 17, "Ink", 1.45)
        # Rear wash lever, front wiper markings & two concentric thumbwheels
        box("Poly", pod, -21, 716, 27, 27, 15.3, 5, 18, 2)
        box("Button", pod, -28, 716, 9, 14, 22, 3, 11, 1.5)
        for j, t in enumerate(["WASH", "ON", "OFF", "MIST"]):
            tag(t, -15, 723 - 4.45 * j, 10 if len(t) > 2 else 6, 2.35, 16)
        housing(5, 716, 18, 14.6)
        ridged(23, 716, 15.4, 17.5)
        ridged(37, 716, 10.4, 11.1)
        tag("OFF", 5, 707, 8, 2.6, 37)
        for z, w in zip([712, 716, 720], [5, 8, 11]):
            rule("Ink", pod, 5 - w / 2, z, 5 + w / 2, z, 39.25, 0.46)
        stroke("Ink", pod, [(1, 725), (3, 728), (7, 728), (9, 725), (5, 723)], 37.4, 0.4, True)
    else:
        key(2, 832, 59, 21, 14)
        box("Moulding", pod, 5, 832, 24, 14, 17, 6, 5, 2)
        heat(5, 832, 18, False)
        key(0, 808, 63, 23, 13)
        tag("CRUISE CONT", 5, 813, 27, 3.32, 14)
        for j, t in enumerate(["ON", "OFF"]):
            x = j * 23 - 6
            box("Moulding", pod, x, 804, 17, 7.4, 17, 3.5, 5, 1.44)
            tag(t, x, 804, 6.5 if j == 0 else 9, 2.84, 17.72)
        key(-1, 785, 65, 20, 14)
        box("Moulding", pod, 3, 785, 23, 12, 17, 6, 5, 1.75)
        stroke("Ink", pod, [(2, 782), (5, 781), (8, 783), (8, 787), (5, 789), (2, 788)], 18, 0.49, True)
        for z in [782, 785, 788]:
            rule("Ink", pod, -4, z - 0.9, 1, z, 18, 0.46)
        rule("Ink", pod, -2, 781, -2, 789, 18, 0.51)
        key(6, 756, 40, 15, 13, "Poly")
        for j in [-1, 1]:
            flange("Button", pod, 6 + j * 13, 756, 4.8, 16, 5, 18)
            pointer(pod, 6 + j * 13, 756, -j, 16.75, "Ink", 2.55)
        bezel("Ink", pod, 6, 757, 2.6, 14.2, 0.42, 14)
        rule("Ink", pod, 5, 753, 7, 753, 14.4, 0.53)
        housing(-10, 721, 18, 15.46)
        ridged(-28, 721, 16, 19)
        tag("OFF", -10, 713, 8, 2.8, 38.09)
        for z in [720, 726]:
            stroke("Ink", pod, [(-13, z - 2), (-10, z - 2), (-9, z), (-10, z + 2), (-13, z + 2)], 39.35, 0.36, True)
            for i in [-1, 1]:
                rule("Ink", pod, -8, z + i, -5, z + i - 0.7, 39.48, 0.34)


podmake(1)
podmake(-1)


# Door face layout based on the 1992 twin turbo LHD photographs.
def trimdoor(s, tag):
    parent = "Door." + tag

    def doorpart(k):
        group(parent, tag + " • " + k)

    doorpart("Suede and waist trim")
    sample = tool(parent, 0, 436 * s, s, 430)

    # Average offsets to smooth isolated triangulation ridges. Positive d is towards the cabin.
    def X(y, z):
        return float(sample(y, z, 0).x * s)

    def p(y, z, d):
        return (s * (X(y, z) - d), y, z)

    def dip(y):
        return 567 + 0.368 * max(0, -y + 15) + 0.04 * max(0, y - 370)

    def basecurve(y):
        return 330 + max(0, y - 461) ** 2 * 0.009

    def upper(y):
        return dip(y) - 6 - 7 * exp(-(((y + 40) / 65) ** 2))

    def strip(y, t, d):
        if y > 450:
            y += max(0, (y - 450) / 60) * t * 90
        return p(y, (330 + max(0, y - 461) ** 2 * 0.009) * (1 - t) + upper(y) * t, d)

    ys = np.linspace(-490, 510, 46)
    rows = [[strip(y, t, 5.1 + 2.4 * sin(pi * t)) for y in ys] for t in np.linspace(0, 1, 16)]
    grid("Alcantara", rows)
    for line in [rows[0], rows[-1], [r[0] for r in rows], [r[-1] for r in rows]]:
        grid("Alcantara", [[V(pt) + V((s * 10, 0, 0)) for pt in line], line])
    seam(rows[-1], 2, "Edge")
    # Fine edging below the glass, and the rolled edge under the ledge.
    path("Piping", [p(y, 790 + 0.029 * y, 2.2) for y in np.linspace(-54, 590, 33)], 2.1, 7)
    path("Rubber trim", [p(y, upper(y) - 2.3, 7) for y in np.linspace(-487, 583, 50)], 1.7, 6)
    path("Thread", [p(y, upper(y) - 5, 7) for y in np.linspace(-487, 583, 50)], 0.59, 5)
    # Lower acoustic enclosure wraps around the oval speaker frame
    ys = np.linspace(-478, -10, 28)

    def edge(t):
        return 337 + 144 * (1 - ((t + 310) / 317) ** 2) ** 0.69

    grid("Charcoal insert", [[p(y, (1 - f) * 336 + f * edge(y), 11.5) for y in ys] for f in np.linspace(0, 1, 9)])
    path("Moulding", [p(y, edge(y), 12) for y in ys], 2.1, 8)
    path("Seals", [p(y, 338, 11) for y in ys], 2.55, 6)

    def speaker(u, v, d):
        return p(-337 - s * u, 405 + v, d)

    plate("Edge", speaker, 0, 0, 211, 124, 17, 56, 9, 18, 8)
    plate("Poly", speaker, 0, 0, 204, 119, 19, 56, 5, 18, 8)
    plate("Recess", speaker, 0, 0, 193, 110, 20, 54, 4, 20, 9)
    # Finely woven grille, two curves of the cone surround, period badge.
    for j in range(-51, 52, 3):
        w = 41 + sqrt(54**2 - j * j)
        path("Charcoal insert", [speaker(x, j, 21) for x in np.linspace(-w, w, 11)], 0.82, 4)
    for j in range(-91, 92, 7):
        h = sqrt(53**2 - max(0, abs(j) - 41) ** 2)
        rule("Poly", speaker, j, -h, j, h, 21.55, 0.54, 3)
    ring([speaker(22 * s + 51 * cos(t), 50 * sin(t), 21.62) for t in np.arange(40) * tau / 40], "Moulding", 1.35, 5)
    plate("Rubber trim", speaker, 31 * s, 0, 52, 12, 24, 1, 4, 6, 1)
    text("Letter", speaker, "BOSE", 31 * s, 0, 39, 6.1, 25, 4.5)
    doorpart("Release and door lock")

    # Build the slanted pocket, hooked release lever and lock rocker below the armrest.
    def catch(u, v, d):
        y = -170 - s * u + 0.282 * v
        z = 532 + v - (y + 170) * 0.326
        return p(y, z, d)

    for m, w, h, depth, r in [
        ("Edge", 179, 68, 12, 18),
        ("Charcoal satin", 172, 63, 16, 16),
        ("Moulding", 164, 56, 19, 13),
    ]:
        plate(m, catch, 0, 0, w, h, depth, r, 6, 16, 5)
    plate("Recess", catch, s * 21, 0, 107, 45, 21, 11, 4, 10, 5)
    plate("Recess", catch, -s * 55, 0, 38, 45, 21, 9, 4, 6, 3)
    plate("Poly", catch, -s * 55, 0, 29, 37, 27, 9, 8, 4, 4)
    plate("Button red", catch, -s * 65, 4, 3, 15, 28, 1, 2, 2)
    curve(
        "Charcoal satin",
        [
            catch(s * u, v, d)
            for u, v, d in [(-27, 16, 25), (-21, 0, 29), (-12, -9, 33), (5, -13, 36), (44, -13, 39), (63, -9, 32)]
        ],
        6.8,
        12,
        4,
    )
    curve(
        "Screw",
        [
            catch(s * u, v, d)
            for u, v, d in [(-24, 15, 31), (-17, 2, 35), (-9, -5, 39), (10, -8, 40), (44, -8, 43), (61, -5, 36)]
        ],
        1.05,
        6,
        4,
    )
    doorpart("Upper outlet and deflector")

    # The outer dashboard ends at the door seam. Each vent faces inboard
    # and aft on a separate door-mounted pad just above the armrest.
    def vent(u, v, d):
        return (
            s * (655 + 0.27 * u + 0.28 * v + 0.00092 * u * u + 0.0011 * v * v - d),
            -130 + u - 0.098 * v + 0.39 * d,
            741 + v + 0.020 * u + 0.138 * d,
        )

    bead(
        "Dash grain",
        vent,
        [
            (214, 151, 55, -40),
            (196, 136, 44, -23),
            (165, 124, 38, -9),
            (132, 106, 24, -1),
            (119, 99, 21, 6),
            (113, 94, 19, 7),
        ],
        8,
    )
    bead(
        "Graphite",
        vent,
        [(115, 96, 20, 5), (112, 94, 19, 9), (108, 90, 18, 12), (102, 86, 16, 12.6), (96, 80, 14, 11)],
        7,
    )
    bead("Poly", vent, [(98, 82, 14, 11), (95, 79, 13, 12), (92, 76, 12, 11), (90, 74, 11, 1)], 7)
    plate("Recess", vent, 0, 0, 92, 76, 1, 12, 6, 7, 5)
    for x in range(-35, 36, 14):
        rule("Moulding", vent, x, -34, x, 34, 4.4, 1.25, 5)
    for z in (-30, -20, -10, 0, 10, 20, 30):
        w = 45 - (abs(z) / 30) ** 6 * 3.9
        # Airfoil sections with front highlights and true spacing between fins.
        grid(
            "Moulding",
            [
                [
                    vent(x, z + v, d)
                    for v, d in ((-1.6, 11), (-0.34, 12.4), (0.89, 12), (1.7, 7), (1.8, 1), (-0.39, 1))
                ]
                for x in np.linspace(-w, w, 8)
            ],
            True,
            True,
            True,
        )
        rule("Roller", vent, -w, z + 0.4, w, z + 0.4, 12.32, 0.59, 7)
    box("Charcoal satin", vent, 0, 1, 23, 8, 16, 2, 6, 0.83, 4)
    for i in range(-8, 9, 3):
        rule("Roller", vent, i, -1, i, 3, 16.3, 0.5)

    def forward(u, v, d):
        return p(-440 - s * u + 0.339 * v, 605 + v, d)

    plate("Moulding", forward, 0, 0, 89, 87, 9, 28, 6, 7, 5)
    plate("Recess", forward, 0, 0, 73, 73, 13, 23, 6, 7, 5)
    for j in [-24, -8, 8, 24]:
        rule("Poly", forward, j, -26, j, 27, 16, 3.3, 4)
    doorpart("Arm pad and switches")

    # Swept arm ledge; the front bank includes a slanted surface facing the driver.
    def ledge(y):
        return dip(y) + 14

    def inx(y):
        return X(y, ledge(y)) - 16

    def ledge_at(y, b, h):
        return (s * (inx(y) - b), y, ledge(y) + h - 0.415 * b)

    cross = [(-25, -30), (-21, 4), (-7, 9), (8, 8), (24, 6), (33, 1), (35, -7), (31, -18), (6, -28)]
    grid("Moulding", [[ledge_at(y, b, h) for b, h in cross] for y in np.linspace(-235, 444, 46)], True, True, True)

    def shelf(x, v, d):
        y = -84 - v
        return ledge_at(y, s * x + 9, d)

    if s == 1:
        plate("Charcoal satin", shelf, 0, 0, 41, 281, 10, 8, 8, 5, 24)
        plate("Poly", shelf, 0, 0, 36, 277, 12, 7, 6, 6, 26)
        plate("Recess", shelf, 0, -77, 29, 104, 13, 8, 3, 5, 11)
        plate("Edge", shelf, 0, -77, 23, 98, 13.15, 6, 3, 4, 13)
        outline("Moulding", shelf, 0, -77, 30, 103, 15, 9, 2)
        plate("Recess", shelf, 0, 46, 23, 96, 15, 6, 5, 5, 10)
        for i, y in enumerate([21, 68]):
            plate("Poly", shelf, 0, y, 21, 42, 16.5, 5, 6, 5, 9)
            plate("Button", shelf, 0, y, 18, 38, 19.4, 4, 6, 5, 9)
            for h in (-2.1, 0, 2.1):
                rule("Roller", shelf, -6, y - 4 + h, 6, y - 4 + h, 19.65, 0.39, 3)
            for j in [-1, 1]:
                for k in [-1, 1]:
                    rule("Ink", shelf, k * 3.1, y + 9 * j, 0, y + 12 * j, 20.1, 0.49)
            if i:
                text("Ink", shelf, "AUTO", 0, y, 14, 3.5, 20)
        plate("Button", shelf, 0, 105, 18, 10, 18, 3, 7, 3, 2)
        text("Letter", shelf, "P/W  LOCK", 0, 123, 25, 4, 13)
    else:
        plate("Charcoal satin", shelf, 0, 80, 37, 94, 12, 8, 7, 6, 10)
        plate("Recess", shelf, 0, 80, 22, 58, 14, 4, 3, 3, 5)
        plate("Poly", shelf, 0, 80, 20, 42, 16, 6, 7, 4, 9)
        plate("Button", shelf, 0, 80, 17, 36, 18, 4, 6, 4, 9)
        for j in [-1, 1]:
            for k in [-1, 1]:
                rule("Ink", shelf, k * 3.1, 80 + 8 * j, 0, 80 + 12 * j, 19, 0.52)
        # separate vertical passenger pull
        pts = [(26, 576, 28), (17, 594, 54), (2, 642, 56), (-21, 702, 54), (-31, 741, 37), (-31, 751, 4)]
        curve("Moulding", [p(y, z, d) for y, z, d in pts], 17.4, 14, 5)
        for y, z in [(22, 580), (-31, 744)]:

            def seat(u, v, d):
                return p(y + u, z + v, d)

            box("Edge", seat, 0, 0, 46, 37, 15, 11, 29, 4)
            box("Moulding", seat, 0, 0, 42, 31, 21, 9, 16, 3)
        curve("Thread", [p(y - 6, z, d + 16.2) for y, z, d in pts[1:5]], 0.66, 5, 6)
        flange("Poly", lambda x, z, d: p(-31 + x, 744 + z, d), 0, 0, 10, 41, 6, 20)

    # Padded leather strip, flattened rounded front and rear, double welt
    def cap(r, t):
        y, w, h, z = r
        return (s * (inx(y) - 8 - w * rt(cos(t), 0.52)), y, z + h * rt(sin(t), 0.53))

    rows = [
        (59, 18, 7, 571),
        (66, 26, 14, 572),
        (81, 33, 18, 572),
        (294, 36, 20, 574),
        (387, 34, 19, 578),
        (421, 31, 17, 579),
        (430, 20, 11, 578),
    ]
    curved_body("Italian black", rows, cap, 24, 3)
    seam([cap(val, 0.82) for val in series(rows)], 1.2, "Piping")
    dashes([cap(val, 0.58) for val in series(rows)], "Thread", 0.5)
    # Door-mounted early Z32 shoulder belt: two lengths, guide, metal tongue, latch plate
    doorpart("Door-mounted shoulder belt")

    def web(section):
        rows = series(section, 4)

        def q(row, b, d):
            x, y, z, k = row
            return (s * (x - d), y + b * cos(k), z - b * sin(k))

        grid(
            "Belt",
            [[q(r, b, h) for b, h in [(-23, 0), (-22, -1), (22, -1), (23, 0), (22, 1), (-22, 1)]] for r in rows],
            True,
            True,
            True,
        )
        for b in [-21, -18, 18, 21]:
            path("Piping", [q(r, b, 1.45) for r in rows], 0.57, 4)

    web(
        [
            (576, 657, 1058, 0.0),
            (602, 636, 947, 0.025),
            (652, 622, 789, 0.05),
            (667, 593, 641, 0.07),
            (687, 589, 589, 0.07),
        ]
    )
    web(
        [
            (571, 650, 1057, 0.44),
            (569, 614, 990, 0.47),
            (592, 555, 880, 0.48),
            (611, 494, 766, 0.49),
            (622, 416, 625, 0.55),
            (616, 354, 525, 0.56),
            (628, 289, 412, 0.54),
        ]
    )

    def bottom(u, v, d):
        return (s * (670 - d), 283 - s * u, 405 + v)

    box("Poly", bottom, 0, 0, 79, 139, 9, 15, 25, 6)
    box("Recess", bottom, 0, -7, 36, 97, 14, 16, 6)
    flange("Steel", bottom, 0, -18, 16, 19, 7)

    def hook(u, v, d):
        return (s * (630 - d), 306 - s * u + 0.44 * v, 440 + v)

    box("Moulding", hook, 0, 0, 65, 83, 17, 12, 27, 5)
    box("Grey metal", hook, 41 * s, -6, 45, 31, 7, 5, 7, 2)
    box("Recess", hook, 49 * s, -6, 14, 15, 7.8, 2, 2, 0.4)
    for i in [-1, 1]:
        dashes([hook(i * 20, 14, 18), hook(-i * 20, 32, 18)], "Yarn", 0.64, 4)

    def upperbelt(u, v, d):
        return (s * (600 - 0.52 * v - d), 649 - s * u, 1050 + v)

    box("Moulding", upperbelt, 0, 0, 78, 42, 27, 14, 37, 6)
    box("Edge", upperbelt, 0, 0, 56, 11, 28, 5, 5)
    box("Belt", upperbelt, 0, -5, 46, 7, 30, 3, 5)

    def rearpost(u, v, d):
        return p(578 - u * s, 596 + v, d)

    plate("Moulding", rearpost, 0, 0, 102, 28, 20, 13, 19, 9)
    plate("Recess", rearpost, 0, 0, 76, 15, 23, 6, 8, 5)


for ss, tag in [(1, "LH"), (-1, "RH")]:
    trimdoor(ss, tag)

# Rolled surround between the stereo, gear lever and parking brake.
# The small rectangular lid is the factory ashtray, not the entire console.
group("Console", "Transmission tunnel")


def top(x, y, d):
    return (-x, -y, 513 + 0.028 * y + 0.00276 * max(0, y) ** 2 + d)


plate("Graphite", top, 0, 49, 162, 145, 8, 14, 19, 14, 18)
plate("Poly", top, -6, 40, 126, 134, 10, 18, 7, 9, 20)
plate("Recess", top, -6, 40, 117, 124, 12, 14, 4, 8, 16)
outline("Charcoal satin", top, -6, 40, 122, 131, 10, 16, 1.66)
outline("Piping", top, -6, 40, 128, 136, 9.1, 19, 0.82)
for s in (-1, 1):
    rail = [
        (134, 93, 570, 12),
        (112, 89, 553, 11),
        (77, 82, 538, 10),
        (31, 77, 523, 9),
        (1, 74, 519, 8),
        (-25, 68 + 12 * s, 517, 8),
        (-50, 64 + 19 * s, 515, 7),
        (-139, 64 + 19 * s, 512, 7),
        (-248, 64 + 19 * s, 508, 8),
    ]

    def roll(row, a):
        y, x, h, r = row
        return (s * (x + r * cos(a)), -y, h - 11 + 13 * sin(a))

    curved_body("Dash grain", rail, roll, 20, 3)


def aft(x, y, d):
    return (19 - x, 141 - y, 507 + 0.042 * y + d - 0.00067 * x * x)


plate("Dash grain", aft, 0, 0, 133, 260, 9, 14, 29, 14, 14)
group("Console", "Ashtray • finger pull and damper selector")
box("Edge", aft, 1, 59, 108, 109, 11, 10, 9, 2.1, 7)


def cover(x, y, d):
    return aft(x, y, d + 0.95 * (1 - 0.00031 * x * x) - 2.4 * exp(-(((y - 94) / 6) ** 2) - (x / 11) ** 2))


plate("Graphite", cover, 1, 59, 101, 102, 14, 8, 7, 26, 23)
outline("Graphite", cover, 1, 59, 100.1, 101, 14, 8, 0.88, 6)
box("Poly", cover, 0, 95, 19, 6.5, 14.5, 3, 4, 1.5, 6)
box("Roller", cover, 0, 98.4, 15.6, 2.4, 15, 1.18, 4, 0.9, 5)
# Sport/Touring switch, mirror joystick and left/right selector
box("Moulding", aft, -6, -61, 90, 51, 12, 6, 7, 1.6)
box("Poly", aft, -6, -61, 86, 47, 13, 5, 5, 1.6)
box("Recess", aft, -31, -61, 15, 26, 14, 4, 4)


def sport(x, y, d):
    return aft(x, y, d + 0.21 * (y + 61))


box("Button", sport, -31, -61, 12, 21, 19, 4, 9, 2.5)
rule("Ink", sport, -35, -60, -27, -60, 19.35, 0.62)
text("Ink", aft, "SPORT", -31, -43.5, 16, 3.22, 13.6)
text("Letter", aft, "TOURING", -31, -78.5, 21, 3, 13.6)
box("Recess", aft, -7, -55, 23, 23, 14, 8, 3)
box("Button", aft, -7, -55, 18, 18, 18.5, 6, 6, 2.3)
flange("Roller", aft, -7, -55, 4, 19.5, 1.5, 16)
for j in range(4):
    a = j * pi / 2
    x, y = -7 + 6.6 * cos(a), -55 + 6.6 * sin(a)
    stroke(
        "Letter",
        aft,
        [
            (x - 1.2 * sin(a), y + 1.2 * cos(a)),
            (x + 0.94 * cos(a), y + 0.94 * sin(a)),
            (x + 1.2 * sin(a), y - 1.2 * cos(a)),
        ],
        18.95,
        0.39,
    )
box("Recess", aft, -7, -74, 16, 6, 14, 2, 2)
box("Moulding", aft, -7, -74, 9, 5, 17, 2, 5)
text("Ink", aft, "L       R", -7, -74, 26, 3.4, 14.4)
box("Steer", aft, 18, -61, 24, 35, 14, 3, 6)


# Hand-stitched console lid
def lid(x, y, d):
    return (-x, 436 - y, 523 + 0.01 * y + d - 0.0009 * y * y - 0.0012 * x * x)


plate("Poly", lid, 0, 0, 181, 298, 10, 25, 33, 12, 12)
plate("Italian black", lid, 0, 0, 179, 288, 22, 21, 29, 15, 14)
outline("Piping", lid, 0, 0, 174, 283, 21, 20, 1.6)
for sign in [1, -1]:
    dashes([lid(sign * 81, y, 22.5) for y in np.linspace(-125, 125, 15)], "Yarn", 0.54, 5.5)

# Optical plane: a unit rise is a unit in 3D, NOT a unit in the vertical
# projection of a raked panel. Fit circular cross sections after chassis mapping.
slope = 0.19
c = 1 / sqrt(1 + slope * slope)
sn = c * slope


def dial(u, v, d):
    y = 794 + c * v + sn * d
    z = 240 + sn * v - c * d
    return ((360 - u) / 1.0108, 1229.05 - (z + 1205) * 2463.582 / 2450, 1.251 * y / 1.25)


group("Instruments", "Binnacle • compound cowl")


# One continuous compound arch. Channels on each end flare into the control
# pods. The lower edge is a rolled lip, not a faceted cut across the dial tops.
def brow(section, t):
    y, w, h, height, tail = section
    k = cos(t)
    return (356 + w * rt(k, 0.88), y + tail * k * k, h + height * rt(sin(t), 0.92))


profiles = [
    (-558, 167, 785, 50, 10),
    (-501, 177, 780, 67, 14),
    (-436, 195, 775, 88, 12),
    (-368, 217, 762, 116, 11),
    (-309, 225, 751, 136, 10),
    (-246, 230, 738, 155, 19),
    (-210, 231, 733, 164, 31),
    (-198, 228, 731, 166, 34),
    (-192, 223, 730, 165, 34),
    (-191, 216, 729, 162, 32),
    (-192, 207, 726, 158, 29),
    (-195, 198, 727, 151, 23),
]


def canopy(seriesRows):
    return [[brow(row, t) for t in np.linspace(0, pi, 53)] for row in seriesRows]


grid("Dash grain", canopy(series(profiles, 2)))
grid(
    "Poly",
    canopy(
        series(
            [
                profiles[-1],
                (-199, 189, 725, 148, 18),
                (-206, 181, 724, 147, 16),
                (-225, 177, 719, 152, 16),
                (-264, 179, 716, 158, 12),
                (-337, 186, 701, 166, 15),
            ],
            2,
        )
    ),
)
# Seal the ends below and outside the dial face.
for sign in [-1, 1]:
    grid(
        "Dash grain",
        [
            [brow(row, a if sign > 0 else pi - a) for a in (0, -0.09, -0.23, -0.46)]
            for row in series(profiles[2:10], 2)
        ],
    )

    def endcap(x, z, d):
        return (356 + sign * (183 + x), -187 + 0.18 * x + d, 723 + z)

    box("Poly", endcap, 0, 0, 51, 76, 0, 16, 111, 5, 7)


def binnacle(u, v, d):
    return dial(u, v, d)


# Hood lining extends beyond the chrome rings to avoid a second horizon.
plate("Gauge face", binnacle, 0, -5, 355, 151, -7, 51, 14, 8, 7)
box("Gauge face", dial, 0, -6, 339, 123, -5, 40, 18, 3.4, 9)
box("Edge", dial, 0, -62, 326, 11, 5, 4, 29, 1.6)


# The last column section hunkers down behind the wheel.
def column(x, h, d):
    return (356 + x, -136 + d, 719 + h + 0.06 * d)


box("Moulding", column, 0, 0, 125, 73, 16, 30, 132, 5, 9)
box("Edge", column, 0, -24, 128, 4, 16.7, 1.5, 130, 0.8)
for side in [-1, 1]:

    def st(x, y, d):
        return column(side * d, y, x)

    flange("Poly", st, 0, 0, 19, 67, 11)


def scale(x, v, r, large, index):
    group("Instruments", "Meter • " + ["MPH", "RPM", "coolant", "fuel"][index])
    k = 96 if large else 64

    def trace(rad, d):
        return [dial(x + rad * cos(t), v + rad * sin(t), d) for t in np.arange(k) * tau / k]

    # Turned stepped rim: rear skirt, reverse bevel, highlight and inner lip.
    grid(
        "Poly",
        [
            trace(rad, d)
            for rad, d in [(r + 2, -9), (r + 2, 2), (r + 1, 4), (r - 0.25, 4.35), (r - 1, 3.55), (r - 1, -0.5)]
        ],
        True,
    )
    bezel("Roller", dial, x, v, r + 0.35, 4.18, 0.36, k)
    coin("Dial glass", dial, x, v, r - 0.75, -0.2, 7, k)

    def polar(f, radius):
        a = radians(218 - 256 * f if large else (217 - 74 * f if index == 2 else -37 + 74 * f))
        return x + radius * cos(a), v + radius * sin(a)

    if large:
        n = 80 if index == 0 else 45
        for j in range(n + 1):
            major = j % 5 == 0
            f = j / n
            hot = index == 1 and j >= 35
            rule(
                "Needle" if hot else "Ink",
                dial,
                *polar(f, r - 2.6),
                *polar(f, r - (9.6 if major else 6.4 if hot else 5.0)),
                0.64,
                0.58 if major else 0.32,
            )
            if major and (index == 1 or not j % 10):
                label = str(j // 5 if index else j * 2)
                # Keep the three-digit figures clear of both sets of marks,
                # particularly where 120/140 mph run beside 200/220 km/h.
                width = len(label) * (3.07 if len(label) == 3 else 3.65)
                text("Ink", dial, label, *polar(f, r - (15 if index else 15.65)), width, 5.5, 1.2)
        if index == 1:
            stroke("Needle", dial, [polar(f, r - 4) for f in np.linspace(7 / 9, 1, 25)], 1.12, 1.95)
        else:
            # US dial: large white miles outside, smaller metric scale within.
            # Locate each ten-km/h hash independently of the 2 mph graduations.
            for kmh in range(10, 251, 10):
                f = kmh / (160 * 1.609344)
                rule("Letter", dial, *polar(f, 27.42), *polar(f, 26.34 if kmh % 20 else 25.64), 1.06, 0.26)
            for j in range(20, 251, 20):
                text("Letter", dial, str(j), *polar(j / (160 * 1.609344), 21.65), len(str(j)) * 1.9, 3.05, 1.04)
        text("Ink", dial, "x1000r/min" if index else "MPH", x, v + 11, 28 if index else 15, 4.05, 1.08)
        if not index:
            text("Letter", dial, "km/h", x, v + 5.5, 10.5, 3.14, 1)
        for j in range(9):
            a = pi * (1.24 + 0.52 * j / 8)
            rule(
                "Letter", dial, x + 16 * cos(a), v - 13 + 15 * sin(a), x + 20 * cos(a), v - 13 + 19 * sin(a), 1, 0.4
            )
        text("Letter", dial, "0       60       120" if index else "-14      0      +14", x, v - 22, 28, 2.75, 1.03)
        text("Ink", dial, "OIL" if index else "BOOST", x, v - 35, 11, 2.9, 1.07)
        rule("Needle", dial, x, v - 16, x - 9, v - 29, 1.6, 0.72)
    else:
        for j in range(17):
            rule(
                "Needle" if j == 16 else "Letter",
                dial,
                *polar(j / 16, r - 1.7),
                *polar(j / 16, r - (6 if not j % 4 else 3)),
                0.65,
                0.47,
            )
        for v0, label in [(-16, "C" if index == 2 else "E"), (16, "H" if index == 2 else "F")]:
            text("Ink", dial, label, x, v + v0, 4.4, 5.1, 0.99)
        text("Letter", dial, "TEMP" if index == 2 else "FUEL", x, v - 9, 13, 3.2, 1.03)
    flange("Poly", dial, x, v, 4.5, 5.7, 6.4, 30)
    coin("Moulding", dial, x, v, 3.5, 6, 0.7, 26)
    if large:
        group("Instruments", "Pointer • " + ("MPH" if not index else "RPM"))
    f = [0, 0, 0.56, 0.64][index]
    # The moving needle extends through its pivot cap, not a texture quad.
    a = polar(f, -8)
    b = polar(f, r - 3.5)
    rule("Needle", dial, *a, *b, 3.6, 1.01)
    rule("Needle", dial, *a, *polar(f, r * 0.37), 3.6, 1.42)


for idx, (x, v, r) in enumerate([(-52, 0, 49), (52, 0, 49), (-131, -8, 28.4), (131, -8, 28.4)]):
    scale(x, v, r, idx < 2, idx)
group("Instruments", "Rolling odometer and tattletales")
for x, msg in [(34, "031228"), (82, "133.4")]:
    box("Edge", dial, x, -52, 34, 7.8, 1.25, 1, 8, 0.44, 2)
    text("Letter", dial, msg, x, -52, len(msg) * 4.35, 4.4, 1.78)
    for i in range(1, len(msg)):
        rule("Roller", dial, x + 4.35 * (i - len(msg) / 2), -55, x + 4.35 * (i - len(msg) / 2), -49, 1.91, 0.14)
for u in (-100, 100):
    pointer(dial, u, 33, 1, 1.6, "Charcoal satin", 3.3)
    rule("Charcoal satin", dial, u, 34, u, 30, 1.58, 0.66)

# Four-spoke driver air bag. The crown, horn switches and seam share a single
# curved mould, inclined to the same column as the existing stitched rim.
group("Steering", "Airbag • contoured crown and horn switches")


def wheel(u, v, d):
    return (356.15 - u, -43.88 - 0.309 * v + 0.951 * d, 771.48 + 0.951 * v + 0.309 * d)


def crown(u, v, d):
    sweep = 0.00085 * u * u
    h = v - sweep
    depth = 29 - 0.00101 * u * u - 0.00125 * (v + 7) ** 2 - 2.5 * exp(-(((v + 38) / 4) ** 2))
    return wheel(u, h, depth + d)


# Variable-width shoulder runs into a narrower waist. Fillet the front and
# back of each cross section instead of fitting a second plate over the hub.
sections = [
    (-95, 63, 9, -17),
    (-94, 72, 14, -10),
    (-90, 78, 18, -4),
    (-84, 80, 20, -1),
    (-76, 79, 21, 0),
    (-60, 79, 22, 0),
    (-49, 80, 23, 0),
    (-39, 82, 23, 0),
    (-29, 87, 23, 0),
    (-21, 95, 23, 0),
    (-15, 109, 23, 0),
    (-10, 117, 22, 0),
    (-2, 121, 21, 0),
    (9, 122, 21, 0),
    (24, 122, 21, 0),
    (31, 121, 20, 0),
    (36, 118, 20, -0.4),
    (40, 111, 20, -2),
    (43, 96, 18, -5),
    (45, 70, 14, -9),
    (46, 49, 11, -15),
]


def sectional(row, a):
    v, w, r, drop = row
    u = w * rt(cos(a), 0.63)
    return crown(u, v, drop + r * (rt(sin(a), 0.58) - 1))


curved_body("Nappa", sections, sectional, 64, 4)
# The bevels and switches penetrate the crown even at their outboard edge.
for s in [-1, 1]:

    def button(u, v, d):
        return crown(s * (101 + u + 0.047 * v), v + 11, d - 0.092 * u - 0.008 * u * u)

    box("Edge", button, 0, 0, 22, 28, -0.08, 5.8, 12, 1.5, 6)
    outline("Charcoal satin", button, 0, 0, 21.4, 27.4, -0.26, 5.5, 0.62, 6)
    box("Steer", button, 0, 0, 18.4, 24.2, 1.32, 4.9, 9, 1.7, 7)
    stroke("Emboss", button, [(-4, -1), (-4, 1), (-2, 1), (0.4, 3.6), (0.4, -3.6), (-2, -1)], 1.74, 0.38, True)
    for j in [2.1, 3.9]:
        stroke("Emboss", button, [(j, -1.9), (j + 0.51, 0), (j, 1.9)], 1.74, 0.32)
rule("Poly", crown, -68, -38, 68, -38, 0.08, 0.62, 42)
text("Emboss", crown, "S R S    A I R B A G", 39, -43.8, 43, 3.1, 0.3)
coin("Poly", crown, 0, -8, 14.6, 1.45, 6, 48)
bezel("Charcoal satin", crown, 0, -8, 14.1, 1.5, 0.74, 56)
logoZ("Pewter", crown, 0, -8, 16.5, 9.7, 2.03)
group("Steering", "Column boot and four padded spoke roots")
flange("Poly", wheel, 0, -12, 52, -4, 84, 54, 3)
flange("Moulding", wheel, 0, -12, 54, -16, 18, 54, 2)
for s in [-1, 1]:

    def section(row, t):
        x, v, d, rv, rd = row
        return wheel(s * x, v + rv * rt(cos(t), 0.76), d + rd * rt(sin(t), 0.68))

    curved_body(
        "Steer",
        [
            (91, 4, -5, 22, 11),
            (108, 2, -4, 20, 13),
            (118, 2, -3, 18, 14),
            (133, 3, -2, 16, 14),
            (142, 6, -1, 19, 15),
            (149, 8, 0, 22, 15),
            (155, 10, 0, 16, 14),
        ],
        section,
        32,
        4,
    )
    curved_body(
        "Steer",
        [
            (55, -71, -3, 21, 14),
            (69, -80, -2, 19, 14),
            (80, -89, -2, 19, 14),
            (89, -99, -1, 19, 15),
            (98, -108, 0, 19, 15),
            (105, -114, 0, 12, 13),
            (110, -116, 0, 10, 11),
        ],
        section,
        32,
        4,
    )


# Fixed T-bar garnish. Leave the two transparent roof sections open above
# the occupants. The underside has a crown in both dimensions, not a flat lid.
def ceiling(x, y, d=0):
    return (-x, y, 1163 - 0.00022 * (y - 381) ** 2 - 0.000117 * x * x - d)


def shaped_pad(m, f, w, h, r, d, b, roll, nx=12, ny=6):
    # Radiused upholstery with real rolled returns. Tessellate the infill so
    # it follows the double curvature of the parent surface.
    def edge(width, height, radius, depth):
        pts = roundrect(width, height, radius, 5)
        # Long chords across the arched header would cut through the lamps.
        out = []
        for i, ((x, y), (a, b0)) in enumerate(zip(pts, pts[1:] + pts[:1])):
            count = 1 if (i + 1) % 6 else (max(1, round(w / 50)) if i in (5, 17) else max(1, round(h / 50)))
            for k in range(count):
                t = k / count
                out.append(f(x + (a - x) * t, y + (b0 - y) * t, depth))
        return out

    grid(
        m,
        [
            edge(*ring)
            for ring in [
                (w - 3, h - 3, r - 1, d - b),
                (w, h, r, d - roll),
                (w - 0.5 * roll, h - 0.5 * roll, r - 0.25 * roll, d - 0.34 * roll),
                (w - 2 * roll, h - 2 * roll, max(1, r - roll), d),
            ]
        ],
        True,
    )
    plate(m, f, 0, 0, w - 2 * roll + 0.2, h - 2 * roll + 0.2, d, max(1, r - roll), 0, nx, ny)


group("Header", "T-bar • padded bridge and header rails")


def frontliner(x, y, d):
    return ceiling(x, y + 74 + 0.000119 * x * x, d - 9)


def backliner(x, y, d):
    a, b, c0 = ceiling(x, y + 812, d)
    return a, b, c0 - 7 - 35 * (abs(x) / 566) ** 6


def crownbar(x, y, d):
    return ceiling(x, y + 421, d + 3)


shaped_pad("Graphite", frontliner, 1093, 178, 42, 9, 28, 10, 32, 6)
shaped_pad("Moulding", backliner, 1112, 163, 49, 9, 27, 16, 30, 6)
shaped_pad("Graphite", crownbar, 151, 699, 40, 8, 26, 12, 7, 25)
for side in (-1, 1):
    # Glazing reveal and the inner felt weatherstrip follow a single loop.
    def weather(x, y, d):
        return ceiling(side * (258 + x), 442 + y + 0.0001 * (258 + x) ** 2 * (0.5 - y / 590), d)

    # Subdivide long straight runs along the glass as well as the corners.
    def frame(w, h, r, d):
        coords = roundrect(w, h, r, 4)
        return [
            weather(x + (a - x) * f, y + (b - y) * f, d)
            for (x, y), (a, b) in zip(coords, coords[1:] + coords[:1])
            for f in np.linspace(0, 1, 7 if (x - a) ** 2 + (y - b) ** 2 > 400 else 1, endpoint=False)
        ]

    grid(
        "Seals",
        [
            frame(397, 592, 43, 4),
            frame(375, 572, 38, 4.5),
            frame(366, 565, 36, 1),
            frame(361, 561, 35, -6),
            frame(355, 551, 33, -14),
            frame(350, 546, 32, -54),
        ],
        True,
    )
    ring(frame(371, 569, 37, 4), "Piping", 2.25, 6)
    ring(frame(358, 555, 34, -6), "Rubber trim", 3.2, 6)

for s, side in ((1, "LH"), (-1, "RH")):
    group("Header", side + " • T-top rail and release")

    # Roof edge sits higher at mid-span. This section hooks behind both
    # pillars and captures the side glass between the two rubber lips.
    def rail(row, t):
        y, x, h, w, r = row
        return (s * (x + w * rt(cos(t), 0.58)), y, h + r * rt(sin(t), 0.6))

    sides = [
        (7, 537, 1127, 44, 20),
        (72, 516, 1130, 62, 26),
        (150, 503, 1140, 72, 30),
        (253, 511, 1150, 66, 31),
        (397, 513, 1156, 67, 32),
        (560, 519, 1149, 68, 33),
        (677, 532, 1130, 73, 32),
        (746, 539, 1108, 81, 37),
        (814, 541, 1093, 79, 42),
        (861, 536, 1080, 67, 27),
    ]
    curved_body("Graphite", sides, rail, 24, 3)
    for a, m, r in [(0, "Seals", 6.2), (4.01, "Piping", 1.68), (3.83, "Rubber trim", 3.25)]:
        path(m, [rail(st, a) for st in series(sides, 3)], r, 6)

    # Local longitudinal axis follows the rail, not the camera axes.
    def release(u, v, d):
        # Tilt the plate down and in, normal to a seated view. Positive u is
        # screen-right on the corresponding rail, so the labels read correctly.
        y = 388 - s * u
        return (
            s * (472 + 0.038 * (y - 388) - 0.77 * v - 0.638 * d),
            y,
            1116 + 0.638 * v - 0.000262 * u * u - 0.77 * d,
        )

    shaped_pad("Graphite", release, 240, 75, 23, 2, 34, 8, 14, 6)
    shaped_pad("Moulding", release, 221, 64, 18, 6, 19, 4, 12, 5)
    shaped_pad("Poly", release, 211, 56, 15, 8, 7, 3, 12, 4)
    plate("Recess", release, -14, 0, 167, 46, 9, 11, 5, 12, 4)
    plate("Button", release, -14, 5, 158, 31, 9.6, 9, 4, 12, 3)

    # L-shaped release handle, thumb catch and a round key cylinder.
    def lever(x, v, d):
        return release(x - 11, v - 8, d)

    shaped_pad("Steer", lever, 152, 16, 6, 15, 7, 3, 9, 2)
    box("Button", release, 44, 5, 34, 18, 16, 5, 9, 2, 4)
    rule("Roller", release, 31, 5, 57, 5, 16.2, 0.7)
    flange("Edge", release, 85, 0, 12.1, 11, 7, 20)
    flange("Pewter", release, 85, 0, 9.7, 13, 4, 24)
    rule("Seals", release, 80, 0, 90, 0, 13.25, 1)
    flange("Steel", release, -75, 6, 3.4, 10.4, 3, 10)
    rule("Poly", release, -77, 6, -73, 6, 11, 0.55)
    text("Letter", release, "OPEN", 6, 15, 19, 4, 10.22)
    pointer(release, 6, 10, 1, 10.4, "Letter", 1.44)
    text("Letter", release, "LOCK", 84, -16, 17, 3.4, 9.2)
    group("Header", side + " • folded sun visor and clips")

    def visor(x, v, d):
        u = -s * (282 + x)
        return ceiling(u, 78 + v + 0.000132 * u * u, 10 + d - 5 * sat((v + 76) / 152))

    shaped_pad("Alcantara", visor, 393, 152, 26, 11, 22, 8.6, 24, 8)
    # The welt curves with the visor's long edges.
    for j in [-1, 1]:
        rule("Thread", visor, -165, 67 * j, 165, 67 * j, 11.5, 1.05, 17)
    box("Poly", visor, -143, -60, 43, 26, 15, 10, 13, 3, 4)
    rule("Steel", visor, -159, -58, -127, -58, 16.4, 3.5)
    box("Moulding", visor, -143, -66, 22, 27, 22, 7, 12, 3, 4)
    box("Moulding", visor, 172, -49, 39, 45, 16, 13, 14, 3, 5)
    flange("Poly", visor, 170, -46, 11, 18, 4, 16)
    flange("Screw", visor, 170, -46, 3, 18.5, 2, 12)
    if s < 0:
        plate("Piping", visor, -5, 1, 192, 89, 12.3, 11, 4, 11, 4)
        plate("Graphite", visor, -5, 1, 185, 82, 14.2, 9, 3, 11, 5)
        box("Moulding", visor, -5, 39, 34, 6, 16, 2, 6, 1, 4)

group("Header", "Overhead • twin map lights and rockers")


def mapunit(u, v, d):
    return ceiling(u, 211 + v, 13 + d)


shaped_pad("Moulding", mapunit, 117, 163, 26, 9, 17, 8, 8, 8)
shaped_pad("Edge", mapunit, 102, 141, 20, 12, 9, 4, 7, 6)
box("Moulding", mapunit, 0, 24, 97, 74, 13.4, 12, 5, 2, 5)
box("Grey metal", mapunit, 0, -34, 96, 57, 13.2, 11, 6, 2.5, 5)
for j in [-1, 1]:
    x = 22 * j
    box("Edge", mapunit, x, 16, 35, 17, 15, 7, 6, 1.42, 4)
    box("Button", mapunit, x, 16, 30, 12, 18, 5, 7, 2, 4)
    rule("Letter", mapunit, x - 6, 16, x + 6, 16, 18.3, 0.76)
    box("Letter", mapunit, x, -33, 38, 40, 15.2, 9, 5, 2, 5)
    for n in range(-13, 14, 4):
        rule("Grey metal", mapunit, x + n, -48, x + n, -18, 15.58, 0.53, 2)
for y in [48, 52, 56]:
    rule("Edge", mapunit, -16, y, 16, y, 13.8, 1, 3)


def dome(u, v, d):
    return backliner(u, v, d + 12)


shaped_pad("Moulding", dome, 140, 65, 14, 7, 13, 5, 10, 4)
box("Grey metal", dome, -8, 0, 107, 45, 8, 10, 7, 2.4, 4)
box("Letter", dome, -8, 0, 98, 36, 10, 7, 5, 2, 4)
for x in range(-48, 34, 5):
    rule("Grey metal", dome, x, -13, x, 13, 10.3, 0.59)
box("Button", dome, 53, 0, 12, 26, 12, 4, 7, 1.7, 3)

# Sun/night toggle and soft rubber bezel on the existing sloping mirror.
group("Header", "Mirror • return lip, stalk and dip tab")


def rearview(u, v, d):
    return (-8 - u, -25 + 0.334 * u + 0.203 * v + d, 1091 + v - 0.046 * u)


def mirrorloop(w, h, r, d):
    return [rearview(x, z, d) for x, z in roundrect(w, h, r, 7)]


grid(
    "Poly",
    [
        mirrorloop(252, 73, 20, -24),
        mirrorloop(256, 76, 21, -14),
        mirrorloop(256, 76, 21, 1),
        mirrorloop(253, 73, 19, 6),
        mirrorloop(249, 70, 17, 7),
        mirrorloop(238, 59, 14, 7),
        mirrorloop(234, 55, 13, 3),
    ],
    True,
)
plate("Piano", rearview, 0, 0, 237, 58, 3.45, 14, 6, 7, 2)
box("Moulding", rearview, 0, -38, 47, 8, 5, 4, 23, 1.75, 4)
box("Roller", rearview, 0, -40, 32, 3, 8, 1, 11, 1, 4)
curve("Moulding", [(-11, 24, 1160), (-12, 13, 1145), (-10, -21, 1136), (-9, -49, 1114)], 10.5, 12, 4)

# The short-wheelbase two-seat car has carpeted stowage behind the seats,
# then a drop to the luggage well. Both stay below the hatch glass.
group("Cabin tub", "Luggage • carpeted stowage behind seats")


def well(x, y, d):
    return (x, 1006 + y, 743 + 0.115 * y + 0.0001 * x * x + d)


deck = [
    (667, 477, 541, 0),
    (688, 606, 651, 17),
    (715, 650, 705, 22),
    (751, 653, 721, 26),
    (801, 644, 724, 30),
    (857, 636, 729, 23),
    (975, 614, 742, 17),
    (1138, 585, 759, 18),
    (1221, 546, 768, 19),
    (1255, 513, 771, 18),
    (1274, 495, 768, 17),
    (1288, 467, 754, 16),
    (1298, 456, 722, 12),
    (1309, 438, 634, 8),
    (1324, 417, 584, 8),
]


def shelf_pt(row, u):
    y, w, h, r = row
    return (u * w, y, h + r * u * u)


grid("Carpet", [[shelf_pt(row, u) for u in np.linspace(-1, 1, 19)] for row in series(deck, 3)])


def roll(x, v, d):
    return (x, 762 + v, 726 + 0.000053 * x * x + d)


plate("Moulding", roll, 0, 0, 1272, 75, 6, 24, 30, 22, 4)
plate("Charcoal insert", roll, 0, 0, 1256, 65, 9, 20, 12, 22, 4)
for sign in [-1, 1]:
    # Hinged compartment lids, inset border and simple finger pulls
    def storage(x, y, d):
        xx = sign * (248 + x)
        return (xx, 993 + y, 752 + 0.092 * y + 0.000065 * xx * xx + d)

    plate("Seals", storage, 0, 0, 429, 343, 4, 23, 15, 10, 9)
    plate("Carpet", storage, 0, 0, 423, 337, 7, 20, 9, 10, 9)
    for v in (-162, 162):
        rule("Charcoal insert", storage, -188, v, 188, v, 8, 1.37, 10)
    box("Poly", storage, -121, -135, 79, 28, 10, 9, 11, 2.7, 4)
    box("Recess", storage, -121, -135, 69, 20, 11, 7, 6, 2)
    rule("Roller", storage, -148, -132, -94, -132, 12.9, 3.1, 4)
    for x in [-150, 150]:
        box("Moulding", storage, x, 162, 46, 16, 10, 4, 5, 1.5, 3)
rule("Piping", well, 0, -196, 0, 236, 10, 3.1, 10)

group("Cabin tub", "Cargo • luggage mat and spare wheel pull")


def floor(u, v, d):
    return (u, 1520 + v, 586 + d)


# Trim the mat to the two wheel housings. A recessed hand-loop opens the spare well.
mat = [(-212, 362), (-199, 378), (-100, 397), (-41, 423), (18, 461), (87, 524), (142, 580), (208, 607), (242, 586)]


def matrows(t):
    return [[floor(x, y, t) for x in np.linspace(-w, w, 9)] for y, w in series(mat, 3)]


grid("Carpet", matrows(2))
for i in [0, -1]:
    seam([line[i] for line in matrows(3)], 3.6, "Charcoal insert", 6)
for i in [0, -1]:
    seam(matrows(3)[i], 3.35, "Charcoal insert", 6)
outline("Charcoal insert", floor, 0, 1, 694, 367, 2.9, 55, 1.37, 5)
box("Poly", floor, 0, -147, 94, 31, 4, 9, 10, 1.4)
box("Recess", floor, 0, -147, 84, 22, 5, 7, 4)
outline("Grey metal", floor, 0, -148, 71, 16, 7, 6, 2.42, 7)

for s, side in ((1, "LH"), (-1, "RH")):
    group("Cabin tub", side + " • Quarter trim, strut tower and grille")
    # Luggage side mouldings return onto the sill behind the door. A recessed
    # speaker grille occupies the cap above the wheel housing.
    shell = [
        (714, 511, 654, 723, 819),
        (759, 471, 671, 737, 846),
        (813, 433, 679, 748, 857),
        (922, 396, 659, 758, 851),
        (1004, 374, 636, 765, 846),
        (1110, 356, 616, 778, 849),
        (1209, 352, 594, 784, 880),
        (1274, 356, 580, 761, 900),
        (1323, 366, 577, 629, 902),
        (1397, 384, 578, 578, 901),
        (1476, 417, 586, 574, 901),
        (1575, 474, 602, 574, 882),
        (1682, 578, 642, 574, 849),
        (1742, 601, 660, 574, 833),
    ]

    def contour(row):
        y, x, w, b, h = row
        r = w - x
        return [
            (s * a, y, z)
            for a, z in [
                (x + 12, b - 25),
                (x, b - 2),
                (x, b + 6),
                (x + 0.052 * r, b + 0.42 * (h - b)),
                (x + 0.115 * r, h - 39),
                (x + 0.18 * r, h - 24),
                (x + 0.27 * r, h - 11),
                (x + 0.48 * r, h - 4),
                (x + 0.73 * r, h),
                (w, h),
                (w + 28, h - 7),
                (w + 42, h - 54),
                (w + 35, b - 40),
            ]
        ]

    shellrows = [contour(row) for row in series(shell, 3)]
    grid("Graphite", shellrows, True, True, True)
    seam([row[4] for row in shellrows], 1.83, "Piping", 6)
    seam([row[9] for row in shellrows], 2.16, "Seals", 6)
    for i in [10, 24, 34]:
        seam(shellrows[i][1:11], 1.25, "Poly", 5)
    # Quarter-window return below the triangular light.
    grid(
        "Moulding",
        [
            [
                (s * (x + dx), y, h + z)
                for dx, z in [(2, -33), (-5, -9), (-3, -3), (1, 0), (23, 2), (72, 6), (84, -19), (76, -40)]
            ]
            for y, x, h in series(
                [
                    (721, 632, 872),
                    (838, 667, 873),
                    (973, 650, 870),
                    (1057, 637, 874),
                    (1142, 602, 887),
                    (1275, 574, 907),
                    (1399, 572, 907),
                    (1590, 594, 903),
                    (1666, 614, 884),
                ],
                3,
            )
        ],
        True,
        True,
        True,
    )

    def bose(u, v, d):
        return (s * (539 + u), 954 + v, 851 - 0.039 * v + 0.103 * u + d)

    plate("Poly", bose, 0, 0, 141, 182, 6, 41, 29, 7, 4)
    plate("Recess", bose, 0, 0, 130, 173, 7, 38, 4, 7, 4)
    for i in range(-75, 76, 6):
        w = 60 - 0.029 * max(0, abs(i) - 47) ** 2
        rule("Charcoal satin", bose, -w, i, w, i, 8.1, 1.44)
    box("Moulding", bose, 0, -57, 57, 14, 11, 3, 5, 1, 3)
    text("Letter", bose, "BOSE", 0, -57, 39, 6.3, 11.56, 3.4)
    # Quarter-window surround continues into the rear header, not across glass.
    group("Header", side + " • Headliner rear return and hatch reveal")

    def arch(row, t):
        y, x, h, w, r = row
        return (s * (x + w * rt(cos(t), 0.75)), y, h + r * rt(sin(t), 0.59))

    pillar = [
        (749, 543, 1099, 66, 48),
        (839, 551, 1082, 77, 47),
        (940, 574, 1060, 65, 44),
        (1040, 594, 1034, 56, 48),
        (1133, 593, 1009, 46, 48),
        (1249, 581, 998, 43, 41),
        (1410, 575, 965, 37, 41),
        (1548, 550, 939, 42, 34),
        (1646, 496, 921, 51, 19),
    ]
    curved_body("Moulding", pillar, arch, 18, 3)
    path("Rubber trim", [arch(st, pi + 0.24) for st in series(pillar, 3)], 3.6, 6)
    path("Piping", [arch(st, 4.17) for st in series(pillar, 3)], 2.1, 6)

    def beltpost(row, t):
        x, y, h, w, d = row
        return (s * (x + w * rt(cos(t), 0.6)), y + d * rt(sin(t), 0.6), h)

    curved_body(
        "Graphite",
        [
            (638, 753, 771, 41, 53),
            (650, 747, 857, 36, 58),
            (640, 742, 948, 31, 47),
            (608, 746, 1026, 36, 47),
            (559, 751, 1107, 42, 43),
        ],
        beltpost,
        20,
        3,
    )
    # Folded hatch support and two anchored sockets, visible from the cargo side.
    pts = [(s * 502, 1447, 922), (s * 526, 1180, 976), (s * 526, 997, 1012)]
    path("Edge", pts[:2], 7.7, 8)
    path("Steel", pts[1:], 4.4, 8)
    for x, y, z in (pts[0], pts[-1]):

        def pivot(u, v, d):
            return (x + s * (12 - d), y + u, z + v)

        box("Moulding", pivot, 0, 0, 54, 31, 8, 10, 47, 3, 4)
        flange("Steel", pivot, 0, 0, 9, 15, 9, 14)
        flange("Screw", pivot, 0, 0, 4, 17, 4, 10)
    # Stitched envelope behind the seat below the open headrest.
    group("Seat." + side, side + " • Back panel and welt")

    def seatback(u, v, d):
        return (s * (386 + u), 628 + 0.449 * v - 0.0001 * u * u + d, 610 + v)

    plate("Italian black", seatback, 0, 0, 319, 293, 5, 49, 13, 14, 12)
    for j in [-1, 1]:
        rule("Piping", seatback, 146 * j, -109, 146 * j, 101, 5.3, 1.36, 6)
    rule("Piping", seatback, -134, 104, 134, 104, 5.7, 1.91, 9)
    rule("Thread", seatback, -134, 99, 134, 99, 5.53, 0.68, 9)
    rule("Piping", seatback, -133, -123, 133, -123, 5.47, 1.4, 8)

group("Cabin tub", "Luggage • retractable shade cassette")


def bar(u, v, d):
    return (u, 1151 + v, 877 + d)


box("Poly", bar, 0, 0, 1010, 70, 13, 14, 52, 7, 6)
box("Charcoal satin", bar, 0, 0, 985, 61, 15, 14, 45, 7, 6)
rule("Edge", bar, -454, 14, 454, 14, 15.3, 2.5)
rule("Graphite", bar, -453, 18, 453, 18, 16.4, 1.6)
box("Moulding", bar, 0, 20, 106, 19, 17, 7, 7, 2.54)
box("Recess", bar, 0, 20, 87, 12, 18, 4, 6, 2)
for sign in [-1, 1]:
    x = sign * 496
    box("Moulding", bar, x, 0, 92, 91, 18, 18, 77, 9.5, 6)
    box("Poly", bar, x - sign * 26, 0, 24, 76, 18.8, 8, 45, 5, 4)
    flange("Screw", bar, x, 20, 4, 19, 3, 10)
    rule("Edge", bar, x - 2, 20, x + 2, 20, 19.4, 0.51)
    box("Graphite", bar, sign * 439, -34, 94, 22, 20, 7, 8, 3)
    outline("Steel", bar, sign * 439, -37, 72, 21, 21, 5, 2.23)
group("Cabin tub", "Cargo • hatch sill, service doors and lamp")


def tail(u, z, d):
    return (u, 1748 - 0.00016 * u * u - d, 722 + z)


plate("Moulding", tail, 0, 18, 1253, 311, 4, 41, 34, 24, 6)
for s in (-1, 1):
    plate("Edge", tail, s * 357, 9, 306, 193, 7, 23, 8, 11, 5)
    plate("Graphite", tail, s * 357, 9, 299, 186, 10, 20, 9, 12, 4)
    flange("Poly", tail, s * 357, 73, 13, 12, 4, 20)
    flange("Moulding", tail, s * 357, 73, 10, 14, 4, 20)
    rule("Edge", tail, s * 357 - 5, 73, s * 357 + 5, 73, 14.4, 1.18)
    flange("Poly", tail, s * 141, 56, 11, 7, 4, 16)
    rule("Moulding", tail, s * 141 - 5, 56, s * 141 + 5, 56, 7.5, 1.26)
rule("Seals", tail, -579, 156, 579, 156, 16, 7, 28)
box("Edge", tail, 0, 78, 118, 42, 10, 10, 9, 2.7)
box("Grey metal", tail, 0, 78, 103, 32, 13, 8, 7, 2)
box("Letter", tail, 0, 78, 93, 25, 15, 6, 6, 2)
for i in range(-37, 38, 6):
    rule("Grey metal", tail, i, 69, i, 87, 15.43, 0.56)

B.objects.remove(ft, do_unlink=True)
B.curves.remove(cv)
for name, (pts, faces, colors, smooths) in data.items():
    carrier = B.objects[names[name]]
    off = carrier.matrix_world.translation
    label = "Cabin • " + name
    me = B.meshes.new(label)
    me.from_pydata([V(p) * 0.001 - off for p in pts], [], faces)
    cols = sorted(set(colors))
    for nm in cols:
        me.materials.append(M[nm])
    me.polygons.foreach_set("material_index", np.array([cols.index(nm) for nm in colors], np.int32))
    me.polygons.foreach_set("use_smooth", np.array(smooths, dtype=bool))
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.dissolve_degenerate(bm, dist=0.000001, edges=list(bm.edges))
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(me)
    bm.free()
    me.update()
    ob = B.objects.new(label, me)
    trims.objects.link(ob)
    ob.parent = carrier
    ob["interior_92"] = True
    # Let each physical pointer pivot on its own spindle in the editable file.
    if name.startswith("Pointer"):
        xx = 52 if name.endswith("RPM") else -52
        centre = V(dial(xx, 0, 3.6)) * 0.001 - off
        for vert in me.vertices:
            vert.co -= centre
        ob.location = centre
        ob["rotation_axis_local"] = [0, c, sn]
    me.update()
C.view_layer.update()
B.objects["CZ32"]["edition"] = "1992 Twin Turbo • wraparound dash, T-bar trim, rear luggage deck and 98 mm dials"
S.camera = B.objects.get("View • dash") or S.camera
for a in C.screen.areas:
    if a.type != "VIEW_3D":
        continue
    space = a.spaces.active
    space.clip_start = 0.003
    space.clip_end = 200
    v = space.region_3d
    v.view_perspective = "PERSP"
    eye = V((0.253, 0.475, 0.979))
    target = V((0.119, -0.163, 0.72))
    v.view_location = target
    v.view_distance = (eye - target).length
    v.view_rotation = (target - eye).to_track_quat("-Z", "Y")
    space.lens = 44
    space.overlay.show_overlays = False
    space.shading.type = "SOLID"
    space.shading.light = "STUDIO"
    space.shading.color_type = "MATERIAL"
    space.shading.show_cavity = True
    space.shading.cavity_type = "BOTH"
for t in B.texts:
    if t.name.startswith("Read me"):
        t.clear()
        t.write("""1992 Nissan 300ZX Twin Turbo • 3D cockpit release
Collection 04c has the physical pods, grille slats, rotary switches, cluster, steering pad and both door cards.
The dash, pillars, door outlets, T-top strip, locking handles, sunshades and luggage deck are modelled trim.
The separate pointers in Instruments rotate in the game. Studio lamps and camera helpers are for review only.
The in-game close mesh is baked directly from this scene. No source texture photos or imported shaders.
""")
C.preferences.filepaths.save_version = 0
bpy.ops.object.select_all(action="DESELECT")
bpy.ops.wm.save_as_mainfile(filepath=str(D / "Z32-T-Roof.blend"), compress=True)
print("COCKPIT • Blender groups", len(data), "objects", len(B.objects), flush=True)

# Game export: one indexed opaque batch for the nearest/occupied Z only.
# This is built directly from the editable meshes. No draws per button,
# projected control images, animation clips or materials loaded by the game.
import time

start = time.monotonic()


def mapped(p):
    x, y, z = p[0], p[2], -p[1]
    return V((x * 1.0108, y * 1.25 / 1.251, -1.205 + (z + 1.22905) * 2.45 / 2.463582))


def cabin_part(o):
    if o.type != "MESH" or not o.parent:
        return False
    if o.name.startswith("Cabin • "):
        return "Mat and scuff" not in o.name
    return o.name in (
        "Trace • Cabin tub",
        "Trace • Console",
        "Trace • Door.LH",
        "Trace • Door.RH",
    )


def group_id(o):
    if o.name.endswith("Pointer • MPH"):
        return 6
    if o.name.endswith("Pointer • RPM"):
        return 7
    return {"Steering": 5, "Door.LH": 1, "Door.RH": 2}.get(o.parent.name, 0)


# Albedo, specular response and backlight. Dark colours remain readable
# in the closed interior. Only legends, segments and needles are illuminated.
finish = {
    "Graphite": "464750",
    "Alcantara": "494951",
    "Belt": "282832",
    "Boot leather": "36373d",
    "Button": "38393e",
    "Button red": "c23228",
    "Carpet": "34343a",
    "Charcoal insert": "41414a",
    "Charcoal satin": "51535b",
    "Dash": "3e4148",
    "Dash grain": "404148",
    "Dial glass": "202022",
    "Edge": "16171c",
    "Emboss": "585861",
    "Gauge face": "18191f",
    "Grey metal": "919297",
    "Ink": "eeeae0",
    "Italian black": "3a3b42",
    "Letter": "babbc1",
    "LCD": "c6eccd",
    "Low": "55bddb",
    "Moulding": "303239",
    "Nappa": "34353b",
    "Needle": "fe492e",
    "Pewter": "919295",
    "Piano": "1f2026",
    "Piping": "29292f",
    "Poly": "25252b",
    "Recess": "101016",
    "Roller": "616570",
    "Rubber trim": "1b1c22",
    "Seals": "1a1a20",
    "Seat panels": "414248",
    "Segment": "c6f1d2",
    "Smoked LCD": "1b2828",
    "Steer": "2e2d33",
    "Thread": "4a4950",
    "Yarn": "737078",
    "Screw": "929197",
    "Hamstring": "3b3d43",
    "Steel": "5a5e66",
    "Cut": "101114",
    "Weave": "202028",
    "Rubber": "28292a",
}


def style(n):
    tint = int(finish.get(n, "3a3b41"), 16)
    shine = (
        0.72
        if n in ("Pewter", "Steel", "Roller", "Grey metal", "Screw")
        else 0.08
        if n in ("Belt", "Alcantara", "Recess", "Piping", "Thread", "Ink", "Letter", "Dial glass", "Gauge face")
        else 0.46
        if n
        in ("Steer", "Piano", "Nappa", "Button", "Italian black", "Smoked LCD", "Charcoal satin", "Boot leather")
        else 0.25
    )
    glow = {
        "LCD": 0.96,
        "Ink": 0.52,
        "Segment": 0.96,
        "Letter": 0.25,
        "Needle": 0.98,
        "Low": 0.52,
        "Button red": 0.29,
    }.get(n, 0.0)
    return [n, tint, shine, glow]


points = []
normals = []
indices = []
palette = []
ids = []
marks = []
ranges = []
for o in sorted([q for q in B.objects if cabin_part(q)], key=lambda q: q.name):
    mesh = o.data
    mesh.calc_loop_triangles()
    verts = {}
    first = len(indices)
    begin = len(points)
    loc = [mapped(o.matrix_world @ p.co) for p in mesh.vertices]
    materials = [m.name[6:] for m in mesh.materials]
    group = group_id(o)
    for tri in mesh.loop_triangles:
        mat = materials[tri.material_index]
        if o.name.startswith("Trace • Door.") and mat != "Dash grain":
            continue
        if (
            o.parent.name.startswith("Seat.")
            and not o.name.endswith("Back panel and welt")
            and mat in ("Thread", "Yarn", "Piping")
        ):
            continue
        if mat not in palette:
            palette.append(mat)
        mi = palette.index(mat)
        for i, li in zip(tri.vertices, tri.loops):
            no = mesh.corner_normals[li].vector
            if no.length < 0.1:
                no = tri.normal
            if no.length < 0.1:
                no = V((0, 1, 0))
            n = tuple(round(a * 127) for a in (no.x, no.z, -no.y))
            key = (i, mi, n)
            if key not in verts:
                verts[key] = len(points)
                points.append(loc[i])
                normals.append(n)
                ids.append(mi)
                marks.append(group)
            indices.append(verts[key])
    if len(indices) > first:
        ranges.append([o.name, group, first, len(indices) - first, begin, len(points) - begin])
print(
    "COCKPIT • geometry",
    len(points),
    len(indices) // 3,
    "materials",
    len(palette),
    "missing",
    set(palette) - set(finish),
    flush=True,
)
# Short-range contact shading only. No directional light is baked in.
# Sample at shared smooth corners once, never occlude between moving parts
# at long range. Angled rays catch thin louvres, rocker gaps and stitching.
tree = BVHTree.FromPolygons(points, np.array(indices).reshape(-1, 3).tolist(), all_triangles=True)
rays = [
    V((cos(t) * r, sin(t) * r, sqrt(1 - r * r)))
    for r, k in ((0.47, 4), (0.854, 7))
    for t in np.arange(k) * tau / k + r
]
origin_z = -0.25
vert = bytearray()
for p, normal, mi, joint in zip(points, normals, ids, marks):
    n = V(normal).normalized()
    u = n.orthogonal().normalized()
    v = n.cross(u)
    shade = 0
    if style(palette[mi])[3] == 0 and not os.getenv("Z32_FAST"):
        origin = p + n * 0.00022
        for r in rays:
            hit = tree.ray_cast(origin, u * r.x + v * r.y + n * r.z, 0.043)[3]
            if hit is not None:
                shade += max(0.0, 1.0 - sqrt(hit / 0.043))
    ao = max(0.34, 1.0 - shade * 1.38 / len(rays))
    # Offset longitudinal storage to include the full luggage deck at 0.05 mm precision.
    p = (p.x, p.y, p.z - origin_z)
    vert.extend(struct.pack("<hhhbbbBBB", *(round(q * 20000) for q in p), *normal, mi, joint, round(255 * ao)))
metadata = {
    "revision": 2,
    "originZ": origin_z,
    "groups": ranges,
    "vertices": len(points),
    "indices": len(indices),
    "palette": [style(n) for n in palette],
    "credit": "VEHICLE-REFERENCE-RECORD.txt [z32]",
}
head = json.dumps(metadata, separators=(",", ":")).encode()
# Delta coding makes nearby indices small. Pad header for a uint32 view.
head += b" " * ((-len(head)) % 4)
buf = struct.pack("<4sI", b"Z32D", len(head)) + head + vert + np.diff(indices, prepend=0).astype("<i4").tobytes()
packed = zlib.compress(buf, 8)
(D / "z32-cockpit-v2.bin").write_bytes(packed)
print("COCKPIT • packed", len(packed), "bytes in", round(time.monotonic() - start, 1), "s", flush=True)
