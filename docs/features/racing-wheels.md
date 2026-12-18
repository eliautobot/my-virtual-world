# Racing wheels | Body Shop
Original, unbranded Blender studies based on motorsport construction styles. Product names below
identify design references only, not licensed replicas, sponsorships or guaranteed fitments. No
manufacturer art, logos, meshes or textures are used by the game. The initial 18 Racing designs occupy the second
display section, not the first saved indices. Road covers the 13 non-utility models; utility includes
the electric pickup. Factory hubs, rolling radius, tyre envelope and handling stay unchanged.

| Family / ID | Design | Use | Reference | Design detail |
|---|---|---|---|---|
| Road 37 | Sextant | Time attack | [Volk Racing TE37 SAGA](https://rayswheels.co.jp/en/products/brand/detail/322/) | Six tapered arms, chamfered edges and a concave bronze centre. |
| Road 38 | Relay | Circuit | [Enkei RPF1](https://enkei.com/shop/wheels/racing/rpf1/) | Six close pairs of narrow ribs from the lug pockets to a stepped rim. |
| Road 39 | Kumo | Time attack | [Advan Racing GT Beyond](https://yokohamawheel.jp/brand/advan_gt/index_jpn_beyond.html) | Five broad concave blades with relieved sides and a deep lip. |
| Road 40 | Decima | Circuit | [Volk Racing CE28N-plus](https://www.rayswheels.co.jp/en/products/brand/detail/215/) | Ten tapered spokes and a compact lightened hub. |
| Road 41 | Mulsanne | Endurance | [BBS E88 CL](https://www.bbs-usa.com/race_wheels/wheel_details.cfm?wheel=63) | Gold split mesh, a single centre lock and a polished modular rim. |
| Road 42 | Crest RS | GT sprint | [Apex VS-5RS](https://apexwheels.com/blog/technical-discussion/what-are-the-differences-between-the-vs-5-and-the-vs-5rs) | Five milled Y-spokes with a late fork and a pronounced concave face. |
| Road 43 | Truss | Circuit | [Enkei NT03+M](https://enkei.com/shop/wheels/racing/nt03m/) | Twelve narrow beams joined by a raised perimeter brace. |
| Road 44 | Gravel | Rally | [OZ Rally Racing](https://www.ozracing.com/alloy-wheels/oz-racing/sport/rally-racing) | Shielded dish with a stepped outer row of cooling windows. |
| Road 45 | Tarmac | Rally | [OZ Superturismo Evoluzione WRC](https://www.ozracing.com/uk/alloy-wheels/oz-racing/sport/Superturismo%20Evoluzione%20WRC) | Sixteen slim radial spokes, a white rim and a red centre collar. |
| Road 46 | Stratos | Rally | [Compomotive TH2](https://www.comp.co.uk/products/product.asp?item=th2-1781-34-163) | Two tiers of narrow cooling windows with a broad bridge ring. |
| Road 47 | Daito | Drift | [WORK Meister S1 3P](https://www.workwheelsusa.com/product/meister-s1-3p/) | Five rounded arms framed by a recessed fastener row and polished dish. |
| Road 48 | Holeshot | Drag | [WELD AlumaStar](https://www.weldwheels.com/wheels/forged/alumastar) | Five scalloped star blades with machined edges inside a deep lock ring. |
| Utility 23 | Baja | Desert | [Method 101](https://www.methodracewheels.com/pages/beadlock-wheels) | Twelve tapered webs, open lug hub and an outer clamping ring. |
| Utility 24 | Dry Lake | Desert | [Method 103](https://www.methodracewheels.com/collections/meta-all-wheels/products/103-beadlock-machined) | Short round windows in a solid face with a machined outer ring. |
| Utility 25 | Granite R | Rock race | [Raceline Monster RT232](https://racelinewheels.com/products/rt232-monster) | Eight heavy relieved spokes in a bright bolted beadlock. |
| Utility 26 | Sahel | Rally raid | [BRAID Fullrace T Dakar](https://braidusa.com/products/fullrace-t-dakar) | Short flared spokes around a wide dished six-lug centre. |
| Utility 27 | Traverse R | Rally raid | [BRAID Fullrace T Beadlock A](https://braidusa.com/collections/rally-raid/products/braid-fullrace-t-beadlock-a) | Twelve stout webs with a contrasting red clamping ring. |
| Utility 28 | Atacama | Rally raid | [EVO Corse DakarZero](https://evocorse.com/wp-content/uploads/2025/07/DAKARZERO-15_16_17_eng.pdf?x63866) | Twelve straight ribs, scalloped shoulders and a recessed lug bowl. |

The default face colour is part of the wheel design, not a second purchase. Original finish resets
the repaint slot to zero. Thumbnail order and physical fit: [Fitted coachwork](fitted-coachwork.md).
Pricing: [the shared ledger](garage-pricing.md). For verification use
`node --test tests/{racing-wheels,atelier,garage,garage-prices,parts-store}.test.mjs`, plus a normal
browser session: J → Body Shop → Wheels → Wheel. Check both family boundaries before confirming.

## Brake clearance
Race wheels alone supply a rotor radius from the Blender profile. The garage builder omits known
chassis caliper faces in the local hub envelope on both private detail levels, never the shared
factory geometry. A four-instance caliper mesh is positioned with the wheel, then the last axle
rotation is undone. The rotor turns inside the stationary jaws. Steering, body bank and suspension
are retained. Stock and previous rim options keep their old paths. The brake finish follows the
installed brake package. This is visual fitment; wheel choice alone never adds stopping power.

## Select — owner picks
These original designs are shown first. Nameplate references describe styling only: all models
use MVW tyre sizes and hub positions, not physical interchange specifications. The repeated DR-63
listing represents one option. Confirm a Select set with the standard fit checkout. Reset the
alloy selection to restore its default colour and sheen. Same endpoints and save schema.

| Family / ID | Design | Use | Reference | Design detail |
|---|---|---|---|---|
| Road 49 | Boulevard | Muscle | [American Racing Torq Thrust M](https://ntwonline.com/17x8-5x120-4-50bs-torq-thrust-m-black-machined-lip/) | Five rounded gloss-black petals and a bright, deep machined lip. |
| Road 50 | Gilt V | Street | [Revolution Racing RR11](https://www.bbwheelsonline.com/revolution-racing-rr11-wheels-rims-18x8-5x4-5-5x114-3-matte-gold-40mm-rr11-18851143_40mg/) | Matte gold lattice with paired tips, open diamonds and a recessed lug bowl. |
| Road 51 | Nightfall | Muscle | [American Racing TTF](https://www.threepiece.us/american-racing-ttf-5x114-3-20x9-5-32-gloss-black-w-ddt-lip/) | Five sharply creased black blades taper into the hub inside a dark turned lip. |
| Road 52 | Axis 05 | Circuit | [Enkei PF05](https://enkei.com/shop/wheels/racing/pf05/) | Five softly flared dark silver paddles with raised ends and a rolled outer edge. |
| Road 53 | Axis 06 | Club sport | [Enkei PF06](https://enkei.com/shop/wheels/racing/pf06/) | Six fine curved roots radiate around a bright red inset cap and a stepped dish. |
| Road 54 | Sector GT | Super GT | [Enkei GTC02](https://enkei.com/shop/wheels/racing/gtc02/) | Six close pairs of slender relieved arms over a deep silver lug bowl. |
| Road 55 | Halo V | Street | [Enkei Kojin](https://enkei.com/shop/wheels/tuning/kojin/) | Long satin silver spokes bridge the rim edge, leaving a small five-lug centre. |
| Road 56 | Shinobi | Drift | [Enkei T6R](https://enkei.com/shop/wheels/tuning/t6r/) | Six gloss-black tapered arms rise from a deep hub onto a squared shoulder. |
| Road 57 | Pulsar | Street | [Enkei Quasar](https://enkei.com/shop/wheels/performance/quasar/) | Five flat bronze spars with raised borders, a black cap and a turned outer lip. |
| Road 58 | Copper V | Tuning | [Enkei EV5](https://enkei.com/shop/wheels/performance/ev5/) | Five bronze trapezoids, a drilled dual-pattern hub and a polished rim. |
| Road 59 | Thunder | Tuning | [Enkei Raijin](https://enkei.com/shop/wheels/tuning/raijin/) | Seven silver wishbones with long, fine forks reaching a slim outer hoop. |
| Road 60 | Heritage 92 | Classic | [Enkei ENKEI92](https://enkei.com/shop/wheels/classic/enkei92/) | Gold basketweave, four deep lug recesses, a black cap and a wide polished step. |
| Road 61 | Launch 71 | Drag | [WELD RT-S S71](https://dragracingwheels.com/weld-racing-rt-s-s71-drag-wheel-18x5-black-medium-pad-5x4-75-2-7-backspace-71lb8050b27a/) | Black five-point star with bright cut shoulders, oversized lug seats and a tall sidewall. |
| Road 62 | Apex H | Circuit | [König Hyperspec](https://dragracingwheels.com/konig-hyperspec-17x9-5x100-et40-anthracite-metallic-wheel-w-mirror-machined-lip-knurled-bead-knghp97510406/) | Five narrow-waisted anthracite paddles and a mirror-cut stepped lip. |
| Road 63 | Shadow 63 | Street | [Drag DR-63](https://semotors.com/products/drag-wheels-dr-63-17x7-4x100-4x114-flat-black-et40-5-spoke-rims) | Flat black five-spoke face framed by a plain lip and eight machined lug seats. |
| Road 64 | Noir Split | Show | [SPLUX SA-01](https://www.spluxwheels.com/products/sa-01-5-spoke-step-lip-polished-aluminum-piano-black-wheels) | Polished split arms over piano black, recessed black fasteners and a deep step. |
| Road 65 | Rosé MJ | Forged | [RVRN RV-MJ010](https://rvrnwheel.com/collections/jdm/products/1-piece-forged-wheels-series-rv-mj010) | Rose-metal centre, five swept shoulders, flush disc cap and a contrasting black rim. |
| Utility 29 | Outrider | Trail | [American Racing AR23](https://realtruck.com/p/american-racing-black-ar23-wheels/arw-ar236782b/) | Matte black truck dish, five radiused windows, eight lug seats and a raised centre cap. |

Alternate photo references: [RR11](https://www.maperformance.com/products/revolution-racing-rr11-gold-18x8-5x114-3-rr11-18851143-40mg),
[GTC02](https://www.tegiwa.com/products/enkei-gtc02-alloy-wheel-18x8-et35-5x100-hyper-silver-75mm-cb)
and [AR23](https://brixton4x4.com.au/products/american-racing-ar23-satin-black).

## Axle convention

Each wheel template uses local **+X outboard**. The tyre, bead and barrel span the axle;
the decorative face, lugs and centre cap occur once. On the negative-X side, the shared
mount rotates the template by π about Z before applying roll and steering. Do not negate
instance scale or duplicate the face when exporting. In the Blender studio scene the same
turn is around Y. Brake jaws follow the mount and steering but cancel the signed local spin.

Test: `node --test tests/wheel-mounts.test.mjs tests/racing-wheels.test.mjs tests/vehicle-assets.test.mjs`.
Inspect both sides on a turntable and look through a steered front wheel. The inboard view
should show a recessed barrel and the back of one rotor, with only one set of spokes beyond.
This is a geometry and mounting change; rim IDs, inventory, costs and saves are unchanged.
