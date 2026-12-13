# My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
"""Build just the coachwork template. Source, dependencies & license: see docs/features/meridian-driving.md."""

import base64
import hashlib
import io
import json
import struct
import sys
from pathlib import Path

import meshoptimizer as mo
import numpy as np
from PIL import Image
from scipy.spatial.transform import Rotation
from scipy.interpolate import PchipInterpolator, CubicSpline

if len(sys.argv) != 3:
    raise SystemExit(
        "usage: python3 tools/vehicles/bake-veloce.py CarConcept.glb client/js/render/veloce-shell.js"
    )
source = Path(sys.argv[1]).read_bytes()
if hashlib.sha256(source).hexdigest() != "c272098089d78c5cd9fd9f24ff50ee8acf8d932c55f2d55fc10adb6c8998966b":
    raise SystemExit("Use the documented CC BY CarConcept GLB")
json_length = struct.unpack_from("<i", source, 12)[0]
j = json.loads(source[20 : 20 + json_length])
buf = memoryview(source)[28 + json_length :]


def read(a):
    r = j["accessors"][a]
    v = j["bufferViews"][r["bufferView"]]
    t = {5126: "<f4", 5123: "<u2", 5125: "<u4"}[r["componentType"]]
    m = {"SCALAR": 1, "VEC2": 2, "VEC3": 3}[r["type"]]
    return np.frombuffer(
        buf, t, count=r["count"] * m, offset=v.get("byteOffset", 0) + r.get("byteOffset", 0)
    ).reshape(-1, m)


def getparts(i=0, base=np.eye(4)):
    # The SHA-pinned source stores the entire car under node 0.
    n = j["nodes"][i]
    if "matrix" in n:
        M = np.array(n["matrix"]).reshape(4, 4).T
    else:
        M = np.eye(4)
        M[:3, 3] = n.get("translation", [0, 0, 0])
        M[:3, :3] = Rotation.from_quat(n.get("rotation", [0, 0, 0, 1])).as_matrix() @ np.diag(
            n.get("scale", [1, 1, 1])
        )
    M = base @ M
    for child in n.get("children", []):
        yield from getparts(child, M)
    if "mesh" not in n:
        return
    for p in j["meshes"][n["mesh"]]["primitives"]:
        a = p["attributes"]
        P = read(a["POSITION"]) @ M[:3, :3].T + M[:3, 3]
        N = read(a["NORMAL"]) @ M[:3, :3].T
        yield i, n.get("name", "Wheel"), p["material"], P, N, read(p["indices"]).reshape(-1, 3), (
            read(a["TEXCOORD_1"]) if "TEXCOORD_1" in a else None
        ), M


parts = sorted(getparts(), key=lambda p: p[0])
# Bake contact shading into the vertices rather than shipping image maps.
img = j["images"][j["textures"][2]["source"]]
ao_view = j["bufferViews"][img["bufferView"]]
start = ao_view["byteOffset"]
ao = np.asarray(Image.open(io.BytesIO(buf[start : start + ao_view["byteLength"]])).convert("L"))


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


# Cage follows the network chassis. Open up the very narrow window band,
# taper both ends, pull in the door waist and keep tyre clearances circular.
belt = PchipInterpolator(
    [0, 0.12, 0.40, 0.74, 0.83, 0.905, 0.974, 1.035, 1.105, 1.15],
    [0.016, 0.127, 0.372, 0.662, 0.743, 0.805, 0.899, 1.038, 1.189, 1.257],
)
longitudinal = PchipInterpolator(
    [-2, -1.72, -1.314, -0.93, -0.61, 0, 0.995, 1.10, 1.4857, 1.876, 2.417],
    [-2.25, -1.736, -1.372, -0.995, -0.753, -0.137, 0.80, 0.908, 1.285, 1.626, 2.25],
)
# Return distances for the new Kamm tail and its ledge under the glass.
return_z = PchipInterpolator(
    [0, 0.14, 0.23, 0.31, 0.39, 0.48, 0.535, 0.6, 0.717, 0.763, 0.799, 0.84, 0.869, 0.908, 0.96, 1.04, 1.3],
    [
        2,
        2.094,
        2.14,
        2.164,
        2.195,
        2.208,
        2.19,
        2.147,
        2.148,
        2.157,
        2.203,
        2.224,
        2.182,
        2.03,
        1.72,
        1.49,
        1.22,
    ],
)


def shape(p):
    x, y, z = p.T
    ax = np.abs(x)
    side = smooth(0.52, 0.97, ax)
    haunch = np.exp(-(((z + 1.3) / 0.65) ** 2))
    fore = np.exp(-(((z - 1.51) / 0.52) ** 2))
    # Retain the shoulder crown and flares below the new glasshouse.
    h = belt(y) + side * (0.044 * haunch + 0.035 * fore - 0.031 * np.exp(-(((z - 0.23) / 0.79) ** 2))) * smooth(
        0.32, 0.9, y
    ) * (1 - smooth(0.93, 1.14, y))
    h -= 0.071 * smooth(1.46, 2.42, z) * smooth(0.24, 0.63, y)
    h += 0.025 * smooth(0.79, 1.05, y) * np.exp(-(((z + 1) / 0.55) ** 2))
    w = x * (0.786 + 0.017 * haunch + 0.008 * fore - 0.015 * np.exp(-(((z - 0.12) / 0.68) ** 2)))
    w += np.sign(x) * 0.055 * smooth(0.5, 0.9, ax) * smooth(0.9, 1.10, y) * (1 - smooth(1.10, 1.16, ax))
    w -= np.sign(x) * 0.041 * smooth(1.112, 1.17, ax)
    length = longitudinal(z)
    # Shift the upper flange forward to the new cowl.
    length += 0.036 * smooth(0.83, 1.11, y) * smooth(-0.30, 0.45, z)
    # Replace the stock spherical tail with a concave, cut-off stern. Use
    # transverse curves for the roll into the haunch and an inboard reveal.
    u = np.abs(w)
    target = -return_z(h) + 0.102 * u * u + 0.215 * u**6
    f = smooth(1.42, 1.71, -z) * (1 - smooth(0.70, 0.906, u)) * (1 - smooth(0.952, 1.08, h))
    length = mix(length, target + 0.22 * (z + 1.9), 0.94 * f)
    # Preserve the arch and add overhang outside the cut plane.
    length -= 0.084 * smooth(1.698, 1.82, -z) * smooth(0.70, 0.906, u)
    # Carry the flared wing forward of the front tyre and put both
    # openings on rounder arcs, moving all adjoining panels together.
    length += 0.037 * smooth(0.64, 0.85, u) * np.exp(-(((length - 1.61) / 0.276) ** 2))
    length -= 0.016 * smooth(0.64, 0.84, u) * np.exp(-(((length + 1.76) / 0.232) ** 2))
    h -= (
        0.011
        * smooth(0.62, 0.826, u)
        * smooth(0.3, 0.71, h)
        * (np.exp(-(((length + 1.369) / 0.281) ** 2)) + np.exp(-(((length - 1.289) / 0.295) ** 2)))
    )
    return np.column_stack([w, h, np.minimum(length, 2.25)])


def transform(p, n):
    # Transform the donor's surface normals by the inverse transpose of the
    # local cage derivative; never average normals over a door or panel gap.
    J = np.stack([(shape(p + v) - shape(p - v)) / 0.0002 for v in np.eye(3) * 0.0001], axis=1)
    N = (np.linalg.pinv(J) @ n[..., None])[..., 0]
    N = N / np.maximum(1e-8, np.linalg.norm(N, axis=1, keepdims=True))
    return shape(p), N


def half(P, N, F, T):
    # Clip at the centre plane rather than deleting straddling triangles.
    P = P.copy()
    P[np.abs(P[:, 0]) < 0.001, 0] = 0
    a = np.column_stack([P, N, T if T is not None else np.zeros((len(P), 2))])
    x = P[F, 0]
    positive = np.all(x >= 0, axis=1)
    pf = F[positive & np.any(x > 0, axis=1)]
    extra = []
    faces = []
    for tri in a[F[np.any(x < 0, axis=1) & np.any(x > 0, axis=1)]]:
        cut = []
        for start, end in zip(tri, np.roll(tri, -1, axis=0)):
            if start[0] >= 0:
                cut.append(start)
            if start[0] * end[0] < 0:
                cut.append(mix(start, end, -start[0] / (end[0] - start[0])))
        b = len(a) + len(extra)
        extra.extend(cut)
        faces.extend([b, b + i, b + i + 1] for i in range(1, len(cut) - 1))
    if faces:
        a = np.vstack([a, extra])
        pf = np.vstack([pf, faces])
    indices, inv = np.unique(pf, return_inverse=True)
    a = a[indices]
    # Merge UV-only splits, retaining true normal breaks.
    _, sel, inv2 = np.unique(a[:, :6].round(5), axis=0, return_index=True, return_inverse=True)
    a = a[sel]
    return a[:, :3], a[:, 3:6], inv2[inv.reshape(-1, 3)], a[:, 6:8]


def simplify(P, N, F, shade, count):
    P = P.astype("f4", order="C")
    N = N.astype("f4", order="C")
    indices = F.ravel().astype("u4")
    out = np.empty_like(indices)
    if count < len(F):
        k = mo.simplify(
            out, indices, P, target_index_count=count * 3, target_error=0.15, options=mo.SIMPLIFY_PRUNE
        )
        indices = out[:k]
    # Reorder around the post-transform vertex cache and remove unused vertices.
    out = np.empty_like(indices)
    mo.optimize_vertex_cache(out, indices, vertex_count=len(P))
    ix, first, ids = np.unique(out, return_index=True, return_inverse=True)
    order = np.argsort(first)
    ix = ix[order]
    return P[ix], N[ix], np.argsort(order)[ids].reshape(-1, 3), shade[ix]


# node : (target faces in the stored half, material family).
# 0 paint, 1 glazing, 2 dark, 3 charcoal, 4 gunmetal, 5 interior insert,
# 6 mirror, 7 trim, 8 door paint, 9 door glass, 10 hood, 11 red, 12 white
groups = {
    0: (100, 2),
    11: (118, 2),
    34: (780, 0),
    36: (101, 2),
    42: (182, 0),
    43: (649, 3),
    44: (948, 0),
    45: (75, 2),
    46: (53, 2),
    47: (74, 10),
    48: (52, 2),
    49: (84, 12),
    65: (660, 8),
    66: (24, 5),
    67: (130, 2),
    68: (90, 3),
    69: (48, 5),
    70: (25, 5),
    71: (26, 4),
    72: (184, 8),
    # The door mirrors are built at full resolution in wing-mirrors.js.
    # Exclude the old separate glass, cap and lower bowl (75, 76, 79).
}


# Each group uses fixed point positions (0.1 mm), snorm8 normals and 8-bit
# AO. Triangles are zig-zag delta coded to avoid shipping a decoder library.
def pack(P, N, F, S, mat, door):
    global total
    total += len(F)
    header = struct.pack("<BBHH", mat, door, len(P), len(F))
    pos = np.rint(P * 10000).astype("<i2")
    normals = np.rint(np.clip(N, -1, 1) * 127).astype("i1")
    shade = np.rint(S * 255).astype("u1")
    prev = 0
    indices = bytearray()
    for k in F.ravel().tolist():
        d = k - prev
        prev = k
        code = (d << 1) ^ (d >> 31)
        if code > 127:
            indices.append((code & 127) | 128)
            code >>= 7
        indices.append(code)
    return header + pos.tobytes() + normals.tobytes() + shade.tobytes() + indices


# Build the whole canopy on two smooth, continuous surfaces rather than
# independently decimating each glass, gasket and strip of painted metal.
# Coordinates in metres, z points forward. The front/back lights share a
# cambered longitudinal spine; side lights share an outward bow and rake.
spine = CubicSpline(
    [-1.96, -1.74, -1.40, -1.09, -0.856, -0.63, -0.381, -0.13, 0.155, 0.53, 1.03, 1.45, 1.55],
    [0.866, 0.938, 1.066, 1.174, 1.227, 1.252, 1.258, 1.248, 1.199, 1.076, 0.872, 0.721, 0.689],
)
sill = CubicSpline(
    [-2.17, -1.90, -1.60, -1.30, -1.113, -0.945, -0.70, -0.46, -0.12, 0.23, 0.53, 0.81, 1.02, 1.3],
    [0.866, 0.897, 0.929, 0.945, 0.943, 0.924, 0.881, 0.847, 0.818, 0.798, 0.791, 0.791, 0.79, 0.787],
)
side_top = CubicSpline(
    [
        -1.78,
        -1.62,
        -1.505,
        -1.375,
        -1.283,
        -1.216,
        -1.12,
        -0.89,
        -0.652,
        -0.395,
        -0.102,
        0.198,
        0.491,
        0.702,
        0.798,
        0.99,
        1.142,
    ],
    [
        0.864,
        0.871,
        0.88,
        0.89,
        0.911,
        0.944,
        0.998,
        1.118,
        1.177,
        1.192,
        1.166,
        1.092,
        0.963,
        0.845,
        0.791,
        0.738,
        0.723,
    ],
)
width = CubicSpline(
    [-1.62, -1.30, -0.92, -0.64, -0.40, -0.04, 0.38, 0.79, 1.072],
    [0.557, 0.539, 0.523, 0.516, 0.516, 0.531, 0.576, 0.634, 0.664],
)
# Arc of the lower windscreen edge and rear window. Modest cross-car
# curvature prevents a saddle or centre seam in either reflected image.
sweep = CubicSpline([-1.62, -1.18, -0.64, 0.036, 0.481, 1.072], [-0.176, -0.093, -0.022, 0.078, 0.211, 0.362])


def canopy(x, z):
    return spine(z) - x * x * (0.083 + 0.046 * z + 0.028 * z * z)


def screen(t, u):
    x = u * width(t)
    z = t + sweep(t) * (1 - u * u)
    return np.stack([x, canopy(x, z), z], axis=-1)


def side_x(y, z):
    h = y - 0.802
    return 0.726 - 0.243 * h - 0.179 * h * h - 0.008 * z + 0.012 * z * z


def lateral(z, y, pad=0):
    return np.stack([side_x(y, z) + pad, y, z], axis=-1)


def skin(rows, cols, surface, mat, door=False, reverse=False):
    # Tessellate independently in both directions. Differentiate the
    # original smooth surface, not the coarse triangles in the runtime mesh.
    u, v = np.meshgrid(rows, cols, indexing="ij")
    P = surface(u, v)
    step = 1.0e-5
    du = surface(u + step, v) - surface(u - step, v)
    dv = surface(u, v + step) - surface(u, v - step)
    norm = np.cross(du, dv)
    N = norm / np.maximum(1.0e-18, np.linalg.norm(norm, axis=2, keepdims=True))
    stride = len(cols)
    i = np.arange(u.size).reshape(u.shape)[:-1, :-1].ravel()
    F = np.vstack(
        [np.stack([i, i + stride, i + stride + 1], axis=1), np.stack([i, i + stride + 1, i + 1], axis=1)]
    )
    if reverse:
        N = -N
        F = F[:, ::-1]
    data.extend(pack(P.reshape(-1, 3), N.reshape(-1, 3), F, np.ones(u.size), mat, int(door)))


def glasshouse():
    # Stations are shared with the paint rails so the silhouette and the
    # aperture agree to the last quantization step, including when viewed edge-on.
    stations = np.array(
        [
            -1.765,
            -1.695,
            -1.62,
            -1.543,
            -1.413,
            -1.318,
            -1.216,
            -1.12,
            -1.01,
            -0.89,
            -0.775,
            -0.649,
            -0.628,
            -0.515,
            -0.369,
            -0.228,
            -0.102,
            0.036,
            0.174,
            0.306,
            0.431,
            0.546,
            0.642,
            0.726,
            0.798,
            0.894,
            0.993,
            1.072,
        ]
    )

    def span(a, b):
        return stations[(stations >= a) & (stations <= b)]

    cross = np.linspace(0, 1, 9)
    for a, b, m in [(-1.62, -0.649, 1), (-0.649, 0.036, 3), (0.036, 1.072, 1)]:
        skin(span(a, b), cross, screen, m)

    def seal(z, u, edge):
        p = screen(z, u)
        p[..., 1] += 0.002
        p[..., 0] -= edge * 0.001
        return p

    for a, b in [(-1.62, -0.649), (0.036, 1.072)]:
        skin(span(a, b), [0.972, 1], lambda t, u: seal(t, u, 1), 2)
        for end, k in [(a, 1), (b, -1)]:
            skin([0, 0.021], cross, lambda t, u: seal(end + k * t, u, 0), 2, reverse=k < 0)

    # Blend roof edge to the side daylight opening. Width and crease
    # radius are independent so the shoulder can widen without a kink.
    def outer_x(z):
        # Tuck the heel of the rear pillar under the crown of the fender.
        return side_x(side_top(z), z) - 0.095 * (1 - smooth(-1.77, -1.216, z))

    def rail(z, u):
        x = width(z)
        top = canopy(x, z)
        bottom = side_top(z)
        end = outer_x(z)
        a = np.pi * u * 0.5
        return np.stack([x + (end - x) * np.sin(a), top + (bottom - top) * (1 - np.cos(a)), z], axis=-1)

    skin(stations, [0, 0.25, 0.5, 0.74, 1], rail, 0)

    # Black rubber reveal under each cantrail. It belongs to the body;
    # the moving door carries its own glass and vertical seal.
    def reveal(z, t):
        return lateral(z, side_top(z) - 0.024 * t, -0.036 * t + 0.0005)

    skin(span(-1.216, 0.798), [0, 1], reveal, 2)

    def fan(z, t):
        return lateral(z, mix(sill(z) - 0.007, side_top(z), t))

    for a, b, m, door in [(-1.216, -0.649, 1, False), (-0.649, -0.628, 2, True), (-0.628, 0.798, 9, True)]:
        zs = span(a, b)
        skin(zs, np.linspace(0, 1, 6), fan, m, door, reverse=True)
        for bottom in [True, False]:

            def gasket(z, t):
                height = side_top(z) - sill(z) + 0.007
                w = np.minimum(0.016, height * 0.49)
                y = sill(z) - 0.007 + t * w if bottom else side_top(z) - t * w
                return lateral(z, y, 0.0025)

            skin(zs, [0, 1], gasket, 2, door, reverse=bottom)
    # Returns at the rear buttress and the nose of the A-pillar.
    for a, b in [(-1.765, -1.216), (0.798, 1.072)]:
        skin(
            span(a, b),
            [0, 1],
            lambda z, u: np.stack([outer_x(z) - u * 0.022, side_top(z) - u * 0.066, z], axis=-1),
            0,
        )
    for edge, heel, sign in [(-1.62, -1.765, -1), (1.072, 1.072, 1)]:

        def cowl(t, u):
            p = screen(edge + 0 * t, u)
            p[..., 1] -= t * 0.064
            p[..., 2] += sign * t * 0.064
            return p

        skin([0, 1], cross, cowl, 2, reverse=sign < 0)

        def corner(t, u):
            p = rail(heel + 0 * t, u)
            p[..., 1] -= t * 0.075
            p[..., 2] += sign * t * 0.047
            return p

        skin([0, 1], [0, 0.25, 0.5, 0.74, 1], corner, 0, reverse=sign < 0)

    # Turn the last row of the shelf under the painted lip.
    def deck(t, u):
        p = screen(-1.62 + 0 * t, u)
        p[..., 1] = mix(p[..., 1] - 0.008, 0.891 - 0.007 * u * u, t) - 0.035 * np.maximum(0, t - 1.0) / 0.08
        p[..., 2] = mix(p[..., 2], -1.973 + 0.168 * u * u, t)
        p[..., 0] += t * 0.051 * u
        return p

    skin([0, 0.56, 1, 1.08], cross, deck, 2, reverse=True)

    # Complete the painted flanges behind the A-pillars.
    def flange(z, u):
        x = 0.685 + u * 0.067
        return np.stack([x, sill(z) - 0.002 - 0.004 * u * u, z], axis=-1)

    skin([0.855, 0.958, 1.025, 1.097], [0, 0.5, 1], flange, 0)

    # The interior edging is continuous below the glass lip, not three
    # floating pieces of trim viewed from within the cockpit.
    def lining(z, u):
        x = width(z)
        left = canopy(x, z)
        right = side_top(z)
        return np.stack([mix(x - 0.016, outer_x(z) - 0.006, u), mix(left - 0.004, right - 0.018, u), z], axis=-1)

    skin(stations, [0, 1], lining, 2, reverse=True)


# A fairing buck for the exterior sheet metal. Each station specifies
# z, width at the character line, x/y of shoulder crown and section depth.
# Use the same transverse curvature on the door and the adjoining wings.
profiles = np.array(
    [
        [-2.22, 0.416, 0.24, 0.862, 0.266],
        [-2.083, 0.712, 0.451, 0.87, 0.267],
        [-1.957, 0.84, 0.556, 0.891, 0.257],
        [-1.77, 0.879, 0.601, 0.912, 0.249],
        [-1.524, 0.895, 0.669, 0.931, 0.219],
        [-1.329, 0.896, 0.711, 0.945, 0.209],
        [-1.152, 0.891, 0.718, 0.944, 0.22],
        [-0.931, 0.875, 0.708, 0.924, 0.221],
        [-0.706, 0.843, 0.701, 0.883, 0.185],
        [-0.42, 0.836, 0.682, 0.846, 0.155],
        [-0.09, 0.837, 0.674, 0.82, 0.144],
        [0.27, 0.846, 0.676, 0.804, 0.137],
        [0.592, 0.853, 0.678, 0.797, 0.127],
        [0.843, 0.86, 0.691, 0.795, 0.12],
        [1.063, 0.873, 0.737, 0.798, 0.107],
        [1.259, 0.876, 0.745, 0.798, 0.096],
        [1.407, 0.874, 0.724, 0.783, 0.097],
        [1.56, 0.859, 0.648, 0.737, 0.122],
        [1.682, 0.822, 0.559, 0.685, 0.148],
        [1.77, 0.781, 0.462, 0.648, 0.164],
        [1.91, 0.728, 0.326, 0.582, 0.205],
        [2.043, 0.633, 0.218, 0.51, 0.189],
        [2.132, 0.551, 0.124, 0.455, 0.147],
        [2.25, 0.299, 0.04, 0.352, 0.079],
    ]
)
buck = CubicSpline(profiles[:, 0], profiles[:, 1:])


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def shoulder(z, t):
    w, l, h, d = buck(z).T
    return np.stack([l + (w - l) * np.sin(t), h - d * (1 - np.cos(t)), z], axis=1)


def fair(i, P, N, S):
    x, y, z = P.T
    w, l, h, d = buck(z).T
    # Project in section space rather than averaging normals across a
    # shut line. The first derivative of the loft is shared on both sides.
    t = np.arctan2(np.maximum(0, x - l) / (w - l), np.maximum(0, y - h + d) / d)
    Q = shoulder(z, t)
    e = 0.0001
    tangent = shoulder(z + e, t) - shoulder(z - e, t)
    radial = shoulder(z, t + e) - shoulder(z, t - e)
    ref = unit(np.cross(tangent, radial))
    # Continue the tangent through the inflection along the waist. A
    # clamp to vertical here maps the whole horizon to a single triangle.
    rise = y - (h - d)
    slope = (w - l) / (d * d)
    ny = rise * slope
    ny = np.where(ny < 0, 0.134 * np.tanh(ny / 0.134), ny)
    flank = unit(
        np.stack([np.ones_like(x), ny, -buck(z, 1)[:, 0] - ny * (buck(z, 1)[:, 2] - buck(z, 1)[:, 3])], axis=1)
    )
    ref = unit(mix(flank, ref, smooth(0.028, 0.11, rise)[:, None]))
    # Limit changes near the return on each arch, the narrow wheel
    # reveals, the nose cutline and the lower door break.
    outer = smooth(-2.047, -1.915, z) * (1 - smooth(1.742, 1.965, z))
    influence = outer * smooth(0.204, 0.347, y) * smooth(l - 0.032, l + 0.012, x)
    gain = smooth(0.01, 0.142, y - (h - d)) * (1 - smooth(0.026, 0.069, np.linalg.norm(P - Q, axis=1)))
    P = mix(P, Q, (influence * gain * 0.675)[:, None])
    N = unit(mix(N, ref, influence[:, None]))
    S = mix(S, np.full_like(S, 0.987), influence)
    if i == 34:
        # Ease the return below the trailing lip. The radiused corner and
        # the panel sweeping below the lenses have the same highlight.
        roll = CubicSpline(
            [0.28, 0.36, 0.45, 0.50, 0.55, 0.62, 0.71, 0.765, 0.795, 0.847, 0.902, 0.94],
            [-0.24, -0.29, -0.138, 0.053, 0.228, 0.269, 0.052, 0.12, 0.363, 0.852, 1.43, 1.91],
        )
        # Leave the separate painted lip proud of its mounting surface.
        shelf = smooth(1.783, 1.916, -z) * (1 - smooth(0.417, 0.623, x))
        P[:, 1] = mix(y, np.minimum(y, 0.854), shelf)
        r = roll(np.clip(y + 0.072 * x**6, 0.28, 0.94))
        bend = 0.211 * x + 1.52 * x**5 + 6.6 * x**11
        fall = smooth(0.694, 0.89, y + 0.053 * x**6)
        target = unit(np.stack([bend * (1 - 0.37 * fall), r + 2.08 * fall, -np.ones_like(x)], axis=1))
        blend = smooth(1.875, 2.017, -z + 0.27 * x**6) * smooth(0.28, 0.359, y)
        N = unit(mix(N, target, blend[:, None]))
        S = mix(S, np.full_like(S, 0.985), blend)
    if i == 44:
        # Symmetric bonnet with a rolled crown rather than an irregular
        # pinched ridge along the extractor.
        center = CubicSpline(
            [1, 1.22, 1.39, 1.55, 1.69, 1.80, 1.92, 2.06, 2.165, 2.26],
            [0.796, 0.775, 0.731, 0.693, 0.648, 0.609, 0.562, 0.491, 0.43, 0.364],
        )

        def bonnet(x, z):
            _, l, h, _ = buck(z).T
            fraction = np.minimum(1, x / np.maximum(0.17, l))
            v = smooth(0.18, 0.972, fraction)
            return (1 - v) * center(z) + v * h

        cover = unit(
            np.stack(
                [
                    bonnet(x - e, z) - bonnet(x + e, z),
                    np.full_like(x, 2 * e),
                    bonnet(x, z - e) - bonnet(x, z + e),
                ],
                axis=1,
            )
        )
        gain = (
            (1 - smooth(l - 0.011, l + 0.045, x)) * smooth(-0.31, 0.1, N[:, 1]) * (1 - smooth(1.997, 2.117, z))
        )
        N = unit(mix(N, cover, gain[:, None]))
        P[:, 1] = mix(P[:, 1], bonnet(x, z), gain * 0.5)
        S = mix(S, np.full_like(S, 0.98), gain * 0.785)
    return P, N, S


def refine(P, N, F, S):
    # Long diagonal edges otherwise interpolate shoulder highlights right
    # across the belt crease. Bisect selected edges in *both* incident
    # triangles before projecting them, so no T-junctions are introduced.
    pairs = np.unique(np.sort(np.concatenate((F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]])), axis=1), axis=0)
    a, b = pairs.T
    delta = (P[a] - P[b]) * [0.96, 1.25, 0.79]
    length = np.linalg.norm(delta, axis=1)
    center = (P[a] + P[b]) / 2
    keep = (length > 0.135) & (center[:, 1] > 0.368) & (center[:, 2] > -2.031) & (center[:, 2] < 2.064)
    a, b = pairs[keep].T
    if not len(a):
        return P, N, F, S
    mid = {(u, v): idx + len(P) for idx, (u, v) in enumerate(zip(a, b))}
    faces = []
    for tri in F:
        todo = [tri]
        while todo:
            face = todo.pop()
            for k in range(3):
                u, v, w = face[k], face[(k + 1) % 3], face[(k + 2) % 3]
                point = mid.get((min(u, v), max(u, v)))
                if point is not None:
                    todo.extend([(u, point, w), (point, v, w)])
                    break
            else:
                faces.append(face)

    def split(values):
        return np.concatenate([values, (values[a] + values[b]) * 0.5])

    return split(P), unit(split(N)), np.array(faces), split(S)


data = bytearray()
total = 0
glasshouse()
for i, name, m, P, N, F, T, M in parts:
    if i not in groups:
        continue
    count, mat = groups[i]
    if i in [11, 36, 67] and m == 0:
        continue  # redundant lining faces
    P, N, F, T = half(P, N, F, T)
    if len(P) == 0:
        continue
    P, N = transform(P, N)
    # Give both outer places proper footwells. The donor has a central
    # driver, a bulky overhead console and separate raised passenger tubs.
    if i == 0:
        low = (
            (1 - smooth(0.145, 0.28, P[:, 1]))
            * (1 - smooth(0.54, 0.725, P[:, 0]))
            * (1 - smooth(1.08, 1.39, np.abs(P[:, 2])))
        )
        P[:, 1] = mix(P[:, 1], 0.033 + P[:, 1] * 0.056, low)
    # Recess both armrests and trim the inner cards for a wider cabin.
    # Preserve all the hinge edges on the outer skin.
    if 66 <= i <= 71:
        P[:, 0] += 0.042 * (1 - smooth(0.613, 0.685, P[:, 0]))
    S = (
        ao[(ao.shape[0] * T[:, 1]).astype(int) % ao.shape[0], (ao.shape[1] * T[:, 0]).astype(int) % ao.shape[1]]
        / 255
    ) ** 1.8
    if mat == 12:
        S[:] = 1
    elif mat in [0, 8]:
        S = 0.76 + 0.24 * S
    else:
        S = 0.32 + 0.68 * S
    if i in [34, 36, 42]:
        # Discard the old pillars and hatch. Retain only the lower
        # structure and relieve the flange beneath the new window seals.
        y = sill(P[:, 2])
        keep = np.min((P[:, 1] - y)[F], axis=1) < 0.001
        F = F[keep]
        P[:, 1] = np.minimum(P[:, 1], y)
    # Inboard returns must stay behind the fairing, even where the
    # detail mesh and the outside skin have different tessellations.
    if i == 11:
        P[:, 0] -= 0.016 * smooth(0.756, 0.88, P[:, 2]) * smooth(0.45, 0.58, P[:, 1])
    if i == 36:
        P[:, 1] = np.minimum(P[:, 1], 0.843 + 0.125 * smooth(0.41, 0.74, P[:, 0]))
    P, N, F, S = simplify(P, N, F, S, count)
    if i in [34, 42, 44, 65]:
        P, N, F, S = refine(P, N, F, S)
        P, N, S = fair(i, P, N, S)
    if i == 72:
        S *= 0.777
        x, y, z = P.T
        normal = np.stack([np.ones_like(x), -0.2 + 0.21 * np.sin(y * 14), 0.022 - 0.06 * z], axis=1)
        N = mix(N, normal, (smooth(0.21, 0.662, N[:, 0]) * 0.86)[:, None])
        N = N / np.maximum(1.0e-6, np.linalg.norm(N, axis=1, keepdims=True))
    data += pack(P, N, F, S, mat, int(i >= 65))

print("stored half", total, "faces", len(data), "bytes")
header = """// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Geometry data below: adapted from Car Concept, Eric Chadwick / Darmstadt Graphics Group GmbH, © 2024.
// CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ — shaped, stripped, mirrored and decimated.
// Source: https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept
// Generated by tools/vehicles/bake-veloce.py. No logos or source textures included.
"""
Path(sys.argv[2]).write_text(header + "export const shell = '" + base64.b64encode(data).decode() + "';\n")
