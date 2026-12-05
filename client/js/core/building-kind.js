// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// What a world module's own building is, said as what it is: a Debate Hall, an Art Center, a radio station, an airport
// terminal — not the type it is built as underneath (an office: its desks and staff; 2026-12-04, the hall's card read
// "Office tower"). A dock's store is the shop it is. null: an ordinary building (its type's words and icon).
const KINDS = [
  [B => B.debate, 'Debate Hall', '🎙️', 'debate'],
  [B => B.artcenter, 'Art Center', '🎨', 'artcenter'],
  [B => B.radio, 'Radio station', '📻', 'radio'],
  [B => B.type === 'terminal', 'Airport terminal', '✈️', 'terminal'],
];
/** { name, icon, key } for a module's own building, or null. key: its kind of place on the world map (ui/worldmap.js). */
export function moduleKind(B) {
  if (!B) return null;
  for (const [is, name, icon, key] of KINDS) if (is(B)) return { name, icon, key };
  return null;
}
/**
 * What a building is on the world map (ui/worldmap.js): a world module's own kind — a landmark of the city, found from
 * far out and listed in the legend (2026-12-05, the product owner: the Art Center and the Debate Hall "don't show up on
 * the map"; built as offices underneath, they showed only as close in as an office) — else its type.
 */
export const mapKind = B => moduleKind(B)?.key || B?.type;
