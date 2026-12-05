// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Floor Themes (the product owner 2026-10-22: "Floor Themes or floor types ... floor templates, like an arcade, procedurally
// generated like other floors"): a floor of a building is laid out as a kind of place, generated to fit its size and its
// elevator like the city's own floors (server/world/layouts.js themeFloor), then furnished further by hand like any floor.
// A themed floor keeps its theme: 🎲 Regenerate rolls the same theme again, a resize lays it out again for the new size,
// ↺ Reset to auto gives the building's own floor back. The layout can be kept with 💾 Save layout (shared/edit.js). A
// theme with a venue makes the floor that kind of place for the city: a café, a restaurant, a shop or a gym is a business
// residents come to (server/economy/businesses.js); an arcade, a lounge or a club is a night out for the whole city, with
// its own staff and menu (shared/nightlife.js). A floor of flats laid out as another theme loses its flats — the people
// living there find homes elsewhere, as when the Office Configurator plans it (2026-12-03, the product owner: a floor made
// Residential couldn't be given another theme); a flat sold or let for Virtual Coin keeps its floor (the economy's guard).
// Parks and the airport have no themes.

import { flatsWhy } from './flat-plan.js';

export const FLOOR_THEMES = Object.freeze([
  { id: 'arcade', name: 'Arcade', icon: '🕹️', venue: 'arcade', blurb: 'Rows of playable arcade cabinets on a neon carpet, a prize counter, a snack corner and a lounge to sit out a turn.' },
  { id: 'lounge', name: 'Lounge', icon: '🛋️', venue: 'lounge_bar', blurb: 'Modern organic and softly lit: velvet sofas and bouclé chairs round stone tables, a terrazzo bar, sculpture, a little stage for music.' },
  { id: 'club', name: 'Night Club', icon: '💃', venue: 'club', blurb: 'Miami style: the DJ on a round stage in the middle of an LED dance floor, lights and lasers, a long backlit bar, VIP booths and party tables.' },
  { id: 'cafe', name: 'Café', icon: '☕', venue: 'cafe', blurb: 'One of five styles, each its own place: a Parisian bistro, a Nordic roastery, an industrial coffee lab, a bookshop café or a garden conservatory. A café residents come to.' },
  { id: 'restaurant', name: 'Restaurant', icon: '🍽️', venue: 'restaurant', blurb: 'A dining room with its kitchen and bar: a restaurant residents come to.' },
  { id: 'shop', name: 'Shop', icon: '🛍️', venue: 'shop', blurb: 'Shelves, display tables and a checkout: a shop residents come to.' },
  { id: 'gym', name: 'Gym', icon: '🏋️', venue: 'gym', blurb: 'Treadmills, weights, mats and lockers: a gym residents come to.' },
  { id: 'office', name: 'Open Office', icon: '💼', venue: null, blurb: 'Desk clusters, meeting rooms, offices and a kitchen.' },
  { id: 'conference', name: 'Conference', icon: '📊', venue: null, blurb: 'A boardroom and meeting rooms with screens and whiteboards, a reception and a coffee point.' },
  // (2026-12-03, the product owner: "the art gallery ... a floor theme ... for private events users and agents can add to
  // their buildings"): its art frames hang the owner's and their agents' works (docs/features/art.md); the city visits
  { id: 'gallery', name: 'Art Gallery', icon: '🖼️', venue: 'gallery', blurb: 'White hanging walls in bays, art frames on every wall for your works and your agents\' (or a show of theirs), gallery benches, sculpture, easels by the way in. A gallery the city comes to see.' },
  // (2026-11-30, the product owner: "a new floor theme 'Residential' so that it makes the floor into flats/apartments"):
  // flats off a corridor, as an apartment building's floors, in any building — homes residents and agents move into
  { id: 'residential', name: 'Residential', icon: '🛏️', venue: null, flats: true, blurb: 'Flats off a corridor: studios, one- and two-bedroom flats with their own kitchen and bathroom. Homes residents and your agents can move into.' },
]);
export const THEME_IDS = FLOOR_THEMES.map(t => t.id);
export const themeOf = id => FLOOR_THEMES.find(t => t.id === id) || null;

/** Why floor f of building B can't take theme `theme` (any theme: null), or null. L: its layout. Residential makes a
 *  floor flats: not the street floor (it has the way in), not a floor of flats already. Another theme on a floor of flats
 *  takes them away (server/world/edit.js levelOp: their people move out). */
export function themeWhy(B, f, L = null, theme = null) {
  if (!B || B.gone) return 'No such building';
  if (B.type === 'park') return 'Parks have no floor themes';
  if (B.type === 'terminal') return "The airport's floors are its own";
  if (themeOf(theme)?.flats) {
    if (f === 0) return 'The street floor has the way in: flats go on the floors above';
    if (L?.units?.length) return 'It has flats already';
    const no = flatsWhy(B);   // (a flat and its hallway fit: shared/flat-plan.js)
    if (no) return no;
    return null;
  }
  return null;
}
/** Whether floor layout L is flats (an apartment building's floors, a Residential floor anywhere): homes. */
export const hasFlats = L => !!(L?.units?.length);

/** A floor's name as people see it: its own name, or what kind of floor it is; '' when there is nothing to say. */
export const floorLabel = L => String(L?.name || '').trim();
export const MAX_FLOOR_NAME = 40;

/** The café's five styles (server/world/layouts.js cafeThemeFloor, 2026-10-26: "highly detailed unique and distinct layouts
 *  that are nice to visit and have style"): each its own counter, floors, seats and features (client/js/render/furniture-cafe.js). */
export const CAFE_STYLES = Object.freeze({
  bistro: { name: 'Bistro', blurb: 'Parisian: a zinc counter, marble tables and bentwood chairs, banquette booths, gilt mirrors' },
  nordic: { name: 'Roastery', blurb: 'Nordic: pale oak, the coffee roaster and its sacks, a long communal table, hanging plants' },
  loft: { name: 'Coffee Lab', blurb: 'Industrial: a steel bar, a window ledge with stools, pipe shelving, Edison pendants' },
  library: { name: 'Book Café', blurb: 'A bookshop café: walls of books, wingback chairs by a brick hearth, a walnut counter' },
  garden: { name: 'Garden Café', blurb: 'A conservatory: rattan, palms, hanging ivy and a tiered fountain on terracotta' },
});
export const CAFE_STYLE_IDS = Object.keys(CAFE_STYLES);
