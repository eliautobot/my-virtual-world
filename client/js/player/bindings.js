// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// On-foot actions only. Menus, editors, vehicles and swimming keep their own input maps.
export const DEFAULTS = Object.freeze({
  keys: Object.freeze({forward:'KeyW', back:'KeyS', left:'KeyA', right:'KeyD', sprint:'ShiftLeft',
    pace:'KeyQ', jump:'Space', use:'KeyE', bag:'KeyI', map:'KeyM', garage:'KeyJ', taxi:'KeyY',
    order:'KeyO', wave:'KeyZ', dance:'KeyX', clap:'KeyC'}),
  pad: Object.freeze({sprint:10, jump:0, use:2, bag:3}),
  touch: Object.freeze({chat:0, use:1, sprint:2, jump:3}),
});
export const ACTIONS = {forward:'Move forward', back:'Move back', left:'Move left', right:'Move right',
  sprint:'Sprint', pace:'Cycle pace', jump:'Jump', use:'Interact', bag:'Inventory', map:'Map',
  garage:'Garage', taxi:'Taxi', order:'Order', wave:'Wave', dance:'Dance', clap:'Clap', chat:'Chat'};
export const PAD = ['A','B','X','Y','LB','RB','LT','RT',null,null,'L3','R3','D-pad up','D-pad down','D-pad left','D-pad right'];
export const SLOTS = ['Top left','Top right','Bottom left','Bottom right'];
const arrows = {forward:'ArrowUp', back:'ArrowDown', left:'ArrowLeft', right:'ArrowRight'};
const names = {ShiftLeft:'Shift', Mouse1:'Middle click', Mouse2:'Right click', Mouse3:'Mouse 4', Mouse4:'Mouse 5',
  ArrowUp:'↑', ArrowDown:'↓', ArrowLeft:'←', ArrowRight:'→', Comma:',', Period:'.', Semicolon:';', Minus:'-', Equal:'='};
export const keyName = code => names[code] || code.replace(/^Key/, '');
export const normalizeKey = code => code === 'ShiftRight' ? 'ShiftLeft' : code;
export function validInput(device, code) {
  if (device === 'keys') return typeof code === 'string' &&
    (/^Key[A-Z]$/.test(code) || code === 'Space' || Object.hasOwn(names, code));
  return Number.isInteger(code) && !!(device === 'pad' ? PAD[code] : device === 'touch' && SLOTS[code]);
}
// Treat stored preferences as untrusted. Never turn arbitrary values into HTML, CSS or shortcuts.
export function parseBindings(raw) {
  let source;
  try { source = JSON.parse(raw); } catch { source = {}; }
  const next = {leftHand:source?.leftHand === true, swapSticks:source?.swapSticks === true};
  for (const [device, base] of Object.entries(DEFAULTS)) {
    const group = {...base};
    for (const name of Object.keys(base)) {
      const value = source?.[device]?.[name];
      if (validInput(device,value)) group[name] = value;
    }
    const values = Object.values(group);
    next[device] = new Set(values).size === values.length ? group : {...base};
  }
  return next;
}
export function assignBinding(group, name, code) {
  if (!Object.hasOwn(group, name) || group[name] === code) return null;
  const other = Object.keys(group).find(k => group[k] === code);
  if (other) group[other] = group[name];
  group[name] = code;
  return other;
}
export let bindings = parseBindings('');
let reverse;
export function applyBindings(raw) {
  bindings = parseBindings(raw);
  reverse = new Map(Object.entries(bindings.keys).map(([action,code]) => [code,action]));
}
applyBindings('');
export const actionAt = code => reverse.get(normalizeKey(code));
export const displaced = code => Object.values(DEFAULTS.keys).includes(normalizeKey(code));
export const label = (action, device='keys') => device === 'pad' ? PAD[bindings.pad[action]] : keyName(bindings.keys[action]);
export const movementLabel = () => ['forward','left','back','right'].map(a=>label(a)).join(' ');
export function holding(keys, action, swim=false) {
  const code = (swim ? DEFAULTS : bindings).keys[action];
  return keys.has(code) || (code === 'ShiftLeft' && keys.has('ShiftRight')) ||
    (!!arrows[action] && keys.has(arrows[action]) && (swim || !reverse.has(arrows[action])));
}
export function padInput(sample, swim=false) {
  const buttons = (swim ? DEFAULTS : bindings).pad;
  return {sprint:!!(sample.held & (1 << buttons.sprint)), jump:!!(sample.pressed & (1 << buttons.jump)),
    use:!!(sample.pressed & (1 << buttons.use)), bag:!!(sample.pressed & (1 << buttons.bag))};
}
