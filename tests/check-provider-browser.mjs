// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
import assert from 'node:assert/strict';
import { launch } from '../tools/lib/browser.cjs';
import { startServer, ownerSession } from './helpers/server.mjs';
import { startFakeOpenClaw } from './helpers/fake-openclaw.mjs';

const gw = await startFakeOpenClaw({ token: 'gw-isolated-check', agents: [{ id: 'tester', name: 'Tester' }] });
// Stand-in's default schema has only empty top-level objects. Give it a typed native leaf
// for each section so filtering, secret redaction and edit controls can be tested.
const schema = gw.methods['config.schema']();
const object = properties => ({type:'object',properties});
schema.schema = object({
  gateway: object({ port:{ type:'integer',minimum:1,maximum:65535 },auth:object({mode:{type:'string',enum:['token','password']},token:{type:'string'}}) }),
  models: object({providers:{type:'object', additionalProperties:object({baseUrl:{type:'string'},apiKey:{type:'string'}})}}),
  agents: object({defaults:object({timeoutSeconds:{type:'integer', minimum:1},model:object({primary:{type:'string'}})})}),
});
gw.config.agents.defaults.timeoutSeconds=35;
gw.methods['config.schema']=()=>schema;
let browser, server;
try {
  server = await startServer({ population: 95 });
  const owner = await ownerSession(server);
  await owner.post('/api/account/settings', { values: { 'display.guide': JSON.stringify({ tour: 'done', list: 'hidden' }) } });
  console.log('Isolated authenticated account ready');
  browser = await launch();
  for (const phone of [false,true]) {
    const ctx = await browser.newContext({viewport: phone ? {width:390,height:844} : {width:1440,height:900},isMobile:phone,hasTouch:phone,reducedMotion:'reduce'});
    const page = await ctx.newPage();
    page.setDefaultTimeout(9000);
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.error('pageerror',e.message.slice(0,180))});
    page.on('response',r=>{const url=new URL(r.url());if (r.status() >= 400 && url.pathname.startsWith('/api/')) console.log('API error',r.status(),url.pathname)});
    page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))console.log('console',m.text().slice(0,100))});
    const login=await ctx.request.post(server.url+'/api/auth/signin',{data:{login:'owner',password:owner.password}});
    assert.equal(login.status(),200);
    try {
      console.log('Loading world',phone?'phone':'desktop');
      await page.goto(server.url+'/?q=low',{waitUntil:'domcontentloaded',timeout:30000});
      await page.waitForFunction(()=>window.__mvw?.ready,null,{timeout:45000,polling:250});
      console.log('World ready');
      await page.locator('button.provb').click();
      await page.waitForSelector('.ap');
      const nav=async tab=>{
        if(await page.isVisible('.oc-jump')) await page.selectOption('.oc-jump',tab);
        else await page.locator('.ap-tabs [data-tab="'+tab+'"]').click();
      };
      const forms=['agent-zero','nanobot','letta','paperclip','mausbot','hermes','openclaw'];
      if (!await page.locator('.ap-form').count()) await page.click('.ap-add');
      for (const k of forms) {
        await page.click('.ap-kind[data-kind="'+k+'"]');
        await page.waitForSelector('.ap-kind.on[data-kind="'+k+'"]');
        const fields=await page.locator('.ap-form [data-key]:visible').count();
        const overflow=await page.locator('.ap-form').evaluate(f=>f.scrollWidth-f.clientWidth);
        console.log('Form',k,fields,'fields; overflow',overflow);
        assert.ok(fields>0 && overflow<5);
      }
      if(!phone) {
        await page.fill('.ap-label','Gateway UI test');
        await page.fill('#apf-url',gw.url);
        await page.fill('#apf-token',gw.token);
        assert.equal(await page.inputValue('#apf-access'),'full');
        const add=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/connections'&&r.request().method()==='POST');
        await page.click('.ap-form [type=submit]');
        console.log('Add result',(await add).status());
      } else await page.click('.ap-cancel');
      await page.waitForSelector('.ap-chat:enabled',{timeout:14000});
      const agentId=Number(await page.locator('.ap-chat').first().getAttribute('data-agent'));
      const p=(await owner.get('/api/agent-providers')).json.providers.find(p=>p.label==='Gateway UI test');
      assert.equal(p.status.state,'connected');
      assert.equal(p.agents.length,1); assert.equal(p.agents[0].id,agentId);
      console.log('Discover OK: one agent, UI id matches server');
      await page.waitForSelector('.ap-tabs [data-tab=settings]',{state:'attached'});
      console.log('OpenClaw tabs',await page.locator('.ap-tabs [data-tab]').count());
      await nav('settings');
      const search=page.locator('.oc-settings input[type=search]');
      await search.waitFor();
      await search.fill('gateway.port');
      await page.waitForFunction(()=>document.querySelector('.ocs-list')?.textContent.includes('gateway.port'));
      const fields=await page.locator('.ocs-list :is(input,select,textarea):visible').count();
      const controls=await page.locator('.ocs-list input:visible').evaluateAll(a=>a.map(el=>[el.type,el.value==='18789',el.disabled]));
      console.log('Settings',fields,'controls',controls,'overflow',await page.locator('.oc-settings').evaluate(f=>f.scrollWidth-f.clientWidth));
      assert.ok(fields>0);
      assert.equal(controls[0][1], true);
      await search.fill('timeoutSeconds');
      const timeout=page.locator('.ocs-list [data-field="agents.defaults.timeoutSeconds"] [data-control]');
      await timeout.waitFor();
      assert.equal(await timeout.inputValue(),'35');
      await timeout.fill('42');
      await page.waitForSelector('.oc-settings[data-dirty="true"]');
      await page.click('.oc-settings [data-action=discard]');
      await page.click(".ap-confirm .ap-yes");
      await page.waitForSelector('.oc-settings[data-dirty="false"]');
      assert.equal(gw.changes.length,0);
      await search.fill('gateway.auth.token');
      await page.waitForSelector('.ocs-list [data-control][type=password]');
      assert.equal(await page.inputValue('.ocs-list [data-control][type=password]'),'');
      const leaked=await page.locator('.ap').evaluate(f=>/GW-CONFIG-SECRET|sk-PROVIDER-SECRET/.test(f.innerHTML));
      assert.equal(leaked,false);
      await search.fill('');
      await nav('connection');
      await page.locator('.ap-chat:enabled').first().click();
      await page.waitForSelector('.cw-in:visible');
      const msg='Check '+(phone?'phone':'desktop')+' [[think]]';
      await page.fill('.cw-in',msg);
      const start=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/providers/runs');
      await page.click('.cw-send');
      assert.equal((await start).status(),200);
      await page.waitForFunction(n=>!document.querySelector('.cw-send.stop')&&document.querySelectorAll('.cw-msg.assistant:not(.live)').length>=n,phone?2:1,{timeout:15000});
      assert.equal(gw.sends.length,phone?2:1);
      assert.equal(gw.sends.at(-1).sessionKey,gw.sends[0].sessionKey);
      assert.deepEqual(errors, []);
      console.log(phone?'Phone':'Desktop','chat reply, no duplicates OK');
    } catch(e) {
      console.error('Error:',e.message.slice(0,500));
      console.error('Visible labels',await page.evaluate(()=>[...document.querySelectorAll('button,h1,h2,h3,.err,.hint.bad,#loading,.ocs-notice')].filter(el=>el.offsetWidth&&el.offsetHeight).slice(-25).map(el=>el.textContent.trim().slice(0,68)).join(' | ')).catch(()=>''));throw e;
    } finally { await ctx.close(); }
  }
  console.log('PASS: UI → native gateway → chat, both widths');
} finally { await browser?.close(); await server?.stop(); await gw.stop(); }
