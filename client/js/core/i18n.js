// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// The language belongs to this browser, not the world or an agent. Keep UI strings as plain text, with
// English as the source and fallback. User data, settings values, paths and native provider IDs are not keys.
export const languages = Object.freeze({
  en: 'English', es: 'Español', 'pt-BR': 'Português (Brasil)', 'zh-Hans': '简体中文', ja: '日本語', hi: 'हिन्दी',
  de: 'Deutsch', ko: '한국어', ru: 'Русский', fr: 'Français', id: 'Bahasa Indonesia', th: 'ไทย',
});
const store = 'mvw.language';
const automatic = 'Automatic (browser language)';
const failed = 'Could not load the language. Showing English. Check your connection and try again.';
const temporary = 'Language changed for this tab only. Browser storage is unavailable.';

export function detectLanguages(tags) {
  for (const tag of tags) {
    try {
      const locale = new Intl.Locale(tag);
      const { language, script } = locale.maximize();
      // A different script is not just a regional spelling difference. Do not force zh-Hans on zh-TW.
      const regional = { pt: 'pt-BR', zh: 'zh-Hans' }[language];
      for (const code of [locale.baseName, language + '-' + script, language, regional]) {
        if (Object.hasOwn(languages, code) && new Intl.Locale(code).maximize().script === script) return code;
      }
    } catch { /* An unknown browser preference must not hide the next one. */ }
  }
  return 'en';
}

const cache = new Map(), original = new WeakMap();
let dictionary = new Map(), language = 'en', preference = 'auto', notice = '', request = 0;
const normalized = s => s.trim().replace(/\s+/g, ' ');
const substitute = (text, params) => text.replace(/\{(\w+)\}/g, (token, key) =>
  Object.hasOwn(params, key) ? String(params[key]) : token);
export function t(key, params = {}) {
  return substitute(dictionary.get(key) || key, params);
}
export function source(el, attr = '') {
  const value = attr ? el.getAttribute(attr) : el.textContent;
  const record = original.get(attr ? el : el.firstChild)?.[attr];
  return record && record.shown === value ? record.english : value;
}
async function getDictionary(code) {
  if (code === 'en') return new Map();
  if (!cache.has(code)) {
    // Only a validated language ID can enter this URL. These are public, local, independently cached assets.
    const promise = fetch('/locales/' + code + '.json', { cache: 'no-cache', credentials: 'omit' })
      .then(async response => {
        if (!response.ok) throw Error('Missing locale');
        const data = await response.json();
        if (!data || Array.isArray(data) || typeof data !== 'object') throw Error('Invalid locale');
        const entries = Object.entries(data);
        if (!entries.length || entries.some(([k, v]) => !k || typeof v !== 'string' || !v.trim())) throw Error('Invalid text');
        return new Map(entries);
      }).catch(error => { cache.delete(code); throw error; });
    cache.set(code, promise);
  }
  return cache.get(code);
}

// Only direct text of these app-owned controls is eligible. Do not add generic labels, messages,
// option lists or provider result containers here. Mark new fixed text with data-i18n, on the label itself.
const textSelectors = [
  '[data-i18n]', '#load-msg', '#demo-mark > :is(b,span,em)',
  '#topbar :is(.signin,.rt,.rl,.pv-l,.skip option[value])', '#acctmenu > button',
  '#wmenu .wm-item', '#selbar .btn > span', '#help :is(h3,td,p)', '.dock-head .dh,.dsec-h .tt,.dtabs .dtab',
  '.dsec .dpad > .btn,.dsec .dpad > .hint,.dsec .ag-res .btn',
  '.modal.auth > h3,.modal.auth > .why,.modal.auth .aform :is(label,.btn,.hint,.why,.warn,legend,th)',
  '.modal.auth.settings :is(.st-tabs .tab,.st-note,.st-foot .cancel,.atab h4,.atab h5,.kv2 > span,.notice-list .dim)',
  '.aform.settings :is(.tier-head,summary,.tag,select[data-path] option[value]),.aform.settings .keyinfo > b',
  '.atab[data-settings-tab="display"] select:not(.st-language) option[value],.atab .drive option[value]',
  '.atab :is(.ck-mode,.ck-hand) option[value],.atab .lic-buy-link',
  '#play-controls :is(.bind-row > span,.bind-row option[value],.bind-heading .dim,[role="status"])',
  '.provb .pv-l,.ap .ap-head h2,.ap .ap-kicker,.ap .ap-sub,.ap .ap-pill,.ap .ap-tabs .oc-group',
  '.ap .ap-tabs option[value],.ap .ap-form :is(label,.hint,.ap-card h4,.ap-card p),.ap .ap-form .ap-scope option[value]',
  '.ap .ap-form .ap-f option[value],.ap .ap-form:has(.ap-kinds) .ap-ph h3,.ap .btn:not(.ap-use)',
  '.ap .ap-side .hint,.ap .ap-confirm :is(h3,th,.hint,.tag),.ap .ap-tabbody > p.hint',
  '.ap .ap-tabbody[data-for$=":connection"] :is(.ap-card:not(.bad) > h4,.ap-card.wait > .hint,.kv2 > span)',
  '.ap .ap-tabbody[data-for$=":connection"] > .ap-card:not(.bad),.ap .ap-tabbody[data-for$=":connection"] > .ap-card > b',
  '.ap .op-grid .ap-card > p.hint,.ap .op-list > .hint,.ap .op-fields > h4,.ap .op-policy label,.ap .op-fields label',
  '.ap .oc-page :is(.hint:not(.op-err),.tag),.ap .oc-runtime label,.ap .oc-runtime option[value=""]',
  '.ap .oc-search :is(label,option[value=""]),.ap .oc-search select[name="archive"] option[value]',
  '.ap .oc-runtime :is([name="minutes"],[name="responseUsage"],[name="fastMode"]) option[value]',
  '.oc-settings :is(nav,optgroup,button,h5,.ocs-tools option[value],.ocs-sections option[value],.ocs-switch output)',
  '.oc-settings :is(.ocs-title h4,.ocs-title a,.ocs-notice,.ocs-message,.ocs-tag,.ocs-error,.ocs-control > small,.ocs-list > p,.ocs-version)',
  '.ap :is(.letta-menu,.nb-menu,.pc-body,.a0-menu) label,.ap .letta-menu label option:is([value=""],[value="allow"],[value="deny"])',
  '.ap :is(.letta-body,.letta-details,.letta-results,.pc-body,.a0-menu,.nb-menu) > p.hint',
  '.ap .pc-body p.hint,.ap .a0-menu :is(label > b,summary,option[value=""]),.ap .nb-heading h3,.ap .nb-field > span',
  '.ap .nb-menu :is(.nb-filter option[value],.nb-section option[value],.nb-name .tag,.nb-body summary,p.hint)',
  '.st-tab .st-tl,.ap .ap-h,.ap .ap-tabbody > p.hint > b',
  '.cw-group,.cw-file-p,.cw-file-alert,.cw-files button[data-retry],.cw-appr.prov .cw-appr-s:not([data-noicon]),.cw-appr.prov .cw-appr-b button',
  '[data-part="body"] > small.cw-appr-s:first-child,.cw-native-projects :is(button,option[value=""],.cw-native-hint),.cw-empty [data-a="proj-new"]',
  '.cw-think-l,.cw-new,.cw-nav,.cw-nav span,.cw-note,.cw-drop div,.cw-earlier,.cw-back,.cw-view-head strong,.cw-side-title',
  '.cw-tool[data-cm],.cw-effort .cw-tool-lb,.cw-queue,.cw-send,.cw-blocked,.cw-rail-empty,.cw-empty',
  '.cw-project-new,.cw-rail-head,.cw-rail-label,.cw-search-clear,.cw-dock-tabs button,.cw-dock-empty',
  '.cw-status,.cw-tools :is(.cw-shot,.cw-attach,.cw-mic,.cw-vm,.cw-perm,.cw-ctx) .cw-tool-lb,.cw-copy,.cw-action,.cw-act',
].join(',');
const attrSelectors = [
  '[data-i18n]', '#topbar,#topbar :is(button,input,select,#net,#clock,#speed)',
  '#floatbtns button,.dock-toggle,.dock .dpad input,#selbar button,#minimap,#floortag',
  '.modal.auth,.modal.auth .aform :is(button,input,select,textarea,[role="group"])',
  '.provb,.ap,.ap :is(.btn,nav,input:not(.ap-label),select,textarea,optgroup)',
  '.cw-item-w,.cw-file-chip.bad,.cw-native-projects select,.cw-native-projects button',
  '.cw-main :is(.cw-burger,.cw-agent,.cw-acts button,.cw-tools button,textarea,.cw-send),.cw-side :is(.cw-new,.cw-side-x,.cw-nav,.cw-search input,.cw-back)',
].join(',');
const ignore = [
  'pre,code,kbd,svg,[contenteditable],[translate="no"],[data-i18n-skip],.mono,.conn-head b,.ap-an,.ap-pl > b',
  '.cw-name,.cw-title,.cw-md,.cw-think-t,.ap-diff td,.st-language',
].join(',');
const attrs = ['aria-label','aria-description','placeholder','title','label'];
const targets = [textSelectors,attrSelectors].join(',');
function translation(english, el) {
  if (!dictionary.size) return english;
  const key = normalized(english);
  const context = el.closest('.ap') ? 'providers::' : '';
  let value = (context && dictionary.get(context + key)) || dictionary.get(key);
  // The connection manifest owns the endpoint, not the translator.
  if (!value && el.matches('.ap-form small.hint')) {
    const address = key.match(/(?:ws|http):\/\/127\.0\.0\.1:\d+/)?.[0];
    const template = address && dictionary.get(key.replace(address, '{address}'));
    if (template) value = substitute(template, { address });
  }
  if (!value) {
    const icon = /^([^\p{L}\p{N}]+\s)(.+)$/u.exec(key);
    if (icon && dictionary.has(icon[2])) value = icon[1] + dictionary.get(icon[2]);
  }
  // Group headers can be supplied by a user too; only these project and time headings are app-owned.
  if (el.matches('.cw-group') && !['World folders','OpenClaw projects','Today','Yesterday','Pinned','Previous 7 days','Previous 30 days'].includes(key)) return english;
  if (el.matches('textarea.cw-in') && english.startsWith('Message ') && english.endsWith('…')) {
    // Agent names can contain braces and punctuation. Substitute them once, as text.
    value = t('Message {name}…', { name: english.slice(8,-1) });
  }
  if (el.matches('.cw-file-alert')) {
    const suffix = 'Retry or remove the failed file before sending.';
    if (key.endsWith(' ' + suffix)) {
      const detail = key.slice(0, -suffix.length - 1);
      value = (detail === 'MVW did not verify this upload. Check your Library.' ? t(detail) : detail) + ' ' + t(suffix);
    }
  }
  if (!value && context) {
    const count = /^(\d+) agents?$/.exec(key);
    if (count) value = t(count[1] === '1' ? '1 agent' : '{n} agents', { n: count[1] });
    if (key.startsWith('Set up ') && dictionary.has('Set up {provider}')) value = t('Set up {provider}', { provider: key.slice(7) });
    if (key.startsWith('Connect ') && dictionary.has('Connect {provider}')) value = t('Connect {provider}', { provider: key.slice(8) });
    if (key.startsWith('Connected · ')) value = t('Connected') + key.slice(9);
  }
  return value ? english.replace(english.trim(), () => value) : english;
}
function paint(node, el, attr = '') {
  const current = attr ? node.getAttribute(attr) : node.data;
  if (!current?.trim()) return;
  let history = original.get(node);
  const before = history?.[attr];
  const english = before?.shown === current ? before.english : current;
  const shown = translation(english, el);
  if (shown === current) return;
  if (!history) original.set(node, history = Object.create(null));
  history[attr] = { english, shown };
  if (attr) node.setAttribute(attr, shown);
  else node.data = shown;
}
function inspect(el) {
  if (!el.isConnected || el.closest(ignore)) return;
  if (el.matches(textSelectors) && !el.matches('textarea,option:not([value]),button[data-bind]')) {
    for (const child of el.childNodes) if (child.nodeType === 3) paint(child, el);
  }
  if (el.matches(attrSelectors)) for (const name of attrs) paint(el, el, name);
}
function visit(root) {
  if (root.matches(targets)) inspect(root);
  for (const el of root.querySelectorAll(targets)) inspect(el);
}
function changed(records) {
  const nodes = new Set(), subtrees = new Set();
  for (const record of records) {
    if (record.type === 'childList') {
      for (const child of record.addedNodes) {
        if (child.nodeType === 1) subtrees.add(child);
        if (child.nodeType === 3) nodes.add(record.target);
      }
    } else nodes.add(record.type === 'characterData' ? record.target.parentElement : record.target);
  }
  for (const root of subtrees) if (root.isConnected && !subtrees.has(root.parentElement)) visit(root);
  for (const node of nodes) if (node?.isConnected && !subtrees.has(node) && node.matches(targets)) inspect(node);
}
let observer;
function syncPicker() {
  for (const picker of document.querySelectorAll('.st-language')) {
    picker.value = preference;
    picker.querySelector('[value="auto"]').textContent = t(automatic);
    const status = picker.closest('.atab').querySelector('.st-language-notice');
    status.parentElement.hidden = !notice;
    status.textContent = t(notice);
  }
}
export function attachLanguagePicker(root) {
  const picker = root.querySelector('.st-language');
  for (const [code,name] of Object.entries({ auto: automatic, ...languages })) {
    const option = document.createElement('option');
    option.value = code;
    option.textContent = name;
    if (code !== 'auto') option.lang = code;
    picker.appendChild(option);
  }
  picker.onchange = () => setLanguage(picker.value);
  root.querySelector('.st-language-retry').onclick = () => setLanguage(picker.value);
  syncPicker();
}
export async function setLanguage(value, persist = true) {
  const id = ++request;
  const requested = Object.hasOwn(languages, value) ? value : 'auto';
  const detected = requested === 'auto' ? detectLanguages(navigator.languages?.length ? navigator.languages : [navigator.language]) : requested;
  let next = detected, messages, error = '';
  try { messages = await getDictionary(detected); }
  catch { messages = new Map(); next = 'en'; error = failed; }
  if (request !== id) return;
  if (persist) {
    try { localStorage.setItem(store, requested); } catch { error ||= temporary; }
  }
  preference = requested;
  notice = error;
  observer?.disconnect();
  language = next;
  dictionary = messages;
  document.documentElement.lang = next;
  syncPicker();
  visit(document.body);
  if (next !== 'en') {
    observer ||= new MutationObserver(changed);
    observer.observe(document.body, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: attrs });
  }
  window.dispatchEvent(new CustomEvent('mvw:languagechange', { detail: { language, preference } }));
}
if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.body) {
  let initial;
  try { initial = localStorage.getItem(store); } catch { /* session only */ }
  window.addEventListener('storage', e => {
    if (e.key === store || e.key === null) setLanguage(e.newValue, false);
  });
  window.addEventListener('languagechange', () => {
    if (preference === 'auto') setLanguage('auto', false);
  });
  // Shared provider controls use this read-only translator for native settings search aliases.
  window.VOI18n = Object.freeze({
    t, source, get language() { return language; }, get preference() { return preference; },
    setLanguage, ready: setLanguage(initial, false),
  });
}
