// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workspaceCall } from '../server/providers/openclaw/workspace.js';

const session = { key:'agent:desk:demo', agentId:'desk', sessionId:'sample', lifecycleRevision:'rev' };
const query = { key:session.key, sessionId:session.sessionId, agentId:session.agentId, revision:'rev', path:'design/diagram.png' };
const png = 'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR42mP8z8DAwMAAAAYIAQFyPMoyAAAAAElFTkSuQmCC';
const samples = {
  png,
  gif:'R0lGODdhAgABAIEAAP8AAAAAAAAAAAAAACwAAAAAAgABAAAIBQABAAgIADs=',
  webp:'UklGRjwAAABXRUJQVlA4IDAAAADQAQCdASoCAAEAAUAmJaACdLoB+AADsAD+8ut//NgVzXPv9//S4P0uD9Lg/9KQAAA=',
  jpeg:'/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABgf/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCLAGVxf//Z',
  avif:'AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAAD5bWV0YQAAAAAAAAAvaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAFBpY3R1cmVIYW5kbGVyAAAAAA5waXRtAAAAAAABAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAASEAAAAbAAAAKGlpbmYAAAAAAAEAAAAaaW5mZQIAAAAAAQAAYXYwMUNvbG9yAAAAAGppcHJwAAAAS2lwY28AAAAUaXNwZQAAAAAAAAACAAAAAgAAABBwaXhpAAAAAAMICAgAAAAMYXYxQ4EADAAAAAATY29scm5jbHgAAgACAAIAAAAAF2lwbWEAAAAAAAAAAQABBAECgwQAAAAjbWRhdAoFGAA2wCAyEhgAAABQAABAA1Lt5xf080WmIA==',
};
const gateway = (patch = {}) => ({
  calls:[], grants:s => s === 'operator.admin', offers:() => true,
  async request(m, params) {
    this.calls.push(m);
    if (m === 'sessions.describe') return { session };
    assert.equal(m,'sessions.files.get');
    assert.deepEqual(params,{sessionKey:query.key, agentId:query.agentId, path:query.path});
    return {
      sessionKey:query.key, root:'/omitted', source:{workspaceId:'id',root:'/omitted',fileRoot:null},
      file:{ path:query.path, workspacePath:query.path, missing:false, previewKind:'image', mimeType:'image/png',
        contentEncoding:'base64', content:png, size:Buffer.byteLength(png,'base64'), url:'https://private.invalid/',
        hash:'not-a-write-token', editable:true, ...patch },
    };
  },
});
const read = (g, params = query, access = 'full') => workspaceCall(g,'session.readFile',params,access);

test('native image previews return only bounded bytes and metadata, never file grants or edit tokens', async () => {
  for (const [ext,content] of Object.entries(samples)) {
    const attrs = { mimeType:'image/'+ext, content, size:Buffer.byteLength(content,'base64') };
    const g = gateway(attrs);
    assert.deepEqual(await read(g),{...attrs,previewKind:'image',editable:false});
    await assert.rejects(workspaceCall(g,'session.saveFile',{...query,stamp:'not-a-write-token',content:'text'},'full'));
    assert.deepEqual(g.calls,['sessions.describe','sessions.files.get','sessions.describe','sessions.files.get']);
  }
});

test('reject malformed, active, remote, oversized or credential-like image responses', async () => {
  const payload = b => ({ content:b.toString('base64'), size:b.length });
  for (const patch of [
    {contentEncoding:'utf8'}, {mimeType:'image/jpeg'}, {mimeType:'image/svg+xml'}, {mimeType:'text/html'},
    {size:1}, {size:undefined}, {content:png.slice(0,-1)+'%'}, {content:'https://private.invalid/'},
    {workspacePath:'other.png'}, {path:'other.png'}, {missing:true},
    payload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')),
    payload(Buffer.concat([Buffer.from(png,'base64'),Buffer.alloc(262145)])),
    payload(Buffer.concat([Buffer.from(png,'base64'),Buffer.from('\nAuthorization: Bearer never-return-this')])),
  ]) await assert.rejects(read(gateway(patch)), e => ['conflict','unsupported','forbidden'].includes(e.code) && !/private|never-return/.test(e.message));
});

test('images retain Full manager, session, revision and private path guards', async () => {
  const g = gateway();
  await assert.rejects(read(g,query,'chat'));
  for (const patch of [
    {sessionId:'other'}, {revision:'stale'}, {agentId:'other'}, {key:'other'},
    {path:'.private/diagram.png'}, {path:'../diagram.png'}, {path:'credentials.png'},
  ]) await assert.rejects(read(g,{...query,...patch}));
  g.grants = () => false;
  await assert.rejects(read(g));
  assert.ok(g.calls.every(m=>m==='sessions.describe'));
});
