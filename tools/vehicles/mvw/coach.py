# My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
"""Body pressing, optics and forged rolling assemblies. Measured against the original MVW masters."""

from forge import *

# name: family, upholstery, piping, wheel spec [colour, spoke count, style, rim proportion]
config = {
    "compact": ("PICO", "city", 0x354859, 0xFF8047, (steel, 5, 0, 0.708)),
    "sedan": ("MERIDIAN", "executive", 0x87472F, 0xE7B37F, (steel, 10, 1, 0.785)),
    "taxi": ("REGENT", "executive", 0x4B3C36, 0xE7C498, (0xD2BEB2, 12, 0, 0.724)),
    "apex": ("APEX GT", "sport", 0x353940, 0xFF6F31, (0xD49D53, 5, 2, 0.806)),
    "veloce": ("VELOCE", "sport", 0xAA3628, 0xFFC453, (0x999EAB, 5, 1, 0.828)),
    "suv": ("ATLAS", "trail", 0xBCAE99, 0xF2D398, (steel, 7, 2, 0.74)),
    "pickup": ("SUMMIT", "trail", 0x814833, 0xEFBE8C, (0x96A4B3, 6, 0, 0.622)),
    "ridgeback": ("RIDGEBACK", "trail", 0x3B4141, 0xFF8730, (0xC59454, 6, 1, 0.578)),
    "monarch": ("MONARCH", "executive", 0x713E31, 0xEAC498, (0xB6BEC1, 14, 1, 0.737)),
    "van": ("COURIER", "fleet", 0x34404F, 0x96CCF4, (0xCBD4D9, 8, 0, 0.655)),
    "bus": ("CITY TRANSIT", "fleet", 0x21556A, 0xF5AE37, (0xC4CED8, 10, 0, 0.568)),
}


def normalize(n):
    return n / np.maximum(1e-10, np.linalg.norm(n, axis=1, keepdims=True))


def polish(v, f, n, c, info):
    # Split at the tangent-plane midpoint, never through a sill, door or lamp seam.
    # Shared edge displacement is capped to prevent a change of footprint.
    a, b, d = f.T
    pairs = np.concatenate([np.stack(pair, axis=1) for pair in [(a, b), (b, d), (d, a)]])
    pairs, idx = np.unique(np.sort(pairs, axis=1), axis=0, return_inverse=True)
    i, j = pairs.T
    r, s, t = idx.reshape((3, -1)) + len(v)
    m = (v[i] + v[j]) / 2
    u = n[i]
    w = n[j]
    e = v[j] - v[i]
    cor = ((e * w).sum(1, keepdims=True) * w - (e * u).sum(1, keepdims=True) * u) * 0.119
    # A folded edge or duplicated vertex on a panel boundary must stay a straight seam.
    shared = np.bincount(idx.ravel()) > 1
    ok = shared & ((u * w).sum(1) > 0.54) & (info[i, 0] == info[j, 0])
    m[ok] += np.clip(cor[ok], -3.4, 3.4)
    nf = np.concatenate([np.stack(q, axis=1) for q in [(a, r, t), (b, s, r), (d, t, s), (r, s, t)]])
    return (
        np.vstack([v, m]),
        nf,
        np.vstack([n, normalize(u + w)]),
        np.vstack([c, (c[i] + c[j]) * 0.5]),
        np.vstack([info, info[i]]),
    )


# Front crest x=0, height, depth and rake. Plates are in the inclined recess.
crests = {
    "compact": (654, 1944, 0, 44),
    "sedan": (628, 2235, 0, 58),
    "taxi": (654, 2295, 0, 44),
    "apex": (559, 2033, 1.94, 51),
    "veloce": (427, 2208, 1.06, 41),
    "suv": (911, 2394, 0, 58),
    "pickup": (1072, 2834, 0, 59),
    "monarch": (934, 2379, 0, 74),
    "ridgeback": (1036, 2213, 0, 58),
    "van": (809, 2693, 0, 58),
}
backmarks = {
    "sedan": (924, -2197),
    "suv": (1090, -2378),
    "pickup": (1106, -2791),
    "monarch": (1067, -2432),
    "ridgeback": (1037, -2392),
    "veloce": (672, -2180),
}
plates = {
    "compact": (408, -1946),
    "taxi": (656, -2248),
    "sedan": (693, -2133),
    "apex": (450, -2189),
    "veloce": (436, -2231),
    "suv": (713, -2291),
    "pickup": (600, -2829),
    "ridgeback": (529, -2239),
    "monarch": (529, -2306),
    "van": (416, -2692),
    "bus": (422, -4274),
}
# Width, deck height, z limits of the new HMI / tunnel.
tunnels = {
    "compact": (232, 557, -120, 372),
    "taxi": (239, 511, -127, 373),
    "sedan": (244, 552, -90, 520),
    "apex": (191, 434, -46, 464),
    "suv": (256, 761, -92, 568),
    "pickup": (250, 882, 282, 1042),
    "ridgeback": (270, 909, 40, 572),
    "monarch": (270, 914, 42, 584),
}


def original(b, d):
    n = d["n"]
    s = d["seats"][0]
    b.paint = P(int(d["paint"][1:], 16))
    b.wheels = d["wheels"]
    for part in range(3):
        src = d["parts"][part]
        v = np.array(src["position"]).reshape((-1, 3)) * 1000
        f = np.array(src["tri"]).reshape((-1, 3))
        norm = np.array(src["normal"]).reshape((-1, 3))
        c = np.array(src["color"]).reshape((-1, 3))
        c = np.where(c < 0.0031308, c * 12.92, 1.055 * np.maximum(0, c) ** (1 / 2.4) - 0.055) * 255
        joint = np.array(src["aJoint"])
        lamp = np.array(src["aVehicleLamp"])
        surface = np.zeros(len(v), dtype=int)
        if part == 1:
            surface[(c.mean(1) > 115) & (c.std(1) < 21)] = ALLOY
            surface[
                (abs(v[:, 0]) < 810)
                & (v[:, 1] > s["floor"] * 1000)
                & (abs(v[:, 2] - s["back"] * 1000) < 950)
                & (c.mean(1) < 115)
            ] = HIDE
            # Preserve original alloy, glass and wood right through the cabin. Split by
            # face below, so no triangle interpolates a material index across a seam.
            x, y, z = v.T
            cab = (abs(x) < 822) & (y > s["floor"] * 1000 - 21) & (abs(z - s["back"] * 1000) < 1230)
            neutral = c.std(1) < 21
            surface[cab & neutral & (c.mean(1) < 88)] = SOFT
            surface[cab & neutral & (c.mean(1) > 101)] = ALLOY
            surface[cab & (y < s["floor"] * 1000 + 62)] = CLOTH
            if n in ("monarch", "sedan", "taxi", "suv"):
                surface[
                    cab & (c[:, 0] > c[:, 1] * 1.25) & (c[:, 1] > c[:, 2]) & (y > s["top"] * 1000 + 120) & (z > 440)
                ] = WOOD
            surface[lamp > 0] = GLASS
        info = np.stack([joint, lamp, surface], axis=1).astype("i")
        if part == 0:
            v, f, norm, c, info = polish(v, f, norm, c, info)
        elif part == 1:
            # Cut old parts out before fitting full assemblies; never stack another wheel or shifter.
            x, y, z = v.T
            lose = (joint == 5) | (joint == 99)
            # Clip the *complete* footprint of the production armrest, not just
            # the visible part. Otherwise the far end of a long lid bridges the shifter.
            if n in ("compact", "taxi"):
                lose |= (abs(x) < 132) & (z >= -193) & (z <= 170) & (abs(y - (561 if n == "compact" else 515)) < 33)
            if n == "sedan":
                lose |= (abs(x) <= 110) & (y >= 520) & (y <= 629) & (z >= -257) & (z <= 109)
                lose |= (abs(x) < 147) & (y > 476) & (y < 676) & (z >= 542) & (z <= 788)
            if n == "pickup":
                lose |= (abs(x) <= 157) & (y >= 880) & (y <= 968) & (z >= 196) & (z <= 611)
                # The Summit's cabin is lifted and moved forward after the fascia is built.
                py, pz = y - 132, z - 280
                lose |= (x < -247) & (x > -627) & (py > 967) & (py < 1070) & (pz > 802) & (pz < 949)
                lose |= (abs(x + 439) < 54) & (abs(py - 903) < 13) & (abs(pz - 891) < 28)
                lose |= (abs(x) < 163) & (py > 771) & (py < 849) & (pz > 811) & (pz < 916)
                for dx, dz in [(187, 917), (693, 874)]:
                    lose |= (abs(abs(x) - dx) < 49) & (abs(py - 1007) < 99) & (abs(pz - dz + 9) < 44)
            if n == "veloce":
                lose |= (abs(x) < 44) & (y > 391) & (y < 466) & (z > 270) & (z < 443)
                lose |= (abs(x) < 94) & (y > 461) & (y < 553) & (z > 478) & (z < 569)
                lose |= (abs(x) < 86) & (y > 359) & (y < 435) & (z > -69) & (z < 243)
            if n == "bus":
                # Keep one reader at the entry, and replace the old square hanging straps.
                lose |= (x > -174) & (x < 36) & (y >= 357) & (y < 1580) & (abs(z - 3214) < 74)
                lose |= (abs(abs(x) - 388) < 24) & (y > 2114) & (y < 2367) & (z < 2590) & (z > -3400)
                lose |= (abs(abs(x) - 388) < 33) & (y > 1189) & (y < 1322)
            if n == "van":
                # Old twin visors and courtesy light; retain the actual roof and mirror.
                lose |= (abs(x) < 700) & (y > 1882) & (y < 2038) & (z > 638) & (z < 1132)
                lose |= (abs(x) > 134) & (abs(x) < 200) & (y > 941) & (y < 1018) & (z > 605) & (z < 953)
                lose |= (abs(x - 96) < 42) & (y > 807) & (y < 914) & (z > 1129) & (z < 1229)
            if n in ("monarch", "ridgeback"):
                lose |= (abs(x) < 141) & (y > 871) & (y < 967) & (z > -229) & (z < 62)
            if n in tunnels:
                w, h, start, end = tunnels[n]
                # Remove old consoles as connected faces, not loose points. New housings meet
                # the existing dashboard below the live vent and climate module.
                mask = (abs(x) < w * 0.62) & (y > h - 68) & (y < h + 229) & (z >= start - 48) & (z < end + 35)
                if n == "suv":
                    mask |= (abs(x) < 146) & (y >= 718) & (y < 861) & (z > -271) & (z < 580)
                if n == "ridgeback":
                    mask |= (x >= 45) & (x < 125) & (y >= 788) & (y <= 1015) & (z > 458) & (z < 600)
                lose |= mask
            if n in ("compact", "taxi"):
                lose |= (abs(x) < 143) & (z > 350) & (z < 596) & (y > 292) & (y < (724 if n == "compact" else 678))
                lose |= (abs(x) < 144) & (z > 358) & (z < 646) & (y > 431) & (y < 726)
            if n == "veloce":
                lose |= (z < -2090) & (y > 571) & (y < 812) & (abs(x) > 270) & (abs(x) < 687) & (lamp == 2)
            if n in crests:
                sy, sz, _, r = crests[n]
                lose |= (abs(x) < 74) & (abs(y - sy) < 73) & (abs(z - sz) < (93 if n in ("apex", "veloce") else 15))
            if n in backmarks:
                sy, sz = backmarks[n]
                lose |= (abs(x) < 78) & (abs(y - sy) < 75) & (abs(z - sz) < 20)
            f = f[~lose[f].all(1)]
        # One editable mesh per actual articulated assembly, with separate frame and door glazing.
        js = info[f[:, 0], 0]
        for j in sorted(set(js)):
            label = {
                1: "Port door",
                2: "Starboard door",
                3: "Aft L",
                4: "Aft R",
                9: "Cargo slider",
                10: "Boarding I",
                11: "Boarding II",
                12: "Exit I",
                13: "Exit II",
            }.get(int(j), "Body")
            title = ["Pressed skin", "Running trim", "Glazing"][part]
            b.group("01 • " + label + "  /  " + title + " " + str(int(j)), int(j), part)
            ids, faces = np.unique(f[js == j], return_inverse=True)
            b.V = v[ids]
            b.F = faces.reshape((-1, 3))
            b.norm = norm[ids]
            b.colors = c[ids]
            b.info = info[ids]
    b.flush()


def hubcap(b, r):
    b.disc(0, 0, 0, r, 6, 0x101923, k=18)
    b.pipe(
        [(i * r, j * r, 1) for i, j in [(-0.55, -0.25), (-0.33, 0.31), (0, -0.13), (0.33, 0.31), (0.55, -0.25)]],
        r * 0.078,
        silver,
        ALLOY,
        k=5,
    )


def brand(b, r):
    # Chamfered enamel roundel with folded mountain monogram.
    b.spin(0, 0, 0, [(r * 0.96, -10), (r, 0), (r * 0.94, r * 0.076), (r * 0.82, r * 0.085)], steel, ALLOY, k=40)
    b.disc(0, 0, r * 0.08, r * 0.87, 4, 0x101923, GLASS, k=40)
    b.ring(0, 0, r * 0.086, r * 0.76, r * 0.024, satin, k=40)
    b.pipe(
        [
            (i * r, j * r, r * 0.117)
            for i, j in [(-0.55, -0.25), (-0.33, 0.31), (0, -0.13), (0.33, 0.31), (0.55, -0.25)]
        ],
        r * 0.067,
        silver,
        ALLOY,
        k=7,
    )
    b.pipe(
        [(-0.19 * r, -0.17 * r, r * 0.113), (0, -0.397 * r, r * 0.113), (0.19 * r, -0.17 * r, r * 0.113)],
        r * 0.042,
        champagne,
        k=6,
    )


def lettering(b, n):
    b.group("02 • Identity  /  Enamel, stamped brightwork")
    if n in crests:
        y, z, t, r = crests[n]
        with b.local((0, y, z), (0, t, 1)):
            brand(b, r)
    if n in backmarks:
        y, z = backmarks[n]
        with b.local((0, y, z), (0, 0, -1)):
            brand(b, 62 if n != "veloce" else 42)
    y, z = plates[n]
    with b.local((0, y, z), (0, 0.433 if n == "apex" else 0, -1)):
        w = 396 if n == "veloce" else 444
        b.block(0, 0, -6, w, 132, 15, 9, dark)
        b.block(0, 0, 2, w - 10, 118, 4, 7, 0x101C29, GLASS)
        b.frame(0, 0, 4, w - 9, 119, 8, 3, satin)
        b.text(config[n][0], 0, -7, 5, 49, white, maxw=w - 72)
        b.text("M   V   W", 0, 40, 5, 13, champagne)
        for s in (-1, 1):
            for t in (-1, 1):
                b.disc(s * (w / 2 - 20), t * 42, 6, 4, 2, satin, k=8)


def projector(b, x, y, z, r, style=0):
    k = 32 if r < 30 else 48
    b.spin(
        x,
        y,
        z,
        [
            (r * 1.09, -0.35 * r),
            (r * 1.09, 0),
            (r * 0.99, 0.057 * r),
            (0.87 * r, 0.036 * r),
            (0.81 * r, -r * 0.044),
        ],
        dark,
        GLASS,
        k=k,
    )
    b.ring(x, y, z, r, 0.094 * r, steel, ALLOY, k=k)
    b.ring(x, y, z, r * 0.879, r * 0.058, ice, GLASS, 1, k)
    b.ring(x, y, z - 0.02 * r, r * 0.829, r * 0.15, 0x415568, GLASS, k=k)
    b.spin(
        x,
        y,
        z,
        [
            (r * 0.68, -0.04 * r),
            (r * 0.65, 0.031 * r),
            (r * 0.53, 0.092 * r),
            (r * 0.33, 0.135 * r),
            (r * 0.09, 0.153 * r),
        ],
        0x243847,
        GLASS,
        k=k,
        cap=True,
    )
    b.disc(x - r * 0.25, y + r * 0.25, z + r * 0.129, r * 0.107, r * 0.054, 0x91B7CF, GLASS, k=12)
    b.disc(x + r * 0.075, y + r * 0.38, z + r * 0.137, r * 0.061, r * 0.079, white, LED, k=10)
    if style:
        for i in range(20):
            a = i * tau / 20
            b.disc(x + r * 1.23 * cos(a), y + r * 1.23 * sin(a), z + 1, r * 0.062, r * 0.072, ice, GLASS, 1, 8)


def tailring(b, r):
    k = 56
    for c, lo, hi, z, l in [
        (dark, 1.11, 0.95, 0, 0),
        (ruby, 0.97, 0.86, 2, 0),
        (0xEF2433, 0.855, 0.74, 6, 2),
        (0x710B21, 0.752, 0.56, 3, 0),
        (0x261323, 0.59, 0.36, 1, 0),
        (0xBF1430, 0.38, 0.29, 1, 2),
    ]:
        b.spin(0, 0, z, [(r * lo, -32), (r * lo, -1), (r * (lo + hi) / 2, 2), (r * hi, 0)], c, GLASS, l, k)
    b.disc(0, 0, 1, r * 0.3, 9, 0x290E1C, GLASS, k=28)
    for i in range(28):
        a = i * tau / 28
        b.disc(r * 0.815 * cos(a), r * 0.815 * sin(a), 8, r * 0.028, 3, 0xFF6262, LED, 2, 7)


# Seat each projector on the local facet normal; the original main light guides stay powered.
projectors = {
    "compact": [(564, 638, 1922, 62, 0.34, 0.11)],
    "sedan": [(523, 639, 2174, 21, 0.21, 0.04), (686, 657, 2118, 23, 0.48, 0.04)],
    "taxi": [(475, 620, 2281, 25, 0.21, 0), (588, 620, 2251, 24, 0.38, 0), (701, 620, 2199, 23, 0.68, 0)],
    "apex": [(608, 648, 1932, 48, 0.065, 1.19), (617, 717, 1823, 22, 0.05, 1.61)],
    "veloce": [(434, 490, 2057, 10, 0.59, 0.38), (489, 497, 2023, 12, 0.71, 0.35), (544, 513, 1981, 13, 0.8, 0.32)],
    "suv": [(573, 935, 2345, 24, 0.19, 0.06), (745, 950, 2300, 23, 0.41, 0.03)],
    "pickup": [(615, 1089, 2794, 38, 0.124, 0), (744, 1091, 2777, 36, 0.21, 0)],
    "ridgeback": [(535, 914, 2249, 70, 0, 0), (728, 546, 2392, 34, 0, 0)],
    "monarch": [(659, 960, 2368, 74, 0, 0)],
    "van": [(601, 857, 2664, 36, 0.218, 0.17), (732, 860, 2648, 32, 0.29, 0.17)],
    "bus": [(740, 777, 4245, 23, 0.16, 0), (837, 788, 4237, 23, 0.16, 0), (941, 799, 4225, 23, 0.16, 0)],
}


def lights(b, n, d):
    for side in (-1, 1):
        b.group("03 • Optics  /  Projectors " + str(side))
        for x, y, z, r, s, t in projectors[n]:
            with b.local((side * x, y, z), (side * s, t, 1)):
                if n in ("taxi", "sedan", "suv", "pickup", "bus", "van") and not (n == "pickup" and r < 30):
                    w, h = {
                        "taxi": (82, 49),
                        "sedan": (58, 39),
                        "suv": (81, 43),
                        "pickup": (79, 73),
                        "van": (86, 64),
                        "bus": (75, 51),
                    }[n]
                    b.block(0, 0, -4, w, h, 10, 8, 0x18212C, GLASS, k=2)
                    b.frame(0, 0, 1, w, h, 7, 2.3, satin, ALLOY, k=2)
                if r >= 60:
                    b.ring(0, 0, 1, r * 1.48, 6, steel, ALLOY, k=64)
                    b.ring(0, 0, 1, r * 1.4, 7, ice, GLASS, 1, k=64)
                projector(b, 0, 0, 2.5, r, r >= 60)
        if n == "apex":
            with b.local((side * 609, 671, 1898), (side * 0.08, 1.3, 1)):
                b.spin(0, 0, 0, [(101, -32), (101, -3), (99, 0), (97, -3)], satin, ALLOY, k=64, ratio=1.254)
                for u in (-1, 1):
                    for t in (-1, 1):
                        b.block(u * 62, t * 64, 3, 26, 13, 14, 6, ice, LED, 1, k=3)
        b.group("03 • Optics  /  Tail lenses " + str(side))
        if n == "veloce":
            for x, y, z, s, r in [(576, 690, -2153, 0.258, 88), (373, 679, -2184, 0.106, 73)]:
                with b.local((side * x, y, z), (side * s, 0.03, -1)):
                    tailring(b, r)
        if n in ("compact", "ridgeback", "monarch", "van", "bus"):
            x, y, z, w, h, t = {
                "compact": (644, 712, -1841, 147, 272, 0.297),
                "ridgeback": (735, 926, -2200, 160, 229, 0),
                "monarch": (673, 675, -2284, 303, 93, 0),
                "van": (856, 1230, -2601, 93, 909, 0.4),
                "bus": (1041, 978, -4217, 75, 707, 0.25),
            }[n]
            with b.local((x * side, y, z), (side * t, 0, -1)):
                r = min(w, h) * (0.393 if n == "compact" else 0.15)
                b.block(0, 0, -12, w, h, 26, r, 0x390E1A, GLASS, k=5)
                b.frame(0, 0, 1, w, h, r, 4, 0x211D20, GLASS, k=5)
                b.frame(0, 0, 3, w - 13, h - 14, r * 0.92, 8, 0xF73746, GLASS, 2, k=5)
                if w < h:
                    for u in (-1, 1):
                        count = 4 if h < 400 else 12
                        for i in range(count):
                            b.block(
                                0,
                                u * (h * (0.115 + 0.246 * i / count)),
                                3,
                                w * 0.53,
                                h * 0.16 / count,
                                5,
                                2,
                                0xDF253B if i % 2 else 0xA0112A,
                                GLASS,
                                2,
                                k=1,
                                b=0,
                            )
                    b.block(0, 0, 4, w * 0.53, min(36, h * 0.1), 8, 3, 0xFFDFC8, GLASS, k=2)
                else:
                    for i in range(-6, 7):
                        b.block(
                            i * 18, 0, 3, 10, 38, 6, 3, white if i > 3 else red, GLASS, 0 if i > 3 else 2, k=1, b=0
                        )

    # Source ribbon topology is two vertices per station. Pull the optical cross-section
    # along the actual curved blade, including the Summit's opposing swept sections.
    if n in ("sedan", "taxi", "suv", "pickup", "apex"):
        src = d["parts"][1]
        v = np.array(src["position"]).reshape(-1, 3) * 1000
        f = np.array(src["tri"]).reshape(-1, 3)
        l = np.array(src["aVehicleLamp"])
        graph = {}
        for tri in f[l[f[:, 0]] == 2]:
            for a in tri:
                graph.setdefault(a, set()).update(tri)
        b.group("03 • Optics  /  Faceted light guides")
        while graph:
            queue = [next(iter(graph))]
            ids = set()
            while queue:
                a = queue.pop()
                if a in ids:
                    continue
                ids.add(a)
                queue.extend(graph.pop(a))
            q = v[sorted(ids)]
            if len(q) < 6 or len(q) % 2 or np.ptp(q[:, 0]) < 43 or q[:, 1].mean() < 610 or q[:, 1].max() > 1480:
                continue
            bands = q.reshape(-1, 2, 3)
            if np.max(np.linalg.norm(bands[:, 0] - bands[:, 1], axis=1)) > 77:
                continue
            b.loft(
                [
                    [
                        tuple(u + (w - u) * s + [0, 0, z])
                        for s, z in [(0.11, 1.2), (0.13, -1.7), (0.28, -3), (0.76, -3), (0.91, -1.7), (0.92, 1)]
                    ]
                    for u, w in bands
                ],
                0xBB1731,
                GLASS,
                2,
            )
            b.pipe([tuple(u + (w - u) * 0.35 + [0, 0, -3.6]) for u, w in bands], 1.46, 0xFF4948, LED, 2, 5)


def wheels(b, n, d):
    b.group("04 • Running gear  /  Single-face forged wheel", part=3)
    col, spokes, style, q = config[n][4]
    r = d["radius"] * 1000
    w = d["half"] * 1000 * 0.965
    rim = r * q
    mud = n in ("ridgeback", "pickup")
    race = n in ("apex", "veloce")
    shoulder = 0.974 if mud else 0.9965
    with b.local((0, 0, 0), (1, 0, 0)):
        # Continuous tyre casing, raised shoulder and twin tread valleys.
        profile = [
            (rim, -w * 0.92),
            (rim * 1.03, -w * 0.96),
            (r * 0.87, -w),
            (r * shoulder * 0.975, -w * 0.92),
            (r * shoulder, -w * 0.8),
        ]
        for x in (-0.44, 0, 0.44):
            profile += [(r * shoulder, w * (x - 0.04)), (r * shoulder - 6, w * x), (r * shoulder, w * (x + 0.04))]
        profile += [(rad, -z) for rad, z in reversed(profile[:5])]
        b.spin(0, 0, 0, profile, 0x17181C, k=56)
        if mud:
            for i in range(44):
                for s in (-1, 1):
                    t = tau * (i + 0.14 * s) / 44
                    with b.local(
                        (r * 0.982 * cos(t), r * 0.982 * sin(t), w * s * 0.47),
                        (cos(t), sin(t), 0),
                        (0, 0, 1),
                        roll=s * 0.19,
                    ):
                        b.block(0, 0, 0, r * 0.089, w * 0.895, r * 0.032, 5, 0x25272C, k=1, b=0)
        for side in (1, -1):
            with b.local((0, 0, side * w), (0, 0, side)):
                for m in (0.58, 0.81):
                    b.spin(
                        0,
                        0,
                        0,
                        [(rim + (r - rim) * m - 2, -4), (rim + (r - rim) * m, 1), (rim + (r - rim) * m + 2, -3)],
                        0x303339,
                        k=56,
                    )
                b.spin(
                    0,
                    0,
                    0,
                    [
                        (rim, -w),
                        (rim, -7),
                        (rim * 0.98, -3),
                        (rim * 0.936, -4),
                        (rim * 0.915, -11),
                        (rim * 0.915, -w),
                    ],
                    0x313742,
                    ALLOY,
                    k=56,
                )
                # The inboard bead joins the barrel, not another set of spokes.
                if side < 0:
                    continue
                b.spin(
                    0, 0, -4, [(rim * 1.015, -3), (rim, 4), (rim * 0.962, 3), (rim * 0.935, -5)], col, ALLOY, k=52
                )
                b.spin(0, 0, -7, [(rim * 0.938, -2), (rim * 0.95, -1)], steel, ALLOY, k=44)
                b.disc(0, 0, -w * 0.44, rim * 0.817, 12, 0x61636A, ALLOY, k=44)
                b.spin(0, 0, -w * 0.43, [(rim * 0.648, 0), (rim * 0.667, 0)], satin, ALLOY, k=32)
                b.disc(0, 0, -w * 0.312, rim * 0.439, 24, grey, k=32)
                for i in range(30):
                    a = i * tau / 30
                    rr = (0.67 + 0.093 * (i % 2)) * rim
                    x, y = rr * cos(a), rr * sin(a)
                    b.add(
                        [(x + 3 * u, y + 3 * v, -w * 0.44 + 2) for u, v in circle(6)],
                        [(0, i, i + 1) for i in range(1, 5)],
                        black,
                    )
                # Tapered, dished spokes; split Y legs on sport and luxury models.
                for i in range(spokes):
                    t = i * tau / spokes
                    with b.local((0, 0, 0), roll=t):
                        wide = (0.156 if mud else 0.128 if spokes < 8 else 0.083) * rim

                        def arm(rows):
                            b.loft(
                                [
                                    [
                                        (x * rim, y * rim + u * width, z + v)
                                        for u, v in [
                                            (0.5, -9),
                                            (0.5, 5),
                                            (0.36, 9),
                                            (-0.36, 9),
                                            (-0.5, 5),
                                            (-0.5, -9),
                                        ]
                                    ]
                                    for x, y, z, width in rows
                                ],
                                col,
                                ALLOY,
                                cap=True,
                            )

                        if style == 0:
                            arm(
                                [
                                    (0.2, -0.018, -25, wide * 0.97),
                                    (0.44, 0, -13, wide * 1.2),
                                    (0.84, 0.08, -13, wide * 1.38),
                                    (0.969, 0.10, -19, wide * 1.55),
                                ]
                            )
                            arm([(0.42, -0.005, -11, wide * 0.48), (0.91, 0.089, -10, wide * 0.56)])
                        else:
                            arm([(0.2, 0, -25, wide * 1.23), (0.41, 0, -14, wide * 1.44), (0.54, 0.02, -12, wide)])
                            for s in (-1, 1):
                                swing = 0.108 if spokes > 8 else (0.193 if style == 1 else 0.26)
                                arm(
                                    [
                                        (0.407, 0, -14, wide),
                                        (0.58, s * 0.06 + 0.01, -11, wide * 0.69),
                                        (0.85, s * swing * 0.78 + 0.017, -11, wide * 0.62),
                                        (0.959, s * swing + 0.017, -17, wide * 0.66),
                                    ]
                                )
                b.disc(0, 0, -10, rim * 0.256, 31, col, k=32)
                b.spin(0, 0, -9, [(rim * 0.252, 0), (rim * 0.236, 0.8)], satin, ALLOY, k=24)
                for x, y in circle(6 if mud else 5):
                    b.disc(x * rim * 0.18, y * rim * 0.18, -8, 9, 4, dark, k=6)
                    b.disc(x * rim * 0.18, y * rim * 0.18, -6, 5.5, 4, steel, k=6)
                with b.local((0, 0, -7)):
                    hubcap(b, rim * 0.119)


# Front pull centres (and, where fitted, the separate rear pulls) in door-local rest coordinates.
pulls = {
    "compact": [(829, 749, -64), (855, 786, -993)],
    "taxi": [(873, 769, -64), (895, 803, -1040)],
    "sedan": [(857, 801, -92), (882, 837, -988)],
    "apex": [(832, 690, -376)],
    "veloce": [(861, 697, -544)],
    "suv": [(912, 977, -70), (946, 1028, -1034)],
    "pickup": [(917, 1100, 383), (924, 1133, -485)],
    "ridgeback": [(890, 1120, 66), (890, 1120, -943)],
    "monarch": [(930, 1148, 41), (930, 1148, -939)],
    "van": [(976, 992, 460)],
}
# Grille centres and pressed vanes. z(y,x) interpolates the original bumper stations.
grilles = {
    "compact": (333, 181, 385, 1897, 0.064, 0.015),
    "sedan": (343, 185, 348, 2228, 0.21, 0.143),
    "taxi": (362, 235, 427, 2253, 0.111, 0.081),
    "apex": (279, 167, 463, 2212, 0.413, 0.008),
    "veloce": (249, 119, 366, 2247, 0.245, 0.177),
    "suv": (489, 211, 432, 2375, 0.174, 0.19),
    "pickup": (982, 237, 469, 2822, 0.09, 0.032),
    "van": (460, 88, 449, 2691, 0.097, 0.061),
}


def press(b, n, d):
    name, fam, hide, thread, _ = config[n]
    lux = fam == "executive"
    race = fam == "sport"
    for row, (x, y, z) in enumerate(pulls.get(n, ())):
        for side in (-1, 1):
            b.group("05 • Hardware  /  Pull " + str(row) + " " + str(side), 1 + (side < 0) + 2 * row)
            with b.local((side * x, y, z), (side, 0, 0)):
                b.block(0, 0, -4, 157, 33, 14, 13, dark, k=3)
                b.frame(0, 0, 3, 153, 32, 12, 2.4, satin, k=2)
                b.block(-3, 1, 6, 123, 17, 11 if race else 16, 8, steel if lux else grey, k=3)
                b.box(-35, 1, 15, 14, 2, 1, 0x9BDBEB, LED)
                b.disc(66, 0, 7, 5, 4, steel, k=10)
    b.group("05 • Hardware  /  Lower air guides and grille")
    if n in grilles:
        y, h, w, z, a, slope = grilles[n]

        def port(x, t, l=0):
            return (x, t + y, z - a * 0.001 * x * x + t * slope + l)

        if n in ("apex", "veloce", "suv", "compact"):
            # Thin-walled diamond mesh below the factory surround; follow the crown of the nose.
            pitch = 33 if race else 39
            for k in range(-int(w / pitch), int(w / pitch) + 1):
                for j in range(-3, 4):
                    x = pitch * (k + 0.5 * (j % 2))
                    t = (j + 0.1) * pitch * 0.46
                    if abs(t) > h * 0.45 or abs(x) > w - abs(t) * 0.46:
                        continue
                    pts = [(x + u * pitch, t + v * pitch) for u, v in [(-0.5, 0), (0, 0.46), (0.5, 0)]]
                    b.loft(
                        [[port(i, e + r, l) for e, l in [(0, -13), (0, 0), (2, 1.8), (3, -9)]] for i, r in pts],
                        0x36414D,
                        ALLOY,
                    )
        else:
            for i in range(-13, 14):
                x = w * i / 13
                t = h * (0.43 - 0.084 * (i / 13) ** 2)
                b.pipe(
                    [port(x, j * t, 2) for j in (-1, 0, 1)], 3.3, 0x687583 if n == "taxi" else 0x303B43, ALLOY, k=5
                )
        for u in (1, -1):
            b.pipe(
                [port(w * t / 18, h * 0.473 * u - 6 * t * t / 324, 4) for t in range(-18, 19)],
                3.5 if race else 4.2,
                0x424B55 if race else satin,
                ALLOY,
                k=7,
            )
        if race:
            for side in (-1, 1):
                for j in (0, 1, 2):
                    if n == "apex":
                        p = (side * (586 + j * 55), 298, 2113 - j * 29)
                    else:
                        p = (side * (491 + j * 42), 293, 2175 - j * 32)
                    with b.local(p, (side * 0.5, 0, 1), roll=side * 0.226):
                        b.block(0, 0, -12, 8, 116 - 14 * j, 42, 3, black, CARBON, k=1)
                        b.box(0, 0, 10, 3, 101 - 14 * j, 2, satin)
    if n == "ridgeback":
        # Open vertical grille slots, recovery-frame fasteners and treaded running bars.
        for u in (-2.5, -1.5, -0.5, 0.5, 1.5, 2.5):
            b.frame(124 * u, 884, 2192, 88, 358, 44, 5, 0x445058, ALLOY, k=5)
        for s in (-1, 1):
            for x in (302, 360, 530):
                b.disc(s * x, 515, 2394, 12, 7, satin, k=6)
    if n == "monarch":
        b.frame(0, 929, 2355, 896, 396, 83, 14, steel, ALLOY, k=6)
        for t in (-1, 1):
            for i in range(1, 9):
                x = t * (40 + 44 * i)
                b.block(x, 922, 2352, 8, 298, 20, 3, 0xA3AEBC, ALLOY, k=1)
    if n in ("pickup", "ridgeback", "monarch"):
        width, top, z, depth = {
            "ridgeback": (920, 389, 62, 2040),
            "monarch": (946, 376, 61, 1887),
            "pickup": (972, 342, 344, 2235),
        }[n]
        for side in (-1, 1):
            with b.local((width * side, top, z), (side, 0, 0)):
                b.block(0, 0, 2, depth, 72, 133, 32, black, k=4)
                b.block(0, -14, 69, depth - 76, 17, 8, 8, steel if lux else 0x4E5B67, k=2)
                for i in range(21):
                    b.box((i - 10) * (depth - 145) / 21, 35, 9, 19, 8, 102, 0x444649 if not lux else 0x9D9FA3)
    if n == "van":
        # High-mounted clearance lamps on the cargo shoulders.
        for t in (-1, 1):
            with b.local((t * 831, 2008, -2563), (t * 0.4, 0, -1)):
                b.block(0, 0, -12, 74, 36, 52, 16, black, k=3)
                b.block(0, 0, 15, 64, 28, 10, 13, red, GLASS, 2, k=3)
    if n == "bus":
        for side in (-1, 1):
            for z in (-3100, -1640, 816, 2193):
                with b.local((side * 1261, 651, z), (side, 0, 0)):
                    b.block(0, 0, -4, 124, 51, 21, 12, dark, k=2)
                    b.block(0, 0, 9, 106, 35, 9, 9, amber, LED, k=1)
