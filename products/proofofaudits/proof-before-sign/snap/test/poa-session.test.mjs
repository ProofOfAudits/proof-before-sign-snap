import {test} from 'node:test';import assert from 'node:assert/strict';
import {loadPoa,testConfig,textOf} from './poa-load.mjs';
import {buildPreview,baseTx,wide} from './poa-mock-fixtures.mjs';
// Handler-level session tests with an injected clock, a stub snap and a stub fetch (no network).
async function harness({ttlMs}={}){
 const poa=await loadPoa();const clock={t:Date.now()};const fetches=[];const ifaces=new Map();let n=0;const pending=[];
 const config=await testConfig();const store=new poa.SessionStore({maxSessions:config.maxSessions,ttlMs:ttlMs??config.sessionTtlMs});
 const snap={request:async({method,params})=>{if(method==='snap_createInterface'){const id='if-'+(++n);ifaces.set(id,params);return id;}if(method==='snap_updateInterface'){ifaces.set(params.id,params);return null;}throw Error('unexpected '+method);}};
 const routes=new Map();// data -> {spec, delay}
 const fetchImpl=async(url,init)=>{const body=JSON.parse(init.body);fetches.push(body);const r=routes.get(body.tx.data)??{};const nrm=poa.normalizeSnapTx(body.tx,body.chainId,{local:false});const resp=buildPreview(nrm.expected,r.spec??{frames:wide(3),t7:'all:firm_attested_function'},clock.t);
  if(r.delay){await new Promise(res=>pending.push(res));}return {ok:true,status:200,headers:{get:()=>null},text:async()=>JSON.stringify(resp)};};
 const deps={config,snap,fetchImpl,now:()=>clock.t,store};
 const tx=async data=>poa.previewTransaction({transaction:baseTx({data}),chainId:'eip155:1'},deps);
 const click=(id,name,ctx=ifaces.get(id).context)=>poa.handlePreviewInput({id,event:{type:'ButtonClickEvent',name},context:ctx},deps);
 return {poa,clock,fetches,ifaces,routes,pending,deps,tx,click,text:id=>textOf(ifaces.get(id).ui),store};
}
test('T8-059 valid frame event resolves exactly that frame',async()=>{const h=await harness();const {id}=await h.tx('0x11111111');
 await h.click(id,'poa8:frame:2');assert.match(h.text(id),/Frame 1\.2/);assert.match(h.text(id),/transfer\(address,uint256\)/);assert.match(h.text(id),/Firm-attested function scope/);
 await h.click(id,'poa8:tree');assert.match(h.text(id),/All observed calls/);await h.click(id,'poa8:summary');assert.match(h.text(id),/Review evidence available at stated scope/);});
test('T8-060 unknown name, out-of-range index, forged nonce ignored; no fetch',async()=>{const h=await harness();const {id}=await h.tx('0x11111111');const before=JSON.stringify(h.ifaces.get(id));const f0=h.fetches.length;
 for(const name of ['poa8:frame:3','poa8:frame:9999','poa8:claim:0:9','poa8:frame:-1','poa8:frame:1x','poa8:eval','poa-node-1','poa8:next'])await h.click(id,name);
 await h.click(id,'poa8:frame:1',{...h.ifaces.get(id).context,n:'00'.repeat(16)});await h.click(id,'poa8:frame:1',{poa8:'x',n:'y',v:1});await h.click('if-999','poa8:frame:1',h.ifaces.get(id).context);await h.click(id,'poa8:frame:1',null);
 await h.poa.handlePreviewInput({id,event:{type:'InputChangeEvent',name:'poa8:frame:1'},context:h.ifaces.get(id).context},h.deps);
 assert.equal(JSON.stringify(h.ifaces.get(id)),before);assert.equal(h.fetches.length,f0);});
test('T8-061 late A result cannot bind to B interface',async()=>{const h=await harness();h.routes.set('0xaaaaaaaa',{delay:true,spec:{frames:wide(2),t7:'all:no_applicable_evidence'}});
 const a=h.tx('0xaaaaaaaa');await new Promise(r=>setTimeout(r,20));const b=await h.tx('0xbbbbbbbb');assert.match(h.text(b.id),/Review evidence available at stated scope/);
 h.pending.shift()();const ra=await a;assert.notEqual(ra.id,b.id);assert.match(h.text(b.id),/Review evidence available at stated scope/);assert.match(h.text(ra.id),/Coverage incomplete \| As of simulated block 21000000 · preview valid until [^|]+ \| 2 observed EVM frames \| 0 with applicable evidence/);
 // A's context cannot drive B's interface.
 await h.click(b.id,'poa8:frame:1',h.ifaces.get(ra.id).context);assert.match(h.text(b.id),/Review evidence available/);});
test('T8-062 expired session renders Preview expired',async()=>{const h=await harness({ttlMs:1000});const {id}=await h.tx('0x11111111');h.clock.t+=1500;
 await h.click(id,'poa8:tree');assert.match(h.text(id),/Preview expired; inspect again/);assert.doesNotMatch(h.text(id),/Firm-attested|Review evidence available/);
 const f=h.fetches.length;await h.click(id,'poa8:retry');assert.equal(h.fetches.length,f,'session dropped; nothing refetched from a stale interface');});
test('T8-069 new tx gets a new session, never prior display',async()=>{const h=await harness();h.routes.set('0x22222222',{spec:{response:{schemaVersion:'poa.tx-preview.response.v2'}}});
 const a=await h.tx('0x11111111');const b=await h.tx('0x22222222');assert.notEqual(a.id,b.id);assert.equal(h.fetches.length,2);
 assert.match(h.text(b.id),/Incompatible preview service/);assert.doesNotMatch(h.text(b.id),/Review evidence available/);assert.notEqual(h.ifaces.get(a.id).context.poa8,h.ifaces.get(b.id).context.poa8);
 const c=await h.poa.previewTransaction({transaction:baseTx({data:'0x11111111',nonce:'0x5'}),chainId:'eip155:1'},h.deps);assert.equal(h.fetches.length,3);assert.equal(h.fetches[2].tx.nonce,'0x5');assert.notEqual(c.id,a.id);});
test('T8-082 retry clears the old display first and fetches a fresh preview',async()=>{const h=await harness();const {id}=await h.tx('0x11111111');const n0=h.ifaces.get(id).context.n;
 h.routes.set('0x11111111',{spec:{frames:wide(3),t7:'all:revoked'}});await h.click(id,'poa8:retry');assert.equal(h.fetches.length,2);assert.match(h.text(id),/Coverage incomplete/);assert.notEqual(h.ifaces.get(id).context.n,n0);
 h.routes.set('0x11111111',{spec:{response:{schemaVersion:'x'}}});await h.click(id,'poa8:retry');assert.match(h.text(id),/Incompatible preview service/);assert.doesNotMatch(h.text(id),/Attestation revoked|Coverage incomplete/);});
test('T8-079 interface context carries only an opaque session id and nonce, no tx fields',async()=>{const h=await harness();const {id}=await h.tx('0x11111111');const ctx=h.ifaces.get(id).context;
 assert.deepEqual(Object.keys(ctx).sort(),['n','poa8','v']);assert.doesNotMatch(JSON.stringify(ctx),/0x1111|0x2222/);});
// Review follow-up L6: a Retry that throws replaces the old screen with the internal-error panel.
test('L6 retry that throws shows the internal fallback, not the old screen',async()=>{const h=await harness();const {id}=await h.tx('0x11111111');assert.match(h.text(id),/Review evidence available/);
 const real=h.deps.now;let calls=0;h.deps.now=()=>{if(++calls>2)throw Error('boom');return real();};
 await h.click(id,'poa8:retry');h.deps.now=real;
 assert.match(h.text(id),/Cannot verify this transaction/);assert.match(h.text(id),/An internal error occurred/);assert.doesNotMatch(h.text(id),/Review evidence available|Firm-attested/);});
