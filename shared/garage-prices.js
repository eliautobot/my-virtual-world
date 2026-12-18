// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Frozen US price snapshot. Sources, kit sizes and substitutions: docs/features/garage-pricing.md.
// A USD cent is a ledger unit. No network pricing, floating point totals or stage multipliers.
function cents(usd) {
  const value = Math.round(usd * 100);
  if (!Number.isSafeInteger(value) || value <= 0 || value / 100 !== usd) throw Error('Invalid garage price');
  return value;
}
const msrp = (usd, priceModel) => Object.freeze({ price: cents(usd), priceBasis: 'US MSRP', priceModel });
const reference = (usd, priceModel) => Object.freeze({ price: cents(usd), priceBasis: 'US reference', priceModel });
export const vehiclePrices = Object.freeze({
  compact: reference(16695, '2024 Mitsubishi Mirage ES'),
  sedan: reference(47800, '2026 Ford Mustang GT Fastback'),
  taxi: reference(24695, '2026 Honda Civic Sedan LX'),
  z32: msrp(35890, '1992 Nissan 300ZX Twin Turbo'),
  apex: reference(65080, '2026 Ford Mustang Dark Horse'),
  veloce: reference(120300, '2026 Chevrolet Corvette Z06 1LZ'),
  suv: reference(30920, '2026 Honda CR-V LX'),
  pickup: reference(39585, '2026 Ford F-150 XL'),
  ridgeback: reference(49585, '2025 Ford Bronco Badlands'),
  monarch: reference(153900, '2026 Mercedes-Benz G 550'),
  cybertruck: msrp(79990, '2025 Tesla Cybertruck AWD'),
  nsx: msrp(84000, '1997 Acura NSX coupe'),
  gtr: msrp(174990, '2017 Nissan GT-R NISMO'),
  f40: reference(395000, '1991 Ferrari F40 (U.S.)'),
  gt3: msrp(161100, '2022 Porsche 911 GT3'),
  f8: msrp(270530, '2020 Ferrari F8 Tributo'),
  p930: reference(53475, '1986 Porsche 911 Turbo (U.S.)'),
  rx7: msrp(32500, '1993 Mazda RX-7 Turbo'),
});

// In saved option order, excluding stock. Each number buys a complete in-game option.
// Paint is one unlock per title. Finishes are separate unlocks even at the same price.
const line = (...values) => Object.freeze(values.map(cents));
const colours = (count, usd) => Object.freeze(Array(count).fill(cents(usd)));
const road = {
  paint: line(283.77),
  finish: line(74.95, 74.20, 74.95, 74.20, 74.95, 74.20),
  nose: line(275, 625, 1990, 275, 625, 1990),
  sill: line(769, 1399, 2199, 769, 1399, 2199),
  tail: line(1199, 1399, 1599, 1199, 1399, 1599),
  wing: line(565, 1195, 2820, 565, 1195, 2820),
  hood: line(2099, 2199, 2099, 2099, 2199, 2199),
  rim: line(530, 995, 1655, 995, 1705, 530, 995, 1655, 995, 1705,
    1655, 995, 1655, 995, 1705, 1655, 1705, 530, 1705, 1655,
    1655, 995, 1705, 995, 1705, 1655, 1655, 1705, 530, 1655, 1705, 1655, 995, 1655, 995, 1705,
    1655, 995, 1705, 1655, 1705, 1655, 995, 1655, 1655, 995, 1705, 1705,
    995, 995, 1655, 1655, 1655, 1705, 995, 995, 995, 995, 995, 995, 1705, 1655, 530, 1705, 1705),
  alloy: colours(16, 117.35),
  caliper: line(420, 665, 880, 1275, 1680, 2190),
  caliperPaint: colours(17, 94.50),
  glow: colours(16, 99.99),
  trim: colours(12, 58.68),
  induction: line(1750, 2833.87, 10500, 1750, 2833.87, 10500),
  engine: line(1160, 1299, 1160, 1299, 1160, 1299),
  intake: line(490, 1535, 490, 490, 1535, 1535),
  exhaust: line(1485, 1435, 1400, 1485, 1435, 1400),
  gearbox: line(4630, 6999, 4630, 4630, 6999, 6999),
  map: line(415, 850, 415, 415, 415, 850),
  suspension: line(310, 2250, 310, 310, 2250, 2250),
  brakes: line(2020, 14000, 2020, 2020, 14000, 14000),
  tires: line(1235.96, 3044, 1235.96, 1235.96, 1235.96, 3044),
  handling: line(875, 1405, 875, 875, 1405, 1405),
  diff: line(450, 1215, 450, 450, 1215, 1215),
  light: line(2199, 4399, 2199, 2199, 4399, 4399),
  bias: line(285, 280, 285, 285, 280, 280),
};
const utility = {
  ...road,
  nose: line(1055, 144.99, 1195, 1055, 144.99, 1195),
  sill: line(1124.10, 574.99, 299.99, 574.99, 1124.10, 299.99),
  tail: line(220, 1000, 1095, 220, 1000, 1095),
  rim: line(785, 1355, 1875, 1355, 2730, 785, 1875, 1355, 2730, 1875,
    2730, 1355, 1875, 1875, 2730, 1875, 1355, 2730, 1355, 1875, 1355, 1875,
    1875, 2730, 1875, 1355, 2730, 1875,
    1355),
  induction: line(1750, 2833.87, 10250, 1750, 2833.87, 10250),
  suspension: line(310, 2250, 1955, 310, 310, 2250),
  tires: line(1235.96, 3044, 3055.96, 1235.96, 1235.96, 3044),
};
const pickup = { ...utility, wing: line(80, 379.99, 1530, 80, 379.99, 1530) };
const electric = {
  ...pickup,
  hood: line(1360, 2199, 1360, 1360, 2199, 2199),
  motor: line(11900, 13900, 11900, 11900, 13900, 13900),
  inverter: line(2400, 9360, 2400, 9360, 2400, 9360),
  battery: line(12750, 29000, 12750, 12750, 29000, 29000),
  map: line(599, 2699, 599, 599, 599, 2699),
};
const twins = { ...road, induction: line(3160, 5667.74, 3160, 3160, 5667.74, 5667.74) };

export function partPrice(spec, key, n = 1) {
  const book = spec.ev ? electric : spec.model === 'z32' ? twins :
    spec.model === 'pickup' ? pickup : spec.truck ? utility : road;
  const price = Object.hasOwn(book, key) && book[key][n - 1];
  // A catalog mistake must never silently become a free upgrade.
  if (!Number.isSafeInteger(price) || price <= 0) throw Error('Missing garage price: ' + key + ':' + n);
  return price;
}
