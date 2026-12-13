# Wildlife field guide

The free-roaming catalogue has **43 entries**: 16 shared and 27 ambient. These are game roles, not 43 taxonomic species. An elder stag is a role, white tigers share a hunting profile with tigers, and flying and beach gulls have separate entries. The fishing minigame has its own catch catalogue and motion system.

The previous "graze" family gave predators the same wander-and-pause rules as herbivores. Ambient paths largely ignored neighbours. Separately, the last half of a swimming stroke could blend into an invalid texture row, shrinking the animal to a point. The changes below separate those problems: a mind selects an activity, a path moves the animal, and a pose expresses what it is doing.

## Shared / The forest edge

| Catalogue ID | Role | What to watch for |
| --- | --- | --- |
| wolf | Pack hunter | The pack singles out one animal and fans out on both sides. It chases in bursts, patrols its range and can call at night. |
| tiger | Ambush hunter | Stalks deer, boar, goats or sheep. It waits low near striking range, sprints, then rests before hunting again. |
| white-tiger | Highland ambush hunter | Uses the same tactics in high country. Rivals closer to home hold their ground while visitors turn away. |
| black-bear | Opportunistic forager | Sniffs, roots and browses. A bear with a waterside haunt can work down the bank and face the water to fish. |
| fox | Curious small predator | Investigates, digs and pounces. Its presence can flush a rabbit. People can still earn trust, pet, offer treats and play fetch. |
| deer | Herd prey | Alternates grazing, browsing and grooming. Watches a nearby alarm, runs from pursuit, then pauses to recover. |
| elder-deer | Herd sentry | Can accompany the herd or roam alone. Stands watch, turns and signals a warning when the group is alarmed. |
| moose | Waterside browser | Browses high and keeps to the vicinity of water. Only a pack of four or more wolves considers it as quarry. |

## Shared / Herds and farmyards

| Catalogue ID | Role | What to watch for |
| --- | --- | --- |
| wild-boar | Rooting omnivore | Searches the soil in short side-to-side sweeps, sniffs and grooms. The group scatters when a hunt starts. |
| goat | Hillside browser | Chooses suitable ground, browses, grazes and watches. Regroups after a disturbance and can flee cats or wolves. |
| horse | Social grazer | Individuals graze, sniff, groom or look up at different times. A fleeing neighbour can put the group on alert. |
| sheep | Flocking grazer | Feeds in tighter patches, follows when separated and flees a direct threat. A nearby alarm alone causes vigilance. |
| cow | Pasture grazer | Alternates feeding and grooming. Nearby bulls draw the group together. Stands watch instead of stampeding. |
| bull | Pasture lookout | Seeks nearby cows, sniffs and faces a disturbance. Guards without charging people. |
| chicken | Ground forager | Takes short walks between pecks, grooms, responds to a dawn call and settles for the night. |
| rooster | Flock sentry | Stays near its hens. A dawn display draws them closer; an alarm interrupts the morning routine. |

## Ambient / Fresh water and shallows

| Catalogue ID | Role | What to watch for |
| --- | --- | --- |
| duck | Dabbling waterfowl | Paddles in loose lanes, tips bill-first to feed, then resurfaces and preens. Accelerates away from danger. |
| swan | Defensive waterfowl | Glides in pairs when company is present. Reaches down with its neck to feed and faces an intruder before yielding. |
| fish | Freshwater prey | Swims below the surface between evening leaps instead of disappearing. Darts away from an otter, eagle or alligator. |
| otter | Diving hunter | Rolls, dives and follows freshwater fish in its own pond. Breaks off to evade an alligator. |
| beaver | River forager | Keeps to slow river stretches, turns with the channel and dives for cover near a disturbance. |
| alligator | Ambush hunter | Cruises low, closes slowly on a duck or fish, then bursts forward. A missed pass has a recovery period. |
| flamingo | Coastal wader | Steps between feeding spots in shallow sea water. Lowers its bill when feeding and looks up at nearby threats. |

## Ambient / Wings and woodland

| Catalogue ID | Role | What to watch for |
| --- | --- | --- |
| songbird | Flocking prey | Rapid wingbeats lead into short glides and a continuous landing. Pecks on the ground and takes flight when startled. |
| crow | Wary flock forager | Alternates flap and glide, settles to forage and takes off when a person or hunter comes close. Can scatter crabs. |
| parrot | Social forest bird | Lands with the flock, pauses to groom and climbs away from intruders. |
| hawk | Daytime hunter | Scans in wide circles and banks into a descending pass toward a rabbit or songbird. Climbs back after the pass. |
| owl | Night hunter | Works tighter, lower circuits over forest. Can swoop on a rabbit during the short overlap at dusk. |
| eagle | Highland hunter | Soars above upland terrain. Can dive toward a rabbit or a fish near the surface when their ranges overlap. |
| rabbit | Small ground prey | Hops between feeding spots. Pauses with ears up at a distant warning, then darts away from a predator or walker. |

## Ambient / Shore and reef

| Catalogue ID | Role | What to watch for |
| --- | --- | --- |
| gull | Aerial opportunist | Circles over shore or reef and dips after a crab or reef fish. A close pass scatters its quarry. |
| gull-beach | Shoreline flock | Glides longer than the smaller birds, lands to peck and lifts away from a walker. Its presence can flush crabs. |
| crab | Shore scavenger | Moves sideways in short dashes between pauses to sift the sand. Raises its claws or flees nearby birds. |
| butterfly | Pollinator | Alternates brisk fluttering with low, slower nectar passes. Veers from a nearby bird or walker. |
| firefly | Signalling insect | A group pulse travels through the swarm with an individual delay over each insect’s own glow rhythm. |
| sea-turtle | Reef forager | Alternates low feeding passes with a rise for air. Dives away from a nearby shark. |
| reef-fish | Schooling prey | Weaves above the reef, maintains spacing and scatters away from sharks, marlin, dolphins or diving gulls. |

## Ambient / Open water

| Catalogue ID | Role | What to watch for |
| --- | --- | --- |
| shark | Cruising hunter | Patrols at changing depth. Peels away from its circuit to chase a school, then returns after a pass. |
| marlin | Sprint hunter | Makes a fast, short pursuit and occasionally clears the surface in a continuous arc. |
| dolphin | Social hunter | Travels with the pod. Members surface and breach at different times and can peel away after reef fish. |
| whale | Deep-water traveller | Takes several breaths, pitches into a long dive, rolls gently at depth and climbs back toward the surface. |
| manta | Filter feeder | Banks slowly through feeding passes instead of pursuing reef fish. Changes fin cadence as it turns. |
| jellyfish | Drifting invertebrate | Each bell has its own pulse rate, slow tilt and vertical drift. The bloom does not chase other swimmers. |

## Implementation and limits

- **Shared.** The server wakes nearby regions at 2 Hz. A single spatial snapshot includes neighbours across region edges. People and vehicles interrupt hunts. Rivals, direct pursuit, a one-hop warning, recovery and ordinary routines have different priorities. An unsuccessful hunt ends on contact, timeout, stalled approach, lost target or interruption. The simulation never removes a seeded animal, depletes fish, injures a player or changes ownership. A call is a pose and a social signal, not a new sound recording.
- **Ambient.** Seeded paths follow the clock, hour, weather and current terrain. Local detail is per viewer: four scans a second inside 240 m with a 64 m neighbour rim. Nearby shared hunters can frighten ambient animals, but the browser cannot change a shared plan. Camera motion alone never scares wildlife. Local chases use limited travel speed, target memory, a cooldown and a return toward the original path. Vegetation, prey density, hunger, reproduction and death are not simulated as a food economy. Feeding is an animation at a suitable location.
- **Terrain.** Shared routes check the destination and intermediate ground at intervals of at most three metres, including habitat, roads, pads and water. A map change re-evaluates affected populations. Ambient feeding routes, water depth and terrain caches invalidate on ground changes. No new lake groups on ice or plunge pools. Aquatic guards are approximations, not collision meshes or a fluid simulation.
- **Protocol.** Existing fauna snapshots and faunaUp deltas remain compatible. For non-foxes the optional tenth member field is an activity string. The first nine fields stay positional. Fox actions keep their numeric IDs, orbit arguments and stick payloads. No save migration or new endpoints. Shared changes require the host to reload its simulation code.
- **Animation.** Resolve the wrapped pair of texture rows and blend in double precision per instance. Clamp one-shots. Maintain individual phase, short reversible gait fades and hysteresis at both LOD boundaries. Near rigs layer four gesture channels on top of the gait. Built animals use a continuous per-instance phase. Only used spans upload; one near contact batch and the existing local water field serve the population. The original assets remain intact.

Design references for selected roles: [NPS wolf ecology](https://www.nps.gov/articles/life-of-a-wolf.htm), [Smithsonian tiger](https://nationalzoo.si.edu/animals/tiger), [Cornell mallard](https://www.allaboutbirds.org/guide/mallard/lifehistory), [NOAA giant manta ray](https://www.fisheries.noaa.gov/species/giant-manta-ray). Game timings, distances, prey lists and population rules are design choices.

### Foot contact, heading and rig calibration

- Shared walkers turn toward their actual displacement, accelerate and decelerate into the next plan. A small clock correction holds a step rather than walking backwards. Fox orbits and timed tricks use their exact path. For moving feet `fauna-travel.js` advances the cycle by **rendered travel ÷ (rendered size × stride)**, accounting for slope. The cycle need not restart when velocity changes. A rig’s natural beat selects walk, trot or run; it is not a playback speed limit. Rabbit and crab use their own distance cycles, with sideways travel for the crab.
- Near the camera the stance plane uses fore, rear and lateral track samples on a bilinearly interpolated height cache. Road tops and terrain edits participate. This is not four independent IK solves or collision against scattered props. Sharp ledges, very fast turns and starts or stops during a blend can still give imperfect contact. Swimmers and flyers are not constrained to the ground: their travel, beat and steering are related but they can glide.
- Load-time only: `fauna-stride.js` adjusts weights on all three ground mesh levels, corrects overfolded forefeet, sets sole clearance and retimes biped toe paths. The shared module worker runs off the draw thread where supported; otherwise the identical fit runs locally. `fauna-expression.js` centers the actual muzzle, not the head matrix. `fauna-trim.js` corrects individual flippers, feathers, talons and tentacles. Waterfowl tuck their flight feathers during rest and swim only. The HTTP binaries and fishing-game catches are unchanged. Do not bake these adjustments into replacement assets and also apply them at load time.
- When replacing a rig, recheck the model key, joint order, +X forward axis, unit size, foot anchors, unscaled belly and wing pivots, stance phase and grazing reach. Run `node --test tests/fauna-*.test.mjs tests/wildlife-*.test.mjs tests/fox-play.test.mjs`. In the browser compare fixed side views with a ground reference at several scales and speeds, look straight down travel, orbit through a gait change and both LOD thresholds, then replay the last and first strokes of a swim. Verify an actual failed-asset fallback separately from the fitted rig.

## Freshwater fish

These ambient fish use the existing fishing models, not extra shared herd entries. Look for yellow perch
and bluegill in loose schools and largemouth bass and northern pike on individual patrols in lakes.
Rainbow trout, brook trout and smallmouth bass favor river runs. They face the current, shift depth
and dart to feed or to escape a disturbance. Species and lengths vary with the site.

The camera only activates nearby groups. **Fewer** limits them and **Off** hides them. Rapids,
frozen water and very shallow places can be empty. A visible shoal does not guarantee a catch.
