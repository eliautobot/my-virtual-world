# Vehicle and parts price book

**One U.S. dollar = one VC.** Snapshot: 2026-12-15. The API and ledger use integer hundredths
of VC. A 16,695 VC title therefore has a wire total of 1,669,500. No currency scaling,
inflation, demand, discounts, dealer markup, additional taxes, labor or delivery charges.
No live price requests. Updating the book requires checking the model/trim, source and tests,
then deploying the shared module and server together. Never hot-edit a running catalog.

## Titles

MSRP = original U.S. base price for the model/trim, not auction, used or as-tested value.
Reference = a named comparable, not an MSRP claim about the MVW vehicle. The stainless,
dual-motor Cybertruck uses the indicated model year and AWD trim, not the Cyberbeast.

| MVW model | Basis | USD = VC | Price source |
|---|---|---:|---|
| Pico | Reference | 16,695 | [2024 Mitsubishi Mirage ES](https://www.iseecars.com/car/mitsubishi-mirage-price) |
| Meridian GT | Reference | 47,800 | [2026 Ford Mustang GT Fastback](https://www.ford.com/build-price/mustang/choose-model/) |
| Regent | Reference | 24,695 | [2026 Honda Civic Sedan LX](https://automobiles.honda.com/2026/civic-sedan/specs-features-trim-comparison) |
| 1992 300ZX Twin Turbo | MSRP | 35,890 | [1992 Nissan 300ZX Twin Turbo](https://www.jdpower.com/cars/1992/nissan-datsun/300zx-turbo/2-door-coupe) |
| Apex GT | Reference | 65,080 | [2026 Ford Mustang Dark Horse](https://www.ford.com/build-price/mustang/choose-model/) |
| Veloce | Reference | 120,300 | [2026 Chevrolet Corvette Z06 1LZ](https://www.chevrolet.com/performance/previous-year/corvette/z06) |
| Atlas | Reference | 30,920 | [2026 Honda CR-V LX](https://automobiles.honda.com/tools/build-and-price-trimwalk?modelseries=CR-V&modelyear=2026) |
| Summit | Reference | 39,585 | [2026 Ford F-150 XL](https://www.ford.com/trucks/f150/models/) |
| Ridgeback | Reference | 49,585 | [2025 Ford Bronco Badlands](https://www.ford.com/build-price/bronco/2025/choose-model) |
| Monarch | Reference | 153,900 | [2026 Mercedes-Benz G 550](https://www.mbusa.com/mercedes/vehicles/model/class-G/model-G550W4) |
| Cybertruck | MSRP | 79,990 | [2025 Tesla Cybertruck AWD](https://www.edmunds.com/tesla/cybertruck/2025/) |
| 1997 Acura NSX | MSRP | 84,000 | [1997 Acura NSX coupe](https://acuranews.com/en-US/releases/release-9024a86eed9a52dddb094c004c34c998-acuras-exotic-nsx-powers-up-for-1997) |
| 2017 Nissan GT-R NISMO | MSRP | 174,990 | [2017 Nissan GT-R NISMO](https://usa.nissannews.com/en-US/releases/2017-nissan-gt-r-nismo-pricing-announced-at-u-s-debut) |
| 1987 Ferrari F40 | Reference | 395,000 | [1991 Ferrari F40 (U.S.)](https://s3.amazonaws.com/amv-prod-cad-assets/files/ferrari-f40-archived-test-review-car-and-driverferrari-f40-full-story.pdf#page=7) |
| 2022 Porsche 911 GT3 | MSRP | 161,100 | [2022 Porsche 911 GT3](https://newsroom.porsche.com/en_US/2021/products/2022-porsche-911-gt3-pricing-updates-24060.html) |
| 2020 Ferrari F8 Tributo | MSRP | 270,530 | [2020 Ferrari F8 Tributo](https://www.iseecars.com/car/2020-ferrari-f8_tributo-price) |
| 1982 Porsche 911 Turbo | Reference | 53,475 | [1986 Porsche 911 Turbo (U.S.)](https://www.jdpower.com/cars/1986/porsche/911-turbo/2-door-coupe) |
| 1993 Mazda RX-7 | MSRP | 32,500 | [1993 Mazda RX-7 Turbo](https://www.jdpower.com/cars/1993/mazda/rx7/2-door-coupe-turbo) |

The 1987 F40 and 1982 Turbo have no same-year U.S. list price in this book. The F40 uses the
period test's $395,000 base including the embedded gas-guzzler tax but not $4,150 freight;
the Turbo uses the [U.S. return year](https://www.caranddriver.com/reviews/a15141687/1986-porsche-911-turbo-archived-road-test-review/). These references do not change the in-world model years.

## Aftermarket options

All upgrades are generic, not branded products. These are **reference** prices, not
claims of manufacturer pricing or fitment on a specific car. Prefer published MSRP or list
before discounts. Where none exists use the published retail/starting price of the named
product. Sources can change; the dollar amounts below are pinned. No performance-based
multipliers: a higher stage need not cost more. Wheel designs share kit price classes;
each colour costs the respective kit price. Tyres are four, wheels a kit, twins a pair.
Numbers follow option order unless the row identifies a group of interchangeable references.

| Slot | USD = VC | Basis |
|---|---:|---|
| Paint booth | 283.77 | [DipYourCar matte black mini car kit, regular comparison value](https://www.dipyourcar.com/products/matte-black-car-kit?finish=standard&size=mid-size&sprayer=gforce) |
| Satin / gloss | 74.95 / 74.20 | [DipPearl Frozen Clear gallon](https://www.dipyourcar.com/collections/dptc); [Glossifier gallon](https://www.dipyourcar.com/products/glossifier-gallon) |
| Rim / trim finish | 117.35 / 58.68 | [HyperDip Piano Black wheel kit](https://www.dipyourcar.com/collections/hyperdip-wheel-kits); [HyperDip badges kit, regular comparison values](https://www.dipyourcar.com/pages/emblem-dipping) |
| Underglow | 99.99 | [LEDGlow single-color car kit, regular list](https://www.ledunderbody.com/single-color-led-car-underbody-lighting-kits/) |
| Road front | 275 / 625 / 1,990 | [Ford M-16601-M65PP, M-16601-MPP, M-16601-MCF](https://www.performanceparts.ford.com/category/109/Spoilers-Body-Kits) |
| Road sides | 769 / 1,399 / 2,199 | [Anderson Mustang GR glass / GR carbon / GT5 carbon](https://andersoncomposites.com/products/shop-by/make_ford-vehicle-model_mustang-vehicle-trim_all-product-category_rockerpanels.html) |
| Road rear | 1,199 / 1,399 / 1,599 | [Anderson OE valance / GR diffuser](https://andersoncomposites.com/products/shop-by/vehicle-model_mustang-vehicle-trim_gt-product-category_reardiffuser.html); [AR Focus RS diffuser](https://andersoncomposites.com/products/shop-by/make_ford-model-year_2015-product-category_reardiffuser.html) |
| Wings | 565 / 1,195 / 2,820 | [Ford M-16600-GT350A, M-16600-S65PPG, M-17839-FP350S](https://www.performanceparts.ford.com/category/109/Spoilers-Body-Kits) |
| Hoods | 2,099 / 2,199 | [Anderson Mustang CJ 2013 / double-sided vented 2015](https://andersoncomposites.com/products/shop-by/vehicle-model_mustang-product-category_hood.html) |
| EV shield / ribs | 1,360 / 2,199 | [Ford M-16612-C20 hood add-on](https://www.performanceparts.ford.com/category/109/Spoilers-Body-Kits); [Anderson vented hood](https://andersoncomposites.com/products/shop-by/vehicle-model_mustang-product-category_hood.html) |
| Road wheels | 530 / 995 / 1,655 / 1,705 | [Ford M-1007K DC18X8BMF / DC19MB / DHBG / DHB](https://www.performanceparts.ford.com/category/25/Wheels) |
| Utility wheels | 785 / 1,355 / 1,875 / 2,730 | [Ford M-1007K-P1785MBM](https://performanceparts.ford.com/part/M-1007K-P1785MBM); [M1785BR / M1785FB / FRR](https://www.performanceparts.ford.com/category/25/Wheels) |
| Utility front | 1,055 / 144.99 / 1,195 | [Ford M-5018-BR4 and M-17757-BM](https://www.performanceparts.ford.com/vehicle/Bronco); [Rugged Ridge brush guard](https://realtruck.com/c/exterior-accessories/grille-guards-bull-bars/?filter=brand%3ARugged+Ridge) |
| Utility steps | 1,124.10 / 574.99 / 299.99 | [LoD BRS2140](https://realtruck.com/p/lod-offroad-signature-rock-sliders/lod-brs2140/); [Go Rhino RB20](https://realtruck.com/c/exterior-accessories/nerf-bars-running-boards/running-boards/v/ford/f150/); [Ionic 5-inch](https://realtruck.com/c/exterior-accessories/nerf-bars-running-boards/nerf-bars/) |
| Utility rear | 220 / 1,000 / 1,095 | [Ford M-2500-SG](https://www.performanceparts.ford.com/vehicle/Bronco); [Body Armor Eco](https://realtruck.com/p/body-armor-eco-series-rear-bumper/); [Bodyguard FT](https://realtruck.com/p/bodyguard-ft-rear-bumper/) |
| Pickup bed | 80 / 379.99 / 1,530 | [Ford tailgate liner](https://www.ford.com/product/bed-tailgate-liner-p2885079215?categoryID=2&pr_rd_page=2); [Go Rhino Sport Bar 4.0](https://realtruck.com/c/exterior-accessories/roll-bars/?filter=brand%3AGo+Rhino); [Yakima OverHaul HD system, regular](https://yakima.com/products/overhaul-hd-system) |
| Single turbo | 1,750 / 2,833.87 | [Ford M-9438-MAVU](https://performanceparts.ford.com/search/M-9438); [Precision Next Gen 6466](https://www.precisionturbo.com/en/p372190-turbochargers-street-race-next-gen-next-gen-6466-s-27304210239) |
| Z32 twins | 3,160 / 5,667.74 | [Ford M-9438-35TA pair](https://performanceparts.ford.com/search/M-9438); [Two 6466 units](https://www.precisionturbo.com/en/p372190-turbochargers-street-race-next-gen-next-gen-6466-s-27304210239) |
| Supercharger road / utility | 10,500 / 10,250 | [Ford M-6066-M8800 / F150SCA](https://performanceparts.ford.com/superchargers/) |
| Engine | 1,160 / 1,299 | [Ford M-6550-3V](https://performanceparts.ford.com/warranty/parts); [ModMax 4.6 rotating assembly](https://www.modmaxracing.com/product-p/99025046-2v.htm) |
| Intake | 490 / 1,535 | [Ford M-9603-M50CJ / M8B](https://performanceparts.ford.com/search/M-9603-M8) |
| Exhaust | 1,485 / 1,435 / 1,400 | [Ford M-5200-M8TCA / M8SBA / M8EBA](https://performanceparts.ford.com/search/cat-back_exhaust) |
| Transmission | 4,630 / 6,999 | [Ford M-7003-M6266](https://performanceparts.ford.com/search/7003); [PPG K-series sequential entry kit](https://www.ppgearbox.com/product-page/honda-k-series-sequential) |
| Maps | 415 / 850 | [Ford calibrations M-9603-M8 / EX30A](https://performanceparts.ford.com/search/M-9603-M8) |
| EV drive | 11,900 / 13,900 | [EV West LDU / performance LDU starter kits](https://evwest.com/tesla-drive-unit-comparison) |
| EV inverter | 2,400 / 9,360 | [EV West HyPer-Drive X1 / RMS 150 kW motor control hardware](https://evwest.com/controllers) |
| EV battery | 12,750 / 29,000 | [EV West 26.5 battery box / 78 kWh pack](https://www.evwest.com/batteries) |
| EV controller | 599 / 2,699 | [EV West T2C traction add-on / T2C controller](https://evwest.com/controllers) |
| Suspension | 310 / 2,250 / 1,955 | [Ford M-5300-KA / M-FR3A-MGTA handling pack](https://performanceparts.ford.com/search/18183); [Bronco M-18000-B1 lift](https://www.performanceparts.ford.com/vehicle/Bronco) |
| Brakes | 2,020 / 14,000 | [Ford M-2300-V fronts](https://performanceparts.ford.com/part/M-2300-V); [RacingBrake Corvette C7 carbon ceramic rotor kit MSRP](https://racingbrake.com/gm-crk-04/) |
| Tyres | 1,235.96 / 3,044 / 3,055.96 | [Michelin PS4S 275/35ZR18](https://www.tirerack.com/tires/tires.jsp?partnum=735YR8PS4SXL&tireMake=Michelin&tireModel=Pilot+Sport+4S); [Hoosier A7 P305/30ZR20](https://www.tirerack.com/tires/tires.jsp?partnum=03ZR0A7&tireMake=Hoosier&tireModel=A7); [BFG KO3 40x13.5R20LT](https://www.tirerack.com/tires/tires.jsp?partnum=035R0KO3&tireMake=BFGoodrich&tireModel=All-Terrain+T%2FA+KO3) |
| Steering | 875 / 1,405 | [Ford M-3504-FP350S / M-3200-EPAS](https://performanceparts.ford.com/category/23/SteeringSystems) |
| Differential | 450 / 1,215 | [Ford M-4204-F318C / MB Torsen](https://performanceparts.ford.com/search/IRS) |
| Light panels / shell | 2,199 / 4,399 | [Anderson fiberglass / dry carbon Mustang door sets as panel benchmarks](https://andersoncomposites.com/product-search/shop-by/vehicle-body-type_2doorcoupe-make_ford-product-category_doors.html) |
| Final drive | 285 / 280 | [Ford M-4209-88410 / 88331](https://performanceparts.ford.com/search/IRS) |

### Atelier — additional designs

Append-only per model. Prices for the new fictional variants are **substitutions**, not new vendor quotes:
each repeats a listed USD kit reference in the same family, exact cents (see the literal price rows in
`shared/garage-prices.js`). Additional road wheels use the existing four-wheel road references; utility
wheels use the utility sets. The new lip, aero and competition shapes reuse the corresponding three kit
prices; utility steps use the board, slider and tube references. Clear coats, alternative hoods and tunes
reuse the two relevant base references. The additional exhausts use the three existing complete systems.
The 300ZX retains twin-unit pricing; the electric pickup retains EV-specific power parts and no exhaust.
Finish, trim and light colours use the same per-unlock prices. More paint swatches are part of the
existing one-time paint purchase. Original part IDs, prices, installed values and saved builds do not migrate.
Option indices are not multipliers or promises of higher performance. Consult the preview before purchasing.

### Racing collection
The 12 new road and six utility profiles (IDs 37–48 and 23–28 respectively) use existing complete-set
reference values from the road or utility wheel rows above. These are original in-game designs. The prices
are not quotes for the manufacturers' products. [References and fit notes](racing-wheels.md).

### Select collection
Road 49–65 and utility 29 use the complete-set reference bands above, not retail prices from the
design references. The default face finish is included; repaint unlocks work as before.
