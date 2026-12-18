// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
// One gateway schema, one revision and an in-memory draft per open Settings tab. No persisted values or browser storage.
import { esc } from '../../core/util.js';

const CATEGORIES = [
  ['Preferences', ['ui', 'messages', 'session', 'commands', 'tts', 'talk', 'desktop', 'surfaces']],
  ['Agents & tools', ['agents', 'models', 'tools', 'skills', 'memory', 'plugins', 'mcp', 'acp', 'cron', 'browser', 'attachments']],
  ['Connections', ['gateway', 'channels', 'bindings', 'broadcast', 'hooks', 'nodeHost', 'discovery', 'proxy', 'cloudWorkers']],
  ['Privacy & security', ['auth', 'security', 'approvals', 'accessGroups', 'secrets', 'transcripts', 'telemetry']],
];
const COMMON = ['agents.defaults.model.primary', 'agents.defaults.model', 'agents.defaults.model.fallbacks', 'agents.defaults.thinkingDefault',
  'agents.defaults.fastModeDefault', 'tools.profile', 'session.dmScope', 'messages.queue.mode', 'cron.enabled', 'browser.enabled',
  'agents.defaults.timeoutSeconds', 'gateway.reload.mode'];
const PAGE = 25;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isMasked = value => value?.secret === true || value === '__OPENCLAW_REDACTED__';
const containsMasked = value => isMasked(value) || !!(value && typeof value === 'object' && Object.values(value).some(containsMasked));
const nestedSecrets = value => !!(value && typeof value === 'object' && Object.entries(value).some(([key, v]) =>
  (sensitiveName.test(key) && typeof v === 'string') || nestedSecrets(v)));
const isSafeKey = key => key && !['__proto__', 'constructor', 'prototype'].includes(key) && !/[\u0000-\u001f]/.test(key);
const words = key => key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').replace(/^\w/, c => c.toUpperCase());
const valueKind = v => Array.isArray(v) ? 'array' : typeof v;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pathOf = parts => parts.map((k, i) => k.includes('.') ? '[' + JSON.stringify(k) + ']' : (i ? '.' : '') + k).join('');
const normalize = s => s.toLowerCase().replace(/[\s._-]+/g, ' ');
const describe = v => v === undefined ? 'Default' : typeof v === 'string' ? (v || '(empty)') : JSON.stringify(v);
const select = (v, label, selected) => `<option value="${esc(v)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
const sensitiveName = /(token|secret|password|passphrase|api[_-]?key|private[_-]?key|credential|authorization|cookie)s?$/i;

function choicesOf(sc) {
  const union = sc.anyOf || sc.oneOf;
  // A native fast-mode select, for example, contains true, false, "auto" and "ultrafast".
  const alternatives = union?.map(x => Object.hasOwn(x, 'const') ? [x.const] : x.enum || (x.type === 'boolean' ? [true, false] : null));
  const choices = sc.enum || (alternatives?.every(Boolean) ? [...new Set(alternatives.flat())] : null);
  return choices?.length && choices.every(c => ['number', 'string', 'boolean'].includes(typeof c)) ? choices : null;
}

// Schemas include discriminated unions, dynamic record keys and dotted provider IDs. Never split a record key on dots.
export function indexFields(outline, cfg, additions = new Map()) {
  const fields = [];
  const explicit = new Set((cfg.configured || []).map(p => JSON.stringify(p)));
  const hints = outline.hints || {};
  function visit(schema, value, parts, pattern) {
    if (!schema || parts.length > 64 || !isSafeKey(parts.at(-1))) return;
    const id = JSON.stringify(parts), path = pathOf(parts), key = parts.at(-1);
    const hint = hints[parts.join('.')] || hints[pattern] || {};
    const named = sensitiveName.test(key) && path !== 'secrets' && !['boolean', 'integer', 'number'].includes(schema.type);
    const secret = !!hint.sensitive || isMasked(value) || named ||
      /(?:^|\.)(?:env(?:\.vars)?|headers)\.\*$/.test(pattern);
    const choices = choicesOf(schema);
    const union = schema.anyOf || schema.oneOf;
    // A model may be "provider/id" or { primary, fallbacks }. Keep the existing authored shape.
    const branches = union?.filter(u => value === undefined ? u.type === 'object' && u.properties : u.type === valueKind(value));
    const branch = !choices && (branches?.length === 1 ? branches[0] : branches?.find(u =>
      Object.entries(u.properties || {}).some(([k, spec]) => Object.hasOwn(spec, 'const') && spec.const === value?.[k])));
    const sc = branch || schema;
    const label = hint.label || sc.title || schema.title || words(key);
    const help = hint.help || sc.description || schema.description || '';
    function add(kind, extra = {}) {
      const configured = cfg.configured ? explicit.has(id) : value !== undefined;
      const search = normalize([path, parts.join('.'), label, help, hint.group, ...(choices || [])].join(' '));
      fields.push({ id, path, parts, label, help, hint, configured, secret, search, kind, sc, choices, value, ...extra });
    }
    if (secret) {
      // Never replace a protected container, credential array or reference-only object with a string.
      const masked = ['object', 'array'].includes(schema.type);
      add('secret', { masked, locked: masked || sc.readOnly });
      return;
    }
    if (sc.type === 'object' || sc.properties || sc.additionalProperties) {
      const properties = sc.properties || {};
      for (const [k, child] of Object.entries(properties)) {
        visit(child, value?.[k], [...parts, k], pattern + '.' + k);
      }
      if (sc.additionalProperties) {
        const keys = new Set([...Object.keys(value || {}), ...(additions.get(id) || [])]);
        add('record', { keys, properties });
        for (const k of keys) {
          if (!Object.hasOwn(properties, k)) visit(sc.additionalProperties, value?.[k], [...parts, k], pattern + '.*');
        }
      }
      if (Object.keys(properties).length || sc.additionalProperties) return;
    }
    let kind = choices ? 'choice' : sc.type;
    if (kind === 'array' && sc.items?.type === 'string' && (value === undefined || (Array.isArray(value) && value.every(v => typeof v === 'string' && v && !/[\r\n]/.test(v))))) kind = 'lines';
    if (!['string', 'number', 'integer', 'boolean', 'choice', 'lines', 'array'].includes(kind)) kind = 'json';
    // A masked value nested inside a list cannot safely round-trip in an array replacement.
    const masked = containsMasked(value) || (kind === 'array' && (outline.sensitive || []).some(p => p.startsWith(pattern + '[]') || p.startsWith(pattern + '.*.')));
    add(kind, { masked, locked: masked || sc.readOnly || sc.const !== undefined });
  }
  for (const [key, sc] of Object.entries(outline.schema.properties)) visit(sc, cfg.config?.[key], [key], key);
  return fields;
}

function validate(sc, value, depth = 0) {
  if (depth > 64) return 'This setting is nested too deeply.';
  if ((value === null && !depth) || isMasked(value)) return 'Use Reset for removal. Masked values cannot be submitted.';
  if (typeof value === 'object' && Object.keys(value).some(k => !isSafeKey(k))) return 'Invalid property name.';
  const choices = choicesOf(sc);
  if (choices && !choices.includes(value)) return 'Choose one of the listed values.';
  if (sc.type === 'integer' && !Number.isSafeInteger(value)) return 'Enter a whole number.';
  if (typeof sc.type === 'string' && sc.type !== 'integer' && valueKind(value) !== sc.type) return 'Expected ' + sc.type + '.';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'Enter a valid number.';
    if (value < sc.minimum) return 'Minimum: ' + sc.minimum;
    if (value > sc.maximum) return 'Maximum: ' + sc.maximum;
    if (value <= sc.exclusiveMinimum) return 'Must be greater than ' + sc.exclusiveMinimum;
    if (value >= sc.exclusiveMaximum) return 'Must be less than ' + sc.exclusiveMaximum;
  }
  if (typeof value === 'string') {
    if (value.length < sc.minLength) return 'Minimum length: ' + sc.minLength;
    if (value.length > sc.maxLength) return 'Maximum length: ' + sc.maxLength;
  }
  if (Array.isArray(value)) {
    if (value.length < sc.minItems) return 'Add at least ' + sc.minItems + ' entries.';
    if (value.length > sc.maxItems) return 'Only ' + sc.maxItems + ' entries allowed.';
    for (const v of value) {
      const error = validate(sc.items || {}, v, depth + 1);
      if (error) return error;
    }
  } else if (isObject(value)) {
    for (const name of sc.required || []) if (!Object.hasOwn(value, name)) return 'Required field: ' + name;
    for (const [k, v] of Object.entries(value)) {
      const error = validate(sc.properties?.[k] || sc.additionalProperties || {}, v, depth + 1);
      if (error) return error;
    }
  }
  return '';
}

function readInput(field, input) {
  const { kind, sc, choices } = field;
  const text = input.value;
  let value = text;
  if (kind === 'secret' && !text) return null;
  if ((kind === 'integer' || kind === 'number') && !text) return { field, text, error: 'Enter a number or use Reset.' };
  if (kind === 'choice') {
    if (text === '') return field.configured ? { field, value: null } : null;
    value = choices[Number(text)];
  }
  if (kind === 'boolean') value = input.checked;
  if (kind === 'number' || kind === 'integer') value = text === '' ? NaN : Number(text);
  if (kind === 'lines') value = text.split(/\r?\n/).filter(line => line.length);
  if (kind === 'json' || kind === 'array') {
    try { value = JSON.parse(text); }
    catch { return { field, text, error: kind === 'array' ? 'Enter a valid JSON list.' : 'Enter valid JSON.' }; }
  }
  if (nestedSecrets(value)) return { field, text, error: 'Edit protected values separately in OpenClaw.' };
  const error = validate(sc, value);
  if (!error && same(field.value, value)) return null;
  return { field, text, value, error };
}

export function patchFor(draft, hash) {
  const patch = Object.create(null);
  const replacePaths = [];
  for (const { field, value, error } of draft.values()) {
    if (error || field.locked || !field.parts.every(isSafeKey) || value === undefined || containsMasked(value)) throw new Error('Invalid setting.');
    let target = patch;
    for (const key of field.parts.slice(0, -1)) target = target[key] ??= Object.create(null);
    target[field.parts.at(-1)] = value;
    if (Array.isArray(value) || (value === null && Array.isArray(field.value))) replacePaths.push(field.parts.join('.'));
  }
  return { raw: JSON.stringify(patch), baseHash: hash, note: 'My Virtual Office', ...(replacePaths.length ? { replacePaths } : {}) };
}

const button = (action, label, cls = '') => `<button type="button" class="ocs-btn ${cls}" data-action="${action}">${esc(label)}</button>`;
function inputFor(f, draft, readOnly) {
  const { sc, kind, hint, label, choices } = f;
  const attrs = `data-control aria-label="${esc(label)}"${readOnly ? ' disabled' : ''}`;
  const v = draft ? draft.value ?? undefined : f.value;
  const defaultValue = sc.default !== undefined ? 'Default: ' + describe(sc.default) : 'Default';
  if (f.masked) return '<small>Contains protected entries. Edit this setting in OpenClaw.</small>';
  if (kind === 'record') return `<div class="ocs-add"><input data-key placeholder="New key" aria-label="New ${esc(label)} key"${readOnly ? ' disabled' : ''}>${button('add', 'Add')}</div>`;
  if (kind === 'secret') return `<input type="password" autocomplete="new-password" ${attrs} placeholder="${draft?.value === null ? 'Will reset' : f.value?.set ? 'Set · type to replace' : 'Not set'}">`;
  if (kind === 'choice') {
    const i = choices.indexOf(v);
    const unknown = v !== undefined && i < 0;
    return `<select ${attrs}>${select('', defaultValue, v === undefined)}${unknown ? select('', 'Current: ' + describe(v), true) : ''}${choices.map((choice, n) => select(n, describe(choice), i === n)).join('')}</select>`;
  }
  if (kind === 'boolean') {
    const active = v ?? sc.default;
    return `<label class="ocs-switch"><output>${active === undefined ? 'Default' : active ? 'On' : 'Off'}</output><input type="checkbox" role="switch" ${attrs}${active ? ' checked' : ''}></label>`;
  }
  const number = kind === 'integer' || kind === 'number';
  const range = [sc.minimum, sc.maximum].map(n => Number.isFinite(n) ? n : '').join(' – ');
  const placeholder = hint.placeholder || (number && range !== ' – ' ? range : defaultValue);
  const text = draft?.text ?? (v === undefined ? '' : kind === 'lines' ? v.join('\n') : ['json', 'array'].includes(kind) ? JSON.stringify(v, null, 2) : String(v));
  if (kind === 'lines' || ['json', 'array'].includes(kind) || /[\r\n]/.test(text) || text.length > 180) {
    const caption = kind === 'lines' ? 'One entry per line · replaces list' : kind === 'array' ? 'JSON array · replaces list' : kind === 'json' ? 'JSON value' : '';
    return `<textarea ${attrs} spellcheck="false" rows="${kind === 'array' ? 6 : 3}" placeholder="${esc(placeholder)}">${esc(text)}</textarea><small>${caption}</small>`;
  }
  return `<input type="${number ? 'number' : 'text'}" ${attrs} value="${esc(text)}" placeholder="${esc(placeholder)}"${number ? ` step="${kind === 'integer' ? '1' : 'any'}"${Number.isFinite(sc.minimum) ? ' min="' + sc.minimum + '"' : ''}${Number.isFinite(sc.maximum) ? ' max="' + sc.maximum + '"' : ''}` : ''}>`;
}

function fieldCard(f, i, draft, readOnly) {
  const locked = readOnly || f.locked;
  const wide = ['json', 'array', 'lines'].includes(f.kind);
  const status = f.secret ? 'Protected' : f.configured ? 'Configured' : '';
  return `<div class="ocs-item${wide ? ' ocs-wide' : ''}" data-index="${i}" data-field="${esc(f.path)}">
    <div class="ocs-info"><strong${COMMON.includes(f.path) ? ' data-i18n' : ''}>${esc(f.label)}</strong>${status ? `<span class="ocs-tag">${status}</span>` : ''}
      <code>${esc(f.path)}</code>${f.help ? `<div class="ocs-help">${esc(f.help)}</div>` : ''}</div>
    <div class="ocs-control">${inputFor(f, draft, locked)}
      <div class="ocs-actions">${f.configured && !locked && f.kind !== 'record' ? button('reset', 'Reset') : ''}${button('undo', 'Undo')}</div>
      <small class="ocs-error" role="alert"></small>
    </div>
  </div>`;
}

function navigation(sections) {
  const groups = CATEGORIES.map(([name, keys]) => [name, sections.filter(s => keys.includes(s.key))]);
  groups.push(['System', sections.filter(s => !CATEGORIES.some(([, keys]) => keys.includes(s.key)))]);
  const picks = [{ key: '', label: 'Quick settings' }, { key: ':all', label: 'All settings' }];
  const links = list => list.map(s => `<button type="button" data-section="${esc(s.key)}">${esc(s.label)}</button>`).join('');
  const options = list => list.map(s => select(s.key, s.label, false)).join('');
  return `<nav aria-label="Settings categories">${links(picks)}${groups.map(([name, list]) => list.length ? `<h5>${name}</h5>${links(list)}` : '').join('')}</nav>
    <select class="ocs-sections" aria-label="Settings category">${options(picks)}${groups.map(([name, list]) => list.length ? `<optgroup label="${name}">${options(list)}</optgroup>` : '').join('')}</select>`;
}

export async function settings(el, ctx) {
  if (ctx.access === 'chat') {
    el.innerHTML = '<div class="oc-settings"><div class="ocs-notice">Chat only · To manage gateway settings, edit this connection and choose Full access.</div></div>';
    return;
  }
  const load = refresh => Promise.all([ctx.call('settings.outline', { refresh }), ctx.call('config.get')]);
  let [outline, cfg] = await load(false);
  const draft = new Map(), additions = new Map();
  let fields = indexFields(outline, cfg), displayed = [], section = '', limit = PAGE;
  let busy = false, stale = false, readOnly = false;

  el.innerHTML = `<div class="oc-settings">
    <div class="ocs-header"><div><h3 data-i18n>Gateway settings</h3><small class="ocs-version"></small></div>${button('reload', 'Reload')}</div>
    <div class="ocs-notice" role="status"></div><div class="ocs-message" role="status"></div>
    <div class="ocs-tools">
      <input type="search" aria-label="Search settings" placeholder="Search settings or paths">
      <select aria-label="Filter settings"><option value="">All values</option><option value="configured">Configured</option><option value="changed">Changed</option></select>
    </div>
    <div class="ocs-body"><aside></aside><div class="ocs-list"></div></div>
    <div class="ocs-save"><button type="button" data-action="changed"></button>${button('discard', 'Discard')}${button('review', 'Review & save', 'ocs-primary')}</div>
  </div>`;
  const root = el.querySelector('.oc-settings');
  const get = selector => root.querySelector(selector);
  const search = get('input[type=search]'), filter = get('.ocs-tools select');
  // The provider console has its own heading. Route its refresh through the draft-aware reload.
  const heading = el.previousElementSibling;
  const refresh = heading?.matches('.oc-heading') && heading.querySelector('.oc-refresh');
  if (refresh) {
    get('.ocs-header').hidden = true;
    refresh.onclick = () => get('[data-action=reload]').click();
  }
  const list = get('.ocs-list'), message = get('.ocs-message');
  const status = (text = '', tone = '') => {
    message.textContent = text;
    message.dataset.tone = tone;
    if (tone === 'bad') message.scrollIntoView({ block: 'nearest' });
  };
  function header() {
    const lacksScope = Array.isArray(ctx.gateway?.scopes) && !ctx.gateway.scopes.includes('operator.admin');
    const explanations = [];
    if (ctx.supports && !ctx.supports('config.patch')) explanations.push('Read only · The gateway does not offer settings writes.');
    if (lacksScope) explanations.push('Read only · This device was not granted administrator access.');
    if (cfg.valid === false) explanations.push('Invalid configuration. Resolve the reported problems in OpenClaw first.');
    if (!cfg.hash || !isObject(cfg.config)) explanations.push('No revision available. Reload to enable editing.');
    readOnly = explanations.length > 0;
    if (cfg.appliedConfigHash && cfg.configRevisionHash && cfg.appliedConfigHash !== cfg.configRevisionHash) {
      explanations.push('The running gateway is on a different revision. Check OpenClaw before editing.');
    }
    const problems = [...cfg.issues || [], ...cfg.warnings || []];
    if (problems.length) explanations.push(`${problems.length} gateway notices: ${problems.slice(0, 4).map(p => p.path || 'configuration').join(', ')}.`);
    get('.ocs-notice').textContent = explanations.join(' ');
    const version = refresh && heading.querySelector('p') || get('.ocs-version');
    version.textContent = [outline.version || ctx.gateway?.version, outline.sections.length + ' sections', readOnly ? 'Read only' : 'Review before saving'].filter(Boolean).join(' · ');
    get('aside').innerHTML = navigation(outline.sections);
  }
  function bar() {
    const invalid = [...draft.values()].filter(x => x.error).length;
    root.dataset.dirty = String(!!draft.size);
    root.setAttribute('aria-busy', String(busy));
    root.inert = busy;
    if (refresh) refresh.disabled = busy;
    get('[data-action="changed"]').textContent = draft.size + ' changed' + (invalid ? ' · ' + invalid + ' invalid' : '');
    get('[data-action="review"]').disabled = !draft.size || !!invalid || stale || readOnly;
  }
  function update(row) {
    const f = displayed[row.dataset.index];
    const change = draft.get(f.id);
    row.dataset.changed = String(!!change);
    row.querySelector('.ocs-error').textContent = change?.error || '';
    const ctrl = row.querySelector('[data-control]');
    if (ctrl) ctrl.setAttribute('aria-invalid', String(!!change?.error));
    const output = row.querySelector('output');
    if (output && change && change.value !== null) output.textContent = change.value ? 'On' : 'Off';
    if (ctrl && change?.value && f.kind === 'secret') ctrl.value = change.value; // property only, never HTML
    const reset = row.querySelector('[data-action="reset"]');
    if (reset) {
      reset.disabled = change?.value === null;
      reset.textContent = reset.disabled ? 'Will reset' : 'Reset';
    }
    row.querySelector('[data-action="undo"]').hidden = !change;
  }
  function paint(more = false) {
    if (!more) limit = PAGE;
    const query = normalize(search.value.trim()).split(' ').filter(Boolean);
    const global = query.length || filter.value;
    const current = outline.sections.find(s => s.key === section);
    let results = fields;
    if (!global && !section) {
      const quick = COMMON.map(path => fields.find(f => f.path === path)).filter(Boolean);
      if (quick.length) results = quick;
    } else if (!global && current) {
      results = fields.filter(f => f.parts[0] === section);
    } else {
      // Preserve native paths and identifiers; the displayed translation is an additional alias.
      const locale = globalThis.VOI18n;
      const matches = f => {
        if (!query.length || !locale || locale.language === 'en' || !COMMON.includes(f.path)) {
          return query.every(q => f.search.includes(q));
        }
        const alias = normalize(locale.t(f.label));
        return query.every(q => f.search.includes(q) || alias.includes(q));
      };
      results = fields.filter(f => matches(f)
        && (filter.value === 'configured' ? f.configured : filter.value === 'changed' ? draft.has(f.id) : true));
      if (query.length) {
        const score = f => (normalize(f.path).includes(query.join(' ')) ? 2 : 0) + (normalize(f.label).includes(query.join(' ')) ? 1 : 0);
        results.sort((a, b) => score(b) - score(a));
      }
    }
    displayed = results.slice(0, limit);
    get('.ocs-sections').value = global ? ':all' : section;
    for (const b of root.querySelectorAll('[data-section]')) b.setAttribute('aria-current', String(b.dataset.section === (global ? ':all' : section)));
    const title = global ? 'Results' : current?.label || (section ? 'All settings' : 'Quick settings');
    const description = global ? '' : current?.help || (!section ? 'Frequent controls across the gateway. Select a category for more.' : '');
    const docs = !global && /^https:\/\/docs\.openclaw\.ai\//i.test(current?.docsUrl || '') ? `<a href="${esc(current.docsUrl)}" target="_blank" rel="noopener noreferrer">Docs ↗</a>` : '';
    list.innerHTML = `<div class="ocs-title"><h4>${esc(title)} <small>${results.length}</small></h4>${global ? button('clear', 'Clear filters') : docs}</div>
      ${description ? `<p>${esc(description)}</p>` : ''}
      ${displayed.map((f, i) => fieldCard(f, i, draft.get(f.id), readOnly)).join('') || '<p>No settings found. Try another name or path.</p>'}
      ${results.length > limit ? button('more', 'Show ' + Math.min(PAGE, results.length - limit) + ' more') : ''}`;
    list.querySelectorAll('.ocs-item').forEach(update);
    if (readOnly) list.querySelectorAll('[data-action=add]').forEach(b => { b.disabled = true; });
    bar();
  }
  function choose(key, changes = false) {
    section = key;
    search.value = '';
    filter.value = changes ? 'changed' : '';
    paint();
    if (root.getBoundingClientRect().top < get('.ocs-tools').getBoundingClientRect().top - 120) root.scrollIntoView({ block: 'start' });
  }
  function rebuild() {
    draft.clear();
    additions.clear();
    fields = indexFields(outline, cfg);
    header();
    if (filter.value === 'changed') filter.value = '';
    paint();
  }
  const confirmDiscard = () => !draft.size || ctx.confirm({ title: 'Discard unsaved settings?', danger: true, yes: 'Discard',
    rows: [{ label: 'Unsaved changes', from: draft.size, to: 0 }], note: 'This affects only the draft. Nothing will be sent to OpenClaw.' });
  async function save() {
    if (!draft.size || stale || readOnly || [...draft.values()].some(d => d.error)) return;
    const params = patchFor(draft, cfg.hash);
    if (JSON.stringify(params).length > 512 * 1024) {
      status('This draft exceeds the provider request limit. Save a smaller group of changes.', 'bad');
      return;
    }
    const rows = [];
    // Consult shallow schema lookups only for reviewed paths. Dotted keys are ambiguous for that API.
    for (const { field: f, value } of draft.values()) {
      if (!root.isConnected) return;
      const meta = f.parts.some(k => k.includes('.')) ? null : await ctx.call('config.schema.lookup', { path: f.path }).catch(() => null);
      const from = f.secret ? (f.value?.set ? 'Protected' : 'Not set') : describe(f.value);
      const to = value === null ? 'Reset to default' : f.secret ? 'New protected value' : describe(value);
      rows.push({ label: f.path, from, to, restart: meta?.reloadKind === 'restart' });
    }
    if (!root.isConnected) return;
    const note = ['OpenClaw validates the draft and may restart the gateway.', params.replacePaths?.length ? 'Edited lists replace their previous contents.' : '',
      [...draft.values()].some(d => d.field.secret) ? 'Changing credentials can disconnect this provider.' : ''].filter(Boolean).join(' ');
    if (!await ctx.confirm({ title: 'Save gateway settings?', rows, note, yes: 'Save changes' }) || !root.isConnected) return;
    status('Saving and checking the gateway revision…');
    let receipt;
    try { receipt = await ctx.call('config.patch', params); }
    catch (e) {
      const rejected = /rejected the draft|denied this change|does not allow settings writes/i.test(e.message);
      stale = !rejected;
      if (/changed elsewhere|changed since|baseHash|conflict/i.test(e.message)) status('The gateway changed elsewhere. Your draft is intact. Review it before reloading the new revision.', 'bad');
      else if (/Saved, but/i.test(e.message)) status('OpenClaw saved the revision but could not apply it. Check the running gateway before reloading.', 'bad');
      else if (/does not allow settings writes/i.test(e.message)) status('Gateway is read only. Settings writes are disabled by the host.', 'bad');
      else if (rejected) status(/denied/i.test(e.message) ? 'Access denied. Check Full access.' : 'OpenClaw rejected these settings. Check required fields and value types.', 'bad');
      else status('Save not confirmed. It may already be on disk. Reload to check before making more changes.', 'bad');
      return;
    }
    // An accepted write must not be replayed, even if the connection drops during application.
    stale = true;
    const fresh = await ctx.call('config.get').catch(() => null);
    if (!receipt?.ok || !fresh?.hash || (receipt.hash && fresh.hash !== receipt.hash)) {
      status('Could not confirm the saved revision. Reload to check it before editing again.', 'bad');
      return;
    }
    cfg = fresh;
    stale = false;
    rebuild();
    const pending = receipt.restartPending || (cfg.appliedConfigHash && cfg.configRevisionHash && cfg.appliedConfigHash !== cfg.configRevisionHash);
    const billing = receipt.billingRouteWarnings?.length ? ' Billing route changed. Check model costs.' : '';
    const text = pending ? 'Saved. The active revision is not confirmed yet. Reload after the gateway restarts.'
      : receipt.hash ? 'Saved and verified against the gateway revision.' : 'Gateway accepted the save. Review the refreshed values.';
    status(text + billing, pending || billing ? 'warn' : 'good');
    ctx.toast?.(text + billing, pending || billing ? '' : 'good');
  }
  root.addEventListener('input', e => {
    if (busy) return;
    if (e.target === search || e.target === filter) { paint(); return; }
    if (!e.target.hasAttribute('data-control') || readOnly) return;
    const row = e.target.closest('[data-index]'), f = displayed[row.dataset.index];
    if (f.locked) return;
    const change = readInput(f, e.target);
    if (change) draft.set(f.id, change); else draft.delete(f.id);
    if (!stale) status();
    update(row);
    bar();
  });
  root.addEventListener('change', e => {
    if (e.target.matches('.ocs-sections')) choose(e.target.value);
  });
  root.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b || busy || b.disabled) return;
    if (b.hasAttribute('data-section')) { choose(b.dataset.section); return; }
    const action = b.dataset.action;
    const row = b.closest('[data-index]'), f = row && displayed[row.dataset.index];
    if (action === 'more') { limit += PAGE; paint(true); return; }
    if (action === 'clear' || action === 'changed') { choose(section, action === 'changed'); return; }
    if (action === 'undo' || action === 'reset') {
      if (readOnly || f.locked) return;
      if (action === 'undo') draft.delete(f.id); else draft.set(f.id, { field: f, value: null });
      paint(true);
      return;
    }
    if (action === 'add' && !readOnly) {
      const key = row.querySelector('[data-key]').value.trim();
      if (!isSafeKey(key) || f.keys.has(key) || Object.hasOwn(f.properties, key)) {
        row.querySelector('.ocs-error').textContent = 'Enter a new, valid key.';
        return;
      }
      const added = additions.get(f.id) || new Set();
      additions.set(f.id, added.add(key));
      fields = indexFields(outline, cfg, additions);
      search.value = pathOf([...f.parts, key]);
      filter.value = '';
      paint();
      list.querySelector('[data-control]')?.focus();
      return;
    }
    busy = true;
    bar();
    try {
      if (action === 'review') await save();
      else if ((action === 'reload' || action === 'discard') && await confirmDiscard()) {
        if (action === 'reload') {
          status('Reading the gateway…');
          [outline, cfg] = await load(true);
          stale = false;
        }
        if (!stale) status();
        rebuild();
      }
    } catch {
      status('Could not complete the request. Check the connection and reload. No automatic retry was made.', 'bad');
    } finally {
      busy = false;
      bar();
    }
  });
  header();
  paint();
}
