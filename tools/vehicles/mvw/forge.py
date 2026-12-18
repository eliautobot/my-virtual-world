# My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
"""Small lofting tools for the Studio fleet. Millimetres; local +Z points out of a panel.
Bake evaluated Blender vertices, including lamp circuits and rig weights, to four streams."""

import bpy, math, numpy as np, os, sys, json, struct, gzip
from pathlib import Path
from mathutils import Vector, Matrix
from math import cos, sin, pi, tau, sqrt
from contextlib import contextmanager
from functools import lru_cache

root = Path(__file__).resolve().parent
dark = 0x0C1016
black = 0x151A22
rubber = 0x23272E
grey = 0x373E49
satin = 0x788591
steel = 0xBECBD4
silver = 0xE0E7EB
champagne = 0xB68C52
smoke = 0x30485C
ice = 0xD2F6FF
red = 0xE52832
blue = 0x468DEA
ruby = 0x8C1026
amber = 0xFF9F25
white = 0xF6F5E9
# Material hints for close fragment shader.
MATTE, ALLOY, GLASS, HIDE, CLOTH, CARBON, WOOD, LED = range(8)


# New finish indices extend the native surface codes. Wheel alloy uses the
# same response as the small machined pieces inside. Keep rubber dielectric.
PERF, SUEDE, QUILT, FLUTE, THREAD, SOFT, TYRE, PIANO = range(8, 16)
# Profile name, metallic, roughness, top coat, micro relief (metres)
SURFACES = [
    ("Injection moulding", 0, 0.58, 0, 0.000065),
    ("Machined alloy", 0.89, 0.26, 0.13, 0.000008),
    ("Optical polycarbonate", 0.08, 0.135, 0.52, 0),
    ("Tumbled hide", 0, 0.448, 0.075, 0.00014),
    ("Basketweave", 0, 0.84, 0, 0.00021),
    ("Carbon twill", 0.23, 0.273, 0.42, 0.000057),
    ("Open pore walnut", 0, 0.352, 0.29, 0.000061),
    ("Instrument ink", 0, 0.335, 0.08, 0),
    ("Ventilated hide", 0, 0.496, 0.046, 0.000148),
    ("Microsuede", 0, 0.795, 0, 0.00011),
    ("Diamond leather", 0, 0.441, 0.072, 0.00014),
    ("Pleated leather", 0, 0.458, 0.053, 0.00014),
    ("Lockstitch", 0, 0.74, 0, 0.00018),
    ("Soft touch urethane", 0, 0.61, 0, 0.00009),
    ("Vulcanised rubber", 0, 0.736, 0, 0.00013),
    ("Piano lacquer", 0.075, 0.161, 0.64, 0),
    ("Metallic basecoat", 0.385, 0.292, 0.81, 0.000002),
    ("Laminated glass", 0.09, 0.115, 0.33, 0),
]


def bake_contact(batches):
    """Short-range visibility at rest. Exclude glazing, keep spinning hubs apart from the shell.
    Store a separate point field: a dark seam should survive a custom paint or seat tint."""
    from mathutils.bvhtree import BVHTree

    for subset in ((0, 1), (3,)):
        items = [(i, o.data) for i, o in batches if i in subset]
        vertices = []
        faces = []
        for i, me in items:
            off = len(vertices)
            vertices.extend(v.co[:] for v in me.vertices)
            faces.extend(tuple(k + off for k in p.vertices) for p in me.polygons)
        tree = BVHTree.FromPolygons(vertices, faces, all_triangles=True)
        ray = tree.ray_cast
        # Fibonacci hemisphere, cosine weighted. Fixed orientation across coincident points.
        samples = 24
        dirs = []
        for j in range(samples):
            u = (j + 0.5) / samples
            t = j * 2.39996323
            dirs.append(Vector((cos(t) * sqrt(u), sin(t) * sqrt(u), sqrt(1 - u))))
        for i, me in items:
            n = len(me.vertices)
            raw = np.empty(n, dtype="f")
            no = np.empty((n, 3), dtype="f")
            if me.has_custom_normals:
                cn = np.empty((len(me.loops), 3), "f")
                ids = np.empty(len(me.loops), "i")
                me.corner_normals.foreach_get("vector", cn.ravel())
                me.loops.foreach_get("vertex_index", ids)
                no.fill(0)
                no[ids] = cn
            else:
                me.vertices.foreach_get("normal", no.ravel())
            # A smaller radius avoids shadows from an open door appearing on the seat, or
            # from a rotating spoke on the ground. A separate scale shades the larger cabin.
            radius = 0.114 if i == 3 else 0.132 if i == 0 else 0.236
            for k, pt in enumerate(me.vertices):
                normal = Vector(no[k])
                if normal.length_squared < 0.1:
                    raw[k] = 1
                    continue
                origin = pt.co + normal * 0.0018
                rot = normal.to_track_quat("Z", "Y").to_matrix()
                occlusion = 0.0
                for d in dirs:
                    dist = ray(origin, rot @ d, radius)[3]
                    if dist is not None:
                        occlusion += 1 - (dist / radius) ** 0.62
                # The road builder uses double-sided ribbons. Test both hemispheres on
                # reference panels, otherwise a back-wound wood strip bakes pitch black.
                if me.has_custom_normals and occlusion > samples * 0.36:
                    opposite = 0.0
                    origin = pt.co - normal * 0.0018
                    for direction in dirs:
                        dist = ray(origin, -(rot @ direction), radius)[3]
                        if dist is not None:
                            opposite += 1 - (dist / radius) ** 0.62
                    occlusion = min(occlusion, opposite)
                raw[k] = max(0.15, 1 - occlusion * 1.09 / samples)
            # Smooth stochastic variation locally; never smear across a seam or hard edge.
            idx = np.empty((len(me.edges), 2), dtype="i")
            me.edges.foreach_get("vertices", idx.ravel())
            a, h = idx.T
            ok = (no[a] * no[h]).sum(1) > 0.55
            a, h = a[ok], h[ok]
            t = np.r_[a, h]
            s = np.r_[h, a]
            degree = np.bincount(t, minlength=n)
            for _ in range(2):
                raw = (raw * 5 + np.bincount(t, weights=raw[s], minlength=n)) / (5 + degree)
            value = np.round(raw * 31) / 31
            me.attributes.new("Visibility", "FLOAT", "POINT").data.foreach_set("value", value.astype("f"))


def P(c):
    return ((c >> 16) & 255, (c >> 8) & 255, c & 255)


def mix(a, b, t):
    return sum(round(i * (1 - t) + j * t) << s for i, j, s in zip(P(a), P(b), (16, 8, 0)))


def unit(x):
    return Vector(x).normalized()


def basis(n, up=None):
    n = unit(n)
    if up == None:
        up = (0, 1, 0) if abs(n.y) < 0.97 else (0, 0, 1)
    u = unit(Vector(up).cross(n))
    v = n.cross(u)
    return Matrix((u, v, n)).transposed()


def localpoints(p, n, up=None):
    m = basis(n, up)
    o = Vector(p)
    return lambda a, b, d: tuple(o + m @ Vector((a, b, d)))


@lru_cache(None)
def circle(k):
    return [(cos(tau * i / k), sin(tau * i / k)) for i in range(k)]


def rect(w, h, r, k):
    r = max(0.01, min(w * 0.499, h * 0.499, r))
    return [
        (sx * (w * 0.5 - r) + r * cos(t), sy * (h * 0.5 - r) + r * sin(t))
        for q, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)])
        for j in range(k + 1)
        for t in [(q + j / k) * pi * 0.5]
    ]


def verts(xyz):
    return [tuple(v) for v in xyz]


class Builder:
    def __init__(self, title):
        self.title = title
        self.batches = []
        self.mat = {}
        self.groups = {}
        self.matrix = Matrix.Identity(4)
        self.empty()
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        sc.unit_settings.system = "METRIC"
        sc.world = bpy.data.worlds.new("Softbox")
        sc.world.color = (0.28, 0.32, 0.37)
        self.parent = bpy.data.collections.new("MVW   /   " + title)
        sc.collection.children.link(self.parent)

    def empty(self):
        self.V = []
        self.F = []
        self.colors = []
        self.info = []
        self.part = 1
        self.j = 0
        self.norm = None

    def group(self, title, j=0, part=1):
        self.flush()
        self.label = title
        self.j = j
        self.part = part

    @contextmanager
    def local(self, p, n=(0, 0, 1), up=None, roll=0):
        old = self.matrix
        self.matrix = old @ Matrix.Translation(p) @ basis(n, up).to_4x4() @ Matrix.Rotation(roll, 4, "Z")
        try:
            yield self
        finally:
            self.matrix = old

    def add(self, v, f, c, finish=0, l=0, j=None):
        t = len(self.V)
        m = self.matrix
        self.V.extend(tuple(m @ Vector(p)) for p in v)
        self.F.extend(tuple(i + t for i in tri) for tri in f)
        if self.part == 3 and c in (0x17181C, 0x25272C, 0x303339):
            finish = TYRE
        if c in (satin, steel, silver, champagne) and not finish:
            finish = ALLOY
        self.colors.extend([P(c)] * len(v))
        self.info.extend([(self.j if j == None else j, l, finish)] * len(v))

    def loft(self, rings, c, finish=0, l=0, cap=False, loop=False):
        k = len(rings[0])
        m = len(rings)
        v = sum(rings, [])
        f = []
        for i in range(m if loop else m - 1):
            a = i * k
            b = (i + 1) % m * k
            for t in range(k):
                u = (t + 1) % k
                f.extend(((a + t, a + u, b + u), (b + u, b + t, a + t)))
        if cap:
            for row, rev in [(0, True), (m - 1, False)]:
                o = len(v)
                v += rings[row]
                for i in range(1, k - 1):
                    f.append((o, o + i + 1, o + i) if rev else (o, o + i, o + i + 1))
        self.add(v, f, c, finish, l)

    def block(self, x, y, z, w, h, d, r, c, finish=0, l=0, k=2, b=None):
        r = min(w * 0.495, h * 0.495, r)
        if b is None:
            b = min(d * 0.26, r * 0.48, 4)
        a = d / 2
        if b < 0.1:
            rows = [(-a, 0), (a, 0)]
        else:
            rows = [(-a, 0), (a - b, 0), (a - 0.22 * b, b * 0.28), (a, b)]
        self.loft(
            [[(x + u, y + v, z + t) for u, v in rect(w - 2 * e, h - 2 * e, max(0.07, r - e), k)] for t, e in rows],
            c,
            finish,
            l,
            True,
        )

    def box(self, x, y, z, w, h, d, c, finish=0, l=0):
        self.add(
            [
                (x + i * w / 2, y + j * h / 2, z + k * d / 2)
                for k in (-1, 1)
                for i, j in ((1, 1), (-1, 1), (-1, -1), (1, -1))
            ],
            [(0, 2, 1), (0, 3, 2), (4, 5, 6), (4, 6, 7)]
            + [
                (a, b, e) for i in range(4) for t in [(i + 1) % 4] for a, b, e in ((i, t, t + 4), (t + 4, i + 4, i))
            ],
            c,
            finish,
            l,
        )

    def frame(self, x, y, z, w, h, r, th, c, finish=0, l=0, k=3):
        self.loft(
            [
                [
                    (x + u, y + v, z + t * th)
                    for u, v in rect(w - 2 * th * e, h - 2 * th * e, max(0.1, r - th * e), k)
                ]
                for e, t in [(0, -0.6), (0, 0), (0.32, 0.32), (0.84, 0.29), (1, -0.45)]
            ],
            c,
            finish,
            l,
        )

    def spin(self, x, y, z, rows, c, finish=0, l=0, k=32, cap=False, ratio=1):
        self.loft(
            [[(x + u * r, y + v * r * ratio, z + t) for u, v in circle(k)] for r, t in rows], c, finish, l, cap
        )

    def ring(self, x, y, z, r, th, c, finish=0, l=0, k=32, ratio=1):
        self.spin(
            x,
            y,
            z,
            [(r, -th * 0.82), (r, 0), (r - th * 0.32, th * 0.36), (r - th * 0.88, th * 0.28), (r - th, -th * 0.56)],
            c,
            finish,
            l,
            k,
            False,
            ratio,
        )

    def disc(self, x, y, z, r, d, c, finish=0, l=0, k=24):
        self.spin(x, y, z, [(r, -d), (r, -min(r * 0.1, d * 0.4)), (0.91 * r, 0)], c, finish, l, k, True)

    def pipe(self, path, r, c, finish=0, l=0, k=6, loop=False):
        path = [Vector(p) for p in path]
        rings = []
        u = None
        for i, p in enumerate(path):
            t = unit(
                path[(i + 1) % len(path) if loop else min(i + 1, len(path) - 1)]
                - path[i - 1 if loop else max(i - 1, 0)]
            )
            if u is None:
                u = t.orthogonal().normalized()
            u = unit(u - u.dot(t) * t)
            v = t.cross(u)
            rings.append([tuple(p + (u * a + v * b) * r) for a, b in circle(k)])
        self.loft(rings, c, finish, l, not loop, loop)

    def text(self, msg, x, y, z, h, c, finish=ALLOY, l=0, maxw=None):
        vs, fs = glyph(msg)
        w, t = vs.max(0) - vs.min(0)
        m = (vs.max(0) + vs.min(0)) / 2
        v = (vs - m) * min(h / t, (maxw or 10000) / w)
        self.add([(x + u, y + p, z) for u, p in v], fs, c, finish, l)

    def material(self, i):
        if i in self.mat:
            return self.mat[i]
        name, metal, rough, coat, depth = SURFACES[i]
        mat = bpy.data.materials.new(f"{i:02}   /   " + name)
        mat.use_nodes = True
        nt = mat.node_tree
        link = nt.links.new

        def node(kind, x, y):
            item = nt.nodes.new("ShaderNode" + kind)
            item.location = (x, y)
            return item

        b = nt.nodes.get("Principled BSDF")
        rgb = node("VertexColor", -402, 355)
        rgb.layer_name = "Finish"
        link(rgb.outputs[0], b.inputs["Base Color"])
        b.inputs["Metallic"].default_value = metal
        b.inputs["Roughness"].default_value = rough
        b.inputs["Coat Weight"].default_value = coat
        b.inputs["Coat Roughness"].default_value = 0.135 if i in (15, 16) else 0.24
        if i == 17:
            b.inputs["Alpha"].default_value = 0.27
            mat.diffuse_color = (0.08, 0.13, 0.19, 0.28)
        if i in (CLOTH, SUEDE, THREAD):
            b.inputs["Sheen Weight"].default_value = 0.24
        if i == LED:
            link(rgb.outputs[0], b.inputs["Emission Color"])
            b.inputs["Emission Strength"].default_value = 0.32
        if depth:
            coord = node("TexCoord", -1240, 0)
            tex = node("TexNoise", -752, -32)
            tex.inputs["Scale"].default_value = 780 if i != WOOD else 22
            tex.inputs["Detail"].default_value = 2.4
            vec = coord.outputs["Object"]
            if i in (WOOD, ALLOY):
                m = node("VectorMath", -1000, -68)
                m.operation = "MULTIPLY"
                m.inputs[1].default_value = (0.48, 7, 13) if i == WOOD else (0.06, 1, 1)
                link(vec, m.inputs[0])
                vec = m.outputs[0]
            link(vec, tex.inputs[0])
            bump = node("Bump", -323, -130)
            bump.inputs["Strength"].default_value = 0.38
            bump.inputs["Distance"].default_value = depth
            link(tex.outputs[0], bump.inputs["Height"])
            link(bump.outputs[0], b.inputs["Normal"])
        self.mat[i] = mat
        return mat

    def flush(self):
        if len(self.V) == 0:
            return
        title = self.label
        part = self.part
        me = bpy.data.meshes.new(title)
        v = np.asarray(self.V, dtype="f")
        f = np.asarray(self.F, dtype="i")
        s = v[:, [0, 2, 1]].copy()
        s[:, 1] *= -1
        s *= 0.001
        me.from_pydata(s.tolist(), [], f.tolist())
        me.update()
        me.polygons.foreach_set("use_smooth", np.ones(len(f), dtype=bool))
        if self.norm is not None:
            norm = self.norm[:, [0, 2, 1]].copy()
            norm[:, 1] *= -1
            me.normals_split_custom_set_from_vertices(norm.tolist())
        info = np.array(self.info, dtype="i")
        for a, key in enumerate(["Joint", "Circuit", "Surface"]):
            attr = me.attributes.new(key, "INT", "POINT")
            attr.data.foreach_set("value", info[:, a].copy())
        cs = np.array(self.colors, dtype="f") / 255
        if part == 0 and np.mean(cs) > 0.93:
            cs = np.minimum(cs * np.array(self.paint, dtype="f") / 255, 1)
        col = me.color_attributes.new(name="Finish", type="BYTE_COLOR", domain="POINT")
        col.data.foreach_set("color_srgb", np.column_stack([cs, np.ones(len(cs), dtype="f")]).astype("f").ravel())
        ob = bpy.data.objects.new(title, me)
        name = title.split("  /  ")[0]
        if name not in self.groups:
            coll = self.groups[name] = bpy.data.collections.new(name)
            self.parent.children.link(coll)
        self.groups[name].objects.link(ob)
        indices = info[:, 2][f[:, 0]]
        if part in (0, 2):
            indices = np.full(len(f), 16 if part == 0 else 17)
        slots, polys = np.unique(indices, return_inverse=True)
        for slot in slots:
            me.materials.append(self.material(int(slot)))
        me.polygons.foreach_set("material_index", polys.astype("i").ravel())
        ob["Studio stream"] = part
        ob["Rig"] = "Joint 1–4 doors • 5 helm • 6–7 style • 9–13 sliding doors • 14 sign"
        if part == 3:
            for i, b in enumerate(self.wheels):
                other = ob if not i else ob.copy()
                if i:
                    self.groups[name].objects.link(other)
                other.name = "Rolling hub  /  " + str(i + 1)
                x, y, z = b["centre"]
                other.location = (x, -z, y)
                other.rotation_euler.z = pi if x < 0 else 0
                if i:
                    other["Studio stream"] = -1
        self.batches.append((part, ob))
        self.empty()

    def finish(self, variant, out, save=True):
        self.flush()
        bpy.context.view_layer.update()
        sc = bpy.context.scene
        for a in bpy.context.screen.areas if bpy.context.screen else []:
            if a.type == "VIEW_3D":
                s = a.spaces.active
                s.overlay.show_overlays = False
                s.shading.color_type = "VERTEX"
                s.shading.show_cavity = True
                rv = s.region_3d
                rv.view_location = (0, 0, 0.8)
                rv.view_distance = 7.6 if variant != "bus" else 13
                rv.view_rotation = Vector((-4, 4, -1.8)).to_track_quat("-Z", "Y")
        bake_contact(self.batches)
        if save:
            bpy.context.preferences.filepaths.save_version = 0
            # The lettering has been tessellated; the editable file has no font dependency.
            for font in list(bpy.data.fonts):
                if font.users == 0 and font.filepath != "<builtin>":
                    bpy.data.fonts.remove(font)
            bpy.ops.wm.save_as_mainfile(filepath=str(out / (variant + ".blend")), compress=True)
        return pack(self.batches, variant, out)


@lru_cache(None)
def glyph(msg):
    font = bpy.data.fonts.get("Lato Heavy") or bpy.data.fonts.load(
        "/usr/share/fonts/truetype/lato/Lato-Heavy.ttf", check_existing=True
    )
    cu = bpy.data.curves.new("Inlay", "FONT")
    cu.font = font
    cu.body = msg
    cu.resolution_u = 3
    cu.space_character = 1.1
    tmp = bpy.data.objects.new("Stamp", cu)
    bpy.context.scene.collection.objects.link(tmp)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(tmp.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    mesh.calc_loop_triangles()
    res = (np.array([v.co[:2] for v in mesh.vertices]), [tuple(t.vertices) for t in mesh.loop_triangles])
    bpy.data.meshes.remove(mesh)
    bpy.data.objects.remove(tmp, do_unlink=True)
    bpy.data.curves.remove(cu)
    return res


def pack(batches, variant, out):
    """MSV2 • 16 B vertex, 0.2 mm, snorm8, sRGB, joint / light / finish / visibility, 16 or 32 bit index."""
    payload = b"MSV2"
    stat = []
    for part in range(4):
        V = []
        F = []
        off = 0
        for i, obj in batches:
            if i != part:
                continue
            me = obj.data
            count = len(me.vertices)

            def asarray(data, a, k, t="f"):
                arr = np.empty(len(data) * k, dtype=t)
                data.foreach_get(a, arr)
                return arr.reshape((-1, k))

            v = asarray(me.vertices, "co", 3)[:, [0, 2, 1]]
            v[:, 2] *= -1
            if me.has_custom_normals:
                cn = asarray(me.corner_normals, "vector", 3)
                n = np.zeros_like(v)
                n[asarray(me.loops, "vertex_index", 1, "i").ravel()] = cn
            else:
                n = asarray(me.vertices, "normal", 3)
            n = n[:, [0, 2, 1]]
            n[:, 2] *= -1
            c = asarray(me.color_attributes["Finish"].data, "color_srgb", 4)[:, :3]
            if part == 0 and variant not in ("bus", "taxi"):
                c = np.ones_like(c)
            raw = np.zeros((count, 16), dtype="u1")
            assert np.isfinite(v).all() and abs(v).max() < 6.55
            raw[:, :6] = np.ascontiguousarray(np.rint(v * 5000), dtype="<i2").view("u1").reshape((-1, 6))
            raw[:, 6:9] = np.rint(n * 127).clip(-127, 127).astype("i1").view("u1")
            raw[:, 9:12] = np.rint(c * 255).clip(0, 255).astype("u1")
            for j, k in enumerate(("Joint", "Circuit", "Surface")):
                raw[:, 12 + j] = asarray(me.attributes[k].data, "value", 1, "i").ravel()
            if part != 2:
                vis = asarray(me.attributes["Visibility"].data, "value", 1).ravel()
                raw[:, 15] = np.rint(vis * 255).astype("u1")
            V.append(raw)
            F.append(asarray(me.polygons, "vertices", 3, "i") + off)
            off += count
        raw = np.vstack(V)
        f = np.vstack(F)
        assert f.min() >= 0 and f.max() < off
        payload += (
            struct.pack("<II", len(raw), f.size)
            + raw.T.tobytes()
            + np.diff(f.ravel(), prepend=0).astype("<u2" if off <= 65535 else "<u4").tobytes()
        )
        stat.append((off, len(f)))
    buf = gzip.compress(payload, compresslevel=6, mtime=0)
    (out / ("mvw-" + variant + "-v2.bin")).write_bytes(buf)
    print("STUDIO", variant, len(batches), stat, len(buf), flush=True)
    return stat
