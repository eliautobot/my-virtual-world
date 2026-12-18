# Forged calipers

The six existing brake kit levels use Slim (4 pistons), Enduro (6), Compact (2), Sport (4), Track (6) and GT (8). Racing and Select wheels without a tune get the Sport body with the car’s default paint. Otherwise a rim change alone leaves factory brake hardware intact. No changes to saved builds, prices, or handling. Use Body Shop → Tuning → Brakes on open wheels, or inspect Brakes at the parts counter.

The same models serve the inspection counter, garage and driving renderer. The six Blender exports in brake-castings.js each have three coachwork-format streams on a 180 mm rotor radius, oriented along local +X. Preserve that order: outer bank, bridge/pins/line, inner bank. A full-size assembly has pads 23 mm either side of the disc centre. The counter rotates that axis onto +Z. Wheel pockets set the available axial depth. One-piece factory wheel meshes use only the outer bank. The Veloce and deep eight-lug hubs have reduced radial pad depth. The vehicle instances share one indexed draw per car. The rotating wheel, not the stationary caliper, receives shutter motion.

The RG8 shutter keeps the low four bits of green for hub number and the upper bits for the finish of a covered surface. The far bank must not be reconstructed on top of a solid disc. A fully occluded detail cannot be read from the scene, so the shutter estimates its illumination from nearby samples.

Run node --test tests/{forged-calipers,racing-wheels,wheel-blur,wheel-mounts,parts-store}.test.mjs. Check the Veloce's original wheels and the Outrider utility rim, both steering directions, zero speed, and fast rotation. No external brake models or texture downloads required.
