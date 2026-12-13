# Driving off road

Drive normally. Each tire touching the ground contributes a quarter of the resistance and its own grip. A shoulder under two tires is slower than uninterrupted pavement but faster than driving the whole car across grass. Backing up uses the same rules. The bridge deck takes precedence over water below. Existing deep-water limits and the option of reversing back to the shore are unchanged.

- Grass bends; wheels kick up cuttings. Shrubs and hedges add extra resistance and shed leaves. Dirt and sand throw up dust and grit. Mud, snow and ice have less grip. There is no road burnout smoke from these contacts.
- Driving through crops leaves two ruts and breaks the plants between them. This is temporary visual crop damage, not an economy penalty or an edit to a saved map. Ploughed but unplanted soil gets dirt marks, not a crop. Minor tracks last up to 32 seconds, planted tracks up to three minutes, fading in the final fifth.
- Shallow water splashes from the actual wet tires. Spray, mist and ripples use the existing water system.
- Settings → Vehicles adjusts the sound of the driver's car and nearby traffic. The three new recordings of tire spray, brushing leaves and breaking stalks were generated with ElevenLabs. They are local assets covered by the sound-effects license. No external sound service or credential is needed for playback.

## Integration

Both physics hosts call the shared surface sampler from the 60 Hz road step. Autonomous traffic still follows its road timetable. The renderer uses the same sampler on the wheel contact points in the vehicle stream, independently of the user's foliage quality. It adds a bounded particle pool and a camera-local two-channel mask (768² on High, 512² otherwise; at most 20 updates/s while changing). No rebuild of the ground or crop meshes.

A driver and anyone watching see damage immediately. The server reconstructs tracks under grounded vehicles from accepted poses, not client-specified paint coordinates. No new client commands, HTTP routes or stored world fields. Nearby protocol 3 viewers receive small WebSocket messages: `{ t: "vfurrows", epoch, strokes }`. Each stroke is `[id, x0, z0, x1, z1, halfTrack, age]`, distances in cm, age in seconds. A new area replays recent nearby damage; existing views receive only changes. Maximum 48 per message, 4,096 retained by the server and 6,144 local segments including individual tire marks. Older tracks may be evicted sooner on busy fields. The log is not saved across restarts.

During a rolling update, refreshed browsers can simulate surface resistance and draw tracks from observed drives on an older host. Restart the game server to activate server-side driving and replay for people who arrive later.

## Verification

Run `node --test tests/vehicle-surface.test.mjs tests/vehicle-tuning.test.mjs tests/island-driving.test.mjs`. In a throwaway island world, drive one side onto a grassy verge, cross a hedge and a grain field, stop, then join nearby from a second account. Check that the path is still visible without the driver moving. Enter the shallows and reverse out. Repeat with server driving; the wheel sounds should follow the contacts and fade away at rest.
