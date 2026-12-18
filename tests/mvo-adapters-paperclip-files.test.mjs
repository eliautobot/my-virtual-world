// My Virtual World — Copyright (c) 2026 My Virtual World. Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// My Virtual Office. Copyright (c) 2026 My Virtual Office. Upstream: GNU AGPL-3.0. This edition: PolyForm Noncommercial 1.0.0 by permission (see LICENSE).
import {test} from 'node:test';
import http from 'node:http';
import {endpoint as origin,json} from '../server/providers/remote.js';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {mkdtemp,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {validateFiles,uploadFiles,verifyFiles} from '../server/providers/paperclip/files.js';

const hash = b => createHash('sha256').update(b).digest('hex');
const companyId=randomUUID(),issueId=randomUUID(),commentId=randomUUID(),userId='board-'+randomUUID();
const endpoint='/companies/'+companyId+'/issues/'+issueId+'/attachments';
const source=Buffer.from([80,75,3,4,0,255,13,10,0,127]);
const row=(props={})=>({id:randomUUID(),companyId,issueId,issueCommentId:null,createdByUserId:userId,
  createdByAgentId:null,byteSize:source.length,sha256:hash(source),...props});
const host=request=>({config:{companyId},userId,controller:new AbortController(),request});

async function fixture(t) {
  const dir=await mkdtemp(join(tmpdir(),'mvo-pc-files-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const path=join(dir,randomUUID());
  await writeFile(path,source);
  return {name:'original.zip',size:source.length,sha256:hash(source),mime:'application/zip',path};
}

test('Native multipart preserves original bytes and filenames, without leaking storage paths', async t=>{
  const file=await fixture(t);
  const examples=[file,{...file,name:'模型.glb',mime:'model/gltf-binary'},
    {...file,name:'README',mime:'binary\r\nX-Fake: header'}];
  const requests=[],receipts=[];
  const link=host(async(path,opts)=>{
    if (path==='/issues/'+issueId+'/attachments') return receipts.map(r=>({...r,issueCommentId:commentId}));
    requests.push({path,...opts});
    const receipt=row(); receipts.push(receipt); return receipt;
  });
  const ids=await uploadFiles(link,issueId,examples);
  assert.deepEqual(ids,receipts.map(a=>a.id));
  assert.equal(requests.length,examples.length);
  for (const [i,{path,method,multipart:{boundary,bytes},signal}] of requests.entries()) {
    assert.equal(path,endpoint);assert.equal(method,'POST');assert(!signal.aborted);
    assert(!bytes.includes(file.path)); assert(!bytes.includes('X-Fake'));
    const req=new Request('https://example.invalid',{method,body:bytes,
      headers:{'Content-Type':'multipart/form-data; boundary='+boundary}});
    const form=await req.formData();
    assert.deepEqual([...form.keys()],['file']);
    const upload=form.get('file');
    assert.equal(upload.name,examples[i].name);
    assert.equal(upload.type,i===2?'application/octet-stream':examples[i].mime);
    assert.deepEqual(Buffer.from(await upload.arrayBuffer()),source);
  }
  assert.equal(await verifyFiles(link,issueId,commentId,ids),true);
});

test('No attachment mutation on invalid local selection, missing owner, unsafe route or empty list',async t=>{
  const f=await fixture(t);
  let calls=0;
  const link=host(()=>{calls++;return row();});
  const badName=['../x','a\\b','file\r\nx','..','.','',String.fromCharCode(0xd800)];
  for (const name of badName) assert.throws(()=>validateFiles([{...f,name}]),{code:'bad_attachment'});
  for (const size of [-1,1.5,0,10*1024*1024,Number.MAX_SAFE_INTEGER+1]) assert.throws(()=>validateFiles([{...f,size}]));
  assert.doesNotThrow(()=>validateFiles([{...f,size:10*1024*1024-1}]));
  assert.throws(()=>validateFiles(Array(11).fill(f)),{code:'bad_attachment'});
  assert.deepEqual(await uploadFiles(link,issueId,[]),[]);
  await assert.rejects(uploadFiles({...link,userId:null},issueId,[f]),{code:'bad_attachment'});
  await assert.rejects(uploadFiles(link,'../elsewhere',[f]),{code:'bad_attachment'});
  await assert.rejects(uploadFiles({...link,config:{companyId:'../../'}},issueId,[f]),{code:'bad_attachment'});
  const path=f.path+'.link';await symlink(f.path,path);
  for (const edited of [{path},{sha256:'0'.repeat(64)},{size:1}])
    await assert.rejects(uploadFiles(link,issueId,[f,{...f,...edited}]),{code:'bad_attachment'});
  assert.equal(calls,0);
});

test('No positive receipt on missing, duplicate, altered, foreign or already-linked upload',async t=>{
  const file=await fixture(t),id=randomUUID();
  for (const edit of [{id:'malformed'},{sha256:'wrong'},{byteSize:1},{issueId:randomUUID()},
    {companyId:randomUUID()},{createdByUserId:'another-board-member'},{createdByAgentId:randomUUID()},
    {issueCommentId:commentId},{issueCommentId:undefined}]) {
    await assert.rejects(uploadFiles(host(()=>row(edit)),issueId,[file]),{code:'attachment_refused'});
  }
  await assert.rejects(uploadFiles(host(()=>row({id})),issueId,[file,file]),{code:'attachment_refused'});
  await assert.rejects(uploadFiles(host(()=>null),issueId,[file]),{code:'attachment_refused'});
});

test('Ambiguous partial upload never retried, removed or echoed; abort stops new uploads',async t=>{
  const file=await fixture(t);
  const paths=[];
  const link=host(async(path,opts)=>{
    paths.push([path,opts.method]);
    if (paths.length===1) return row();
    throw Error('PRIVATE');
  });
  await assert.rejects(uploadFiles(link,issueId,[file,file,file]),e=>e.code==='attachment_refused' && !e.message.includes('PRIVATE'));
  link.controller.abort();
  await assert.rejects(uploadFiles(link,issueId,[file]),{code:'attachment_refused'});
  assert.deepEqual(paths,[[endpoint,'POST'],[endpoint,'POST']]);
});

test('Comment readback checks every ID, owner and issue, with no retries on ambiguous state',async()=>{
  const a=row({issueCommentId:commentId}),b=row({issueCommentId:commentId}),ids=[a.id,b.id];
  for (const rows of [[a],[a,{...b,issueCommentId:null}],[a,{...b,createdByUserId:'another'}],
    [a,{...b,issueId:randomUUID()}],[a,{...b,companyId:randomUUID()}],{},null]) {
    let calls=0;
    await assert.rejects(verifyFiles(host(()=>{calls++;return rows;}),issueId,commentId,ids),{code:'run_uncertain'});
    assert.equal(calls,1);
  }
  await assert.rejects(verifyFiles(host(()=>{throw Error('PRIVATE');}),issueId,commentId,ids),e=>e.code==='run_uncertain'&&!e.message.includes('PRIVATE'));
  assert.equal(await verifyFiles(host(()=>[b,a]),issueId,commentId,ids),true);
});

test('Authenticated upload and readback through real HTTP with the Paperclip wire format',async t=>{
  const file=await fixture(t),secret=randomUUID(),receipt=row(),requests=[];
  const server=http.createServer(async(req,res)=>{
    try {
      const bytes=[];for await (const b of req) bytes.push(b);
      requests.push({method:req.method,path:req.url,headers:req.headers,bytes:Buffer.concat(bytes)});
      res.setHeader('Content-Type','application/json');
      if (req.method==='POST') {
        res.statusCode=201;
        res.end(JSON.stringify(receipt));
      } else res.end(JSON.stringify([{...receipt,issueCommentId:commentId}]));
    } catch { res.destroy(); }
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  t.after(()=>server.close());
  const base=origin('http://127.0.0.1:'+server.address().port,true);
  const link=host((path,opts)=>json(base,'/api'+path,{Authorization:'Bearer '+secret},opts));
  const ids=await uploadFiles(link,issueId,[file]);
  assert.deepEqual(ids,[receipt.id]);
  assert.equal(await verifyFiles(link,issueId,commentId,ids),true);
  assert.deepEqual(requests.map(r=>[r.method,r.path]),[['POST','/api'+endpoint],['GET','/api/issues/'+issueId+'/attachments']]);
  for (const req of requests) assert.equal(req.headers.authorization,'Bearer '+secret);
  const {headers,bytes}=requests[0];
  assert.equal(Number(headers['content-length']),bytes.length);
  assert.match(headers['content-type'],/^multipart\/form-data; boundary=mvo-[a-f0-9]+$/);
  assert(!bytes.includes(secret));
  const body=await new Response(bytes,{headers:{'Content-Type':headers['content-type']}}).formData();
  assert.deepEqual(Buffer.from(await body.get('file').arrayBuffer()),source);
});
