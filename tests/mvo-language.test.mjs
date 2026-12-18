// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { languages, detectLanguages } from '../client/js/core/i18n.js';
import { SETTINGS } from '../server/settings.js';
import { BUILTIN_MANIFESTS } from '../server/providers/manifest.js';

test('automatic language honors region, script and browser preference order', () => {
  assert.equal(detectLanguages(['not a locale', 'zh-Hant', 'es-PE']), 'es');
  assert.equal(detectLanguages(['zh-TW']), 'en');
  assert.equal(detectLanguages(['zh-SG']), 'zh-Hans');
  assert.equal(detectLanguages(['pt-PT','es']), 'pt-BR');
  assert.equal(detectLanguages(['fr-CA']), 'fr');
  assert.equal(detectLanguages(['en-IN','hi']), 'en');
  assert.equal(detectLanguages(['hi-IN']), 'hi');
  assert.equal(detectLanguages([]), 'en');
  for (const code of Object.keys(languages)) assert.equal(detectLanguages([code]),code);
});
const strings = code => JSON.parse(readFileSync(new URL('../client/locales/'+code+'.json',import.meta.url)));
const keys = Object.keys(strings('es')).sort();
const slots = text => (text.match(/\{\w+\}/g) || []).sort().join(' ');
const required = [
  'Settings','Interface language','Automatic (browser language)','Sign in','Agent Providers','OpenClaw projects',
  'In MVW','MVW did not verify this upload. Check your Library.','World folders','Review this request in OpenClaw Approvals.',
  'All file types. Choose quota to use the available account space. Providers may have lower limits.',
  'Connect OpenClaw, Hermes, MausBot, nanobot, Agent Zero, Paperclip or Letta. Manage your agents here.',
  ...SETTINGS.filter(setting => setting.scope === 'install').map(setting => setting.label),
  ...BUILTIN_MANIFESTS.filter(p => p.menu).flatMap(kind => kind.fields.map(field => field.label)),
];
for (const code of Object.keys(languages).filter(k => k !== 'en')) {
  test(code + ': settings, provider fields, upload labels, project controls and placeholders', () => {
    const dict = strings(code);
    assert.deepEqual(Object.keys(dict).sort(), keys);
    for (const key of required) assert.ok(Object.hasOwn(dict,key), code + ' lacks ' + key);
    for (const [key, text] of Object.entries(dict)) {
      assert.ok(typeof text === 'string' && text.trim().length > 0, key);
      assert.equal(slots(text),slots(key),key);
      assert.doesNotMatch(text, /[\u0000\u202a-\u202e\ufffd]/u, key);
    }
  });
}
