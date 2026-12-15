# My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
"""Run in a dedicated factory Blender, not the shared scene. See docs/features/mvw-studio.md."""

from pathlib import Path
import sys, os

sys.path.insert(0, str(Path(__file__).resolve().parent))
from coach import *
from cabin import cabin, finish_cabin


def main():
    args = sys.argv[sys.argv.index("--") + 1 :]
    src, out = map(Path, args[:2])
    out.mkdir(exist_ok=True, parents=True)
    for v in args[2:] or list(config) + ["aero", "regent"]:
        d = json.loads((src / (v + ".json")).read_text())
        n = d["n"]
        b = Builder(d["label"])
        original(b, d)
        lettering(b, n)
        lights(b, n, d)
        press(b, n, d)
        wheels(b, n, d)
        cabin(b, n, d)
        finish_cabin(b, n, d)
        b.finish(v, out, not os.getenv("PREVIEW_ONLY"))


main()
