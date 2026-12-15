# My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
"""Offline orthographic baking of our modelled dials, buttons and lettering.
Run via bake-z32.mjs. Requires Python 3, numpy and Pillow. No photo inputs.
"""
import io
import json
import struct
import sys
import numpy as np
from PIL import Image, ImageDraw

data = open(sys.argv[1], "rb").read()
size = struct.unpack_from("<I", data, 12)[0]
scene = json.loads(data[20:20 + size])
nodes = scene["nodes"]
parents = {c: i for i, n in enumerate(nodes) for c in n.get("children", [])}


def values(index, columns):
    a = scene["accessors"][index]
    v = scene["bufferViews"][a["bufferView"]]
    pos = 28 + size + v.get("byteOffset", 0) + a.get("byteOffset", 0)
    fmt = {5123: "<u2", 5125: "<u4", 5126: "<f4"}[a["componentType"]]
    return np.frombuffer(data, fmt, a["count"] * columns, pos).reshape(-1, 3)


def origin(i):
    t = np.array(nodes[i].get("translation", [0., 0., 0.]))
    return t + origin(parents[i]) if i in parents else t


# Undo the sweep and rake of each console surface in mm before projection.
def project(name, x, y, z):
    if name == "radio":
        u = -x / (1 + .00042 * (y - 670))
        return u, y, 111 + .972 * (y - 554) - .00014 * u * u - z
    if name in ("air", "lights"):
        s = -1 if name == "air" else 1
        u = 357 + s * (208 - .084 * (y - 782)) - x
        return u, y, 147 + .305 * (y - 771) + .18 * s * u - z
    if name == "dials":
        return 357 - x, y, 252 + .666 * (y - 748) - z
    if name == "gear":
        return 6 - x, z - 48, y
    if name == "horn":
        return 356 - x, y, -z
    return x, y, -z


def panel(name, item):
    left, top, w, h, span, low, high, parts = item
    img = Image.new("RGB", (w * 2, h * 2), (31, 32, 37))
    pen = ImageDraw.Draw(img)
    polys = []
    for i, node in enumerate(nodes):
        if node["name"] not in parts:
            continue
        for a in scene["meshes"][node["mesh"]]["primitives"]:
            material = scene["materials"][a["material"]]
            color = material["pbrMetallicRoughness"].get("baseColorFactor", [1, 1, 1])
            rgb = (np.array(color[:3]) ** (1 / 2.2)) * 255
            idx = values(a["indices"], 1)
            attr = a["attributes"]
            p = (values(attr["POSITION"], 3) + origin(i)) * 1000
            u, v, d = project(name, *p.T)
            xy = np.stack([(u / span + .5) * 2 * w, (high - v) / (high - low) * 2 * h], 1)
            normal = values(attr["NORMAL"], 3)[idx].mean(1)
            factor = .89 + .39 * np.abs(normal @ [.31, .78, -.54])
            color = np.clip(factor[:, None] * rgb, 0, 255).astype(int)
            polys.extend(zip(d[idx].mean(1), xy[idx].reshape(-1, 6).tolist(), color.tolist()))
    if not polys:
        raise ValueError("missing control group: " + name)
    for depth, points, col in sorted(polys, key=lambda p: p[0]):
        pen.polygon(points, fill=tuple(col))
    sheet.paste(img.resize((w, h), Image.Resampling.LANCZOS), (left, top))


sheet = Image.new("RGB", (1024, 512), "white")
for key, rect in json.load(sys.stdin).items():
    panel(key, rect)
# A ribbed diffuser, sampled across the curved front and rear lamp geometry.
pen = ImageDraw.Draw(sheet)
for x in range(512):
    for y in range(72):
        v = round(230 + 13 * np.cos(.72 * x) + 9 * np.cos(1.07 * y) - .012 * (y - 32)**2)
        pen.point((x + 496, y + 422), (v, v, v))
sheet.save(sys.stdout.buffer, format="JPEG", quality=92, subsampling=0)
