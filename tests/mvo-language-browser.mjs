// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// node tests/mvo-language-browser.mjs — real MVW Settings, sign-in and provider UI; synthetic accounts, no writes.
import assert from 'node:assert/strict';
import { launch } from '../tools/lib/browser.cjs';
import { startServer } from '../tools/lib/testserver.mjs';
import { languages } from '../client/js/core/i18n.js';
import { BUILTIN_MANIFESTS } from '../server/providers/manifest.js';
import { readFileSync } from 'node:fs';
const server = await startServer({ population: 25, demo: true });
let browser;
try {
  browser = await launch();
  for (const width of [1366, 390]) await exercise(width);
} finally { await browser?.close(); await server.stop(); }

async function exercise(width) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, locale: 'en-US',
    isMobile: width < 700, hasTouch: width < 700, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [], seen = [], requests = [];
  let failFirst = true;
  page.setDefaultTimeout(5500);
  page.on('pageerror', error => { console.error(error.message); errors.push(error.message); });
  await page.route('**/*', async route => {
    const request = route.request(), { origin, pathname } = new URL(request.url());
    if (origin !== server.url) return route.abort();
    if (pathname === '/') {
      const src = await (await route.fetch()).text();
      const css = src.match(/<link rel="stylesheet"[^>]*>/g).join('');
      const map = src.match(/<script type="importmap">[\s\S]*?<\/script>/)[0];
      const language = src.match(/<script type="module" src="[^"]+\/i18n\.js"><\/script>/)[0];
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' + css + map +
        '<body><div id="ui"><div id="topbar"><button class="helpb" title="Settings"></button></div></div>' +
        '<div class="cw-name">Settings</div><div class="cw-msg">Close</div><div class="cw-nav"><span>Projects</span></div>' +
        '<div class="cw-main"><span class="cw-status">Working</span><div class="cw-tools"><button class="cw-shot"><span class="cw-tool-lb">Share my view</span></button></div><textarea class="cw-in" placeholder="Message Close…"></textarea></div>' +
        '<div class="cw-files"><span class="cw-file-p">In MVW</span><small class="cw-file-alert">MVW did not verify this upload. Check your Library. Retry or remove the failed file before sending.</small></div>' +
        '<div class="cw-appr prov"><span class="cw-appr-s" data-noicon>Close</span><span class="cw-appr-s">Review this request in OpenClaw Approvals.</span></div><div class="cw-group">World folders</div>' +
        '<div class="dock" hidden style="display:none"><button class="dsec-h"><span class="tt">Residents</span></button></div>' +
        '<div class="ap"><span class="ap-pl"><b>Settings</b></span><b class="ap-an">Close</b><select><option value="Save">Save</option></select></div>' +
        '<div class="ap"><div class="oc-settings"><label><span data-i18n>Settings</span></label></div></div>' +
        '<input class="user" value="Settings"><p translate="no" data-i18n>Settings</p>' + language + '</body></html>' });
    }
    if (pathname === '/locales/es.json' && failFirst) {
      failFirst = false; return route.fulfill({ status: 503, body: 'unavailable' });
    }
    if (!pathname.startsWith('/api/')) return route.continue();
    requests.push(request.method());
    if (pathname === '/api/settings') return route.fulfill({ json: { settings: [
      { path:'world.requireSignIn', tierName:'infrastructure', label:'Require sign-in to watch the world', type:'boolean', value:true, canChange:true },
    ] } });
    if (pathname === '/api/agent-providers') return route.fulfill({ json: { providers: [],
      kinds: BUILTIN_MANIFESTS.filter(k => ['openclaw','hermes','agent-zero','nanobot','letta','paperclip','mausbot'].includes(k.id))
        .map(({ id, label, fields, managerRuns }) => ({ id, label, fields, managerRuns, addable:true })) } });
    return route.fulfill({ json: {} });
  });
  await page.goto(server.url);
  const boot = () => page.evaluate(async () => {
    const { auth } = await import('/js/core/auth.js');
    window.settings = await import('/js/ui/settings.js');
    window.account = await import('/js/ui/account.js');
    window.providers = await import('/js/ui/agent-providers.js');
    auth.me = { caps: { 'settings.view':true,'connections.use':true,'connections.manage':true }, account:{ id:1 }, secure:true };
    window.app = { toast() {} };
    providers.init(app);
    await window.VOI18n.ready;
    settings.open(app);
  });
  await boot();
  const pick = page.locator('.st-language');
  assert.equal(await pick.locator('option').count(), 13);
  await pick.selectOption('es');
  await page.locator('.st-language-retry').waitFor({ state:'visible' });
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  await page.locator('.st-language-retry').click();
  await page.waitForFunction(() => document.documentElement.lang === 'es');
  for (const code of [...Object.keys(languages).slice(1),'en']) {
    const dict = code === 'en' ? {} : JSON.parse(readFileSync(new URL('../client/locales/'+code+'.json',import.meta.url)));
    const tr = key => dict[key] || key;
    await pick.selectOption(code);
    await page.waitForFunction(c => document.documentElement.lang === c && localStorage.getItem('mvw.language') === c, code);
    const snap = await page.evaluate(() => {
      const q = s => document.querySelector(s), text = s => q(s).textContent.trim();
      const rect = q('.st-language').getBoundingClientRect();
      return [text('.auth h3'),text('.st-tabs [data-tab=player]'),text('.st-language [value=auto]'),q('.st-language-box label').firstChild.data.trim(),
        text('.dsec-h .tt'),q('#topbar .helpb').title,text('.cw-nav span'),text('.cw-msg'),text('.cw-name'),text('.ap-pl b'),text('.ap-an'),
        text('.ap option'),text('[translate=no]'),q('.user').value,text('.oc-settings span'),q('.theme').value,rect.width>80 && rect.right<=innerWidth && rect.left>=0,
        q('.st-body').scrollWidth<=q('.st-body').clientWidth+2];
    });
    assert.deepEqual(snap, [tr('Settings'),tr('Player'),tr('Automatic (browser language)'),'🌐 '+tr('Interface language'),tr('Residents'),tr('Settings'),
      tr('Projects'),'Close','Settings','Settings','Close','Save','Settings','Settings',tr('Settings'),'dark',true,true],code+' '+width);
    assert.equal(await page.locator('.cw-file-p').textContent(),tr('In MVW'));
    assert.equal(await page.locator('.cw-file-alert').textContent(),tr('MVW did not verify this upload. Check your Library.')+' '+tr('Retry or remove the failed file before sending.'));
    assert.equal(await page.locator('.cw-group').textContent(),tr('World folders'));
    assert.equal(await page.locator('.cw-status').textContent(),tr('Working'));
    assert.equal(await page.locator('.cw-shot .cw-tool-lb').textContent(),tr('Share my view'));
    assert.equal(await page.locator('.cw-in').getAttribute('placeholder'),tr('Message {name}…').replace('{name}','Close'));
    assert.deepEqual(await page.locator('.cw-appr-s').allTextContents(),['Close',tr('Review this request in OpenClaw Approvals.')]);
    const panel = async name => page.locator('.st-tabs [data-tab="'+name+'"]').click();
    await panel('sound');
    assert.equal((await page.locator('.snd-l').first().evaluate(el=>el.firstChild.data.trim())),tr('Master volume'));
    await panel('player');
    assert.equal(await page.locator('.atab .look').textContent(),'🎨 '+tr('My look'));
    await panel('settings');
    await page.locator('.aform.settings .rsi').waitFor();
    assert.equal((await page.locator('.rsi').evaluate(el => el.closest('label').textContent.trim())),tr('Require sign-in to watch the world'));
    assert.equal(await page.locator('.rsi').isChecked(),true);
    await page.locator('.st-foot .cancel').click();
    await page.evaluate(() => providers.open());
    assert.equal(await page.locator('.ap-back .ap-kicker').first().textContent(),tr('Agent Providers'));
    assert.equal(await page.locator('.ap-back h2').textContent(),tr('Your agent platforms'));
    assert.equal(await page.locator('.ap-back .ap-sub').textContent(),tr('Connect OpenClaw, Hermes, MausBot, nanobot, Agent Zero, Paperclip or Letta. Manage your agents here.'));
    const kinds = await page.locator('.ap-back .ap-kind').evaluateAll(bs => bs.map(b=>b.dataset.kind));
    assert.deepEqual(kinds.slice().sort(),['agent-zero','hermes','letta','mausbot','nanobot','openclaw','paperclip']);
    for (const id of kinds) {
      const button = page.locator('.ap-back .ap-kind[data-kind="'+id+'"]');
      await button.click();
      assert.equal(await button.locator('b').textContent(), BUILTIN_MANIFESTS.find(m => m.id===id).label);
      assert.equal(await button.getAttribute('aria-checked'),'true');
      assert.ok(await page.locator('.ap-back .ap-fields .apf').count() > 0);
      if (['hermes','openclaw'].includes(id)) {
        const {hint} = BUILTIN_MANIFESTS.find(m=>m.id===id).fields.find(f=>f.hint?.includes('://127.'));
        const url = hint.match(/(?:ws|http):\/\/127\.0\.0\.1:\d+/)[0];
        const expected = tr(hint.replace(url,'{address}')).replace('{address}',url);
        assert.ok((await page.locator('.ap-form small.hint').allTextContents()).includes(expected),id+' address '+code);
      }
    }
    await page.locator('.ap-label').fill('Settings');
    await page.evaluate(async () => { const c = VOI18n.language; await VOI18n.setLanguage('en'); await VOI18n.setLanguage(c); });
    assert.equal(await page.locator('.ap-label').inputValue(),'Settings');
    await page.evaluate(() => { providers.close(); account.openEntryEarly(); void import('/js/core/auth.js').then(({auth}) => auth.ui.signIn()); });
    const login = page.locator('.auth .login');
    await login.waitFor();
    assert.equal(await page.locator('.auth h3').textContent(),tr('Sign in'));
    assert.equal(await login.evaluate(el => el.closest('label').textContent),tr('Username'));
    await page.locator('.auth .cancel').click();
    await page.evaluate(()=> { settings.open(app); });
    assert.equal(await pick.inputValue(),code);
    seen.push(code);
  }
  await pick.selectOption('fr');
  await page.waitForFunction(() => localStorage.getItem('mvw.language') === 'fr');
  await page.reload();
  await boot();
  assert.equal(await pick.inputValue(),'fr');
  assert.equal(await page.locator('html').getAttribute('lang'),'fr');
  await page.evaluate(() => Promise.all([VOI18n.setLanguage('ja'),VOI18n.setLanguage('de'),VOI18n.setLanguage('auto')]));
  assert.equal(await page.locator('html').getAttribute('lang'),'en');
  assert.deepEqual(errors,[]);
  assert.ok(requests.every(method => method==='GET'));
  assert.equal(seen.length,12);
  console.log(width, seen.join(' '),'passed Settings, sign-in, 7 provider forms, upload and approval labels, preservation, reload and retry');
  await ctx.close();
}
