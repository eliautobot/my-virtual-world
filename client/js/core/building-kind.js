// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// What a world module's own building is, said as what it is: a Debate Hall, an Art Center, a radio station, an airport
// terminal — not the type it is built as underneath (an office: its desks and staff; 2026-12-04, the hall's card read
// "Office tower"). A dock's store is the shop it is. null: an ordinary building (its type's words and icon).
const KINDS = [
  [B => B.debate, 'Debate Hall', '🎙️'],
  [B => B.artcenter, 'Art Center', '🎨'],
  [B => B.radio, 'Radio station', '📻'],
  [B => B.type === 'terminal', 'Airport terminal', '✈️'],
];
/** { name, icon } for a module's own building, or null. */
export function moduleKind(B) {
  if (!B) return null;
  for (const [is, name, icon] of KINDS) if (is(B)) return { name, icon };
  return null;
}
