# MVW Studio • original road fleet

Blender close models for the nine existing Aurum models (Pico, Meridian GT, Regent,
Apex GT, Veloce, Atlas, Summit, Ridgeback, Monarch) plus Courier and City Transit.
The working taxi has a separate livery and roof sign; the private Regent has no
sign. The Apex uses an alternate deck if an aftermarket wing is fitted. The GT
imports, Nissan Z32, Tesla models, boats and aircraft are separate.

## Using the models
Reload, open **J → Dealership**, or go to Aurum to inspect the lot and turntable.
Use **Seats & doors** or **C** while riding. Rotate the Body Shop preview and switch
the wheels, paint and wing. Clearances are based on the existing driving camera,
seat contact points, rolling radius and hinge masks. The dashboard text and speed
remain live. The modeled climate controls, gear selectors and bus validator are
scenery, not separate interactive controls or new systems.

No new network messages, endpoints, account permissions, prices, save keys, seat
assignments, public vehicle kinds, licence changes or physics. The existing static
asset service delivers the versioned MSV2 files. Files are independent gzip payloads, not a
change in HTTP Content-Encoding.

## Rebuild offline

Use the supported Node 24 runtime with the project's dependencies and a separate
Blender 5.3 process, NumPy included. Install Lato Heavy (SIL OFL) at the path used
by forge.py, or point it to an equivalent local Lato Heavy TTF. Use a Blender-readable
work directory. From the project root:

```sh
node tools/vehicles/mvw-reference.mjs "$WORK/references"
blender -b --factory-startup -t 6 --python-exit-code 1 \
  --python "$PWD/tools/vehicles/mvw/build.py" -- "$WORK/references" "$WORK/result"
# Inspect the saved .blend files in $WORK/result first, then update the test tree:
cp "$WORK"/result/mvw-*-v2.bin client/assets/vehicles/
node --test tests/mvw-studio.test.mjs tests/vehicle-assets.test.mjs tests/vehicle-seats.test.mjs tests/garage.test.mjs
npm test
```

The reference extractor only tags the original upholstery in its own process
so these triangles can be removed rather than covered. Recheck the seat routine
names and positions after an upstream refactor. The builder uses the original
game-authored MVW shapes, no third-party car meshes or textures. One Blender scene
per model. The four streams, joint numbers, circuits and finish hints are mesh
attributes. The light blades follow the two-rail traces in the reference. Blender
objects are also separated for hinged panels, wheels, glass and furnishings.
The artist source of truth is the Python build, not hand-edited compressed data.
Pass one or more variant keys at the end to limit a bake. PREVIEW_ONLY=1 skips
writing .blend files.

## Runtime
The synchronous street assets stay within the original four-material, 30k
triangle limit. Close models are loaded at under 12 m, retained to 16 m and used
immediately on Body Shop selection. Public traffic shares a set per model and
changes level for the near batch; distant impostors remain separate. Independent
private cars and showroom builds share immutable vertex data, but not their
animated instance buffers or aftermarket wheels. The near binding switches paint to Physical and the cabin and stock wheels
to Standard, wrapping the original paint, lamp, night, instance and damage
hooks. Glass, upgraded wheels, live screens and distant materials stay with the
original game. Each instance restores its road materials on exit and disposes
only its own near finishes on teardown.

MSV2 packs a 16-byte vertex as column streams: position (three signed 16-bit
integers at 0.2 mm), normal (three signed bytes), sRGB, joint, lamp, surface,
and visibility. Indices are unsigned modular deltas within the stream. Keep
the previous MSV1 files for open tabs. Surface assignments split at face
boundaries. A shared mipmapped grain texture feeds object-space microrelief,
leather pores and perforation, woven cloth, microsuede, quilting, lockstitch,
brushed metal, wood grain, carbon, rubber, lamp lenses and lacquer. The
Visibility field is a baked short-range contact term, not a dynamic shadow.
Glazing does not darken the interior; wheels are evaluated separately.

The .blend masters have per-face Principled BSDF materials and separate
color and visibility attributes. Use Material Preview. The upholstery geometry
and fittings are physical; fine textile patterns, light response, and live
instruments are specific to the engine, not baked into GLB textures.

Missing, unsupported or malformed files leave the regular model available.
Bump the filename and URL revision if the format changes. Smoke-test in a fresh
browser at High and Low, including night lights, turntable seat views, stock and
custom wheels, independent doors, cargo and bus doors, and a two-client drive.
