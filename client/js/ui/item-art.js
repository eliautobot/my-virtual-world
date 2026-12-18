// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Shared by inventory, trades and dock counters. Only local, catalogued keys
// resolve to files. All model portraits are baked, never rendered by the UI.
import { itemOf } from '../../../shared/items.js';
import { FOOD_BY_ID } from '../../../shared/food.js';
import { UPGRADE_BY_ID } from '../../../shared/fishing-gear.js';

export function itemImage(key, small = false) {
  if (typeof key !== 'string' || !/^[a-z]+:[a-z0-9_-]+$/.test(key)) return '';
  const [group, id] = key.split(':');
  if (group === 'boat' ? !Object.hasOwn(UPGRADE_BY_ID, id) : !itemOf(key)) return '';
  let art;
  if (group === 'food') {
    // Match the 16 × 16 menu sheet, resizing with its parent instead of stretching the sprite.
    const n = FOOD_BY_ID[id].n, x = n % 16, y = Math.floor(n / 16);
    art = `<i class="fd-th" style="background-size:1600% 1600%;background-position:${100*x/15}% ${100*y/15}%"></i>`;
  } else {
    // A dive model can look quite different from its rod-caught namesake.
    let src = `/assets/item-studio/${group}-${id}.webp`;
    if (group === 'fish' || group === 'find') src = `/assets/fish/${id}/${id}-card.png`;
    if (key === 'gear:reefknife' || key === 'gear:tideknife') src = `/assets/abyss/${id}-card.webp`;
    art = `<img loading="lazy" decoding="async" alt="" draggable="false" src="${src}">`;
  }
  return `<span class="item-art${small ? ' mini' : ''}" aria-hidden="true">${art}</span>`;
}
