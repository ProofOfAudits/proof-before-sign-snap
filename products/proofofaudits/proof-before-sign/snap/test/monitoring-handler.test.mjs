import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
import {developmentSignedProof,developmentTrustFor,readProofFixture} from './dev-runtime-signer.mjs';
const snapDir=fileURLToPath(new URL('..',import.meta.url));
test('enabled cron checks wallet lock before encrypted state and never polls before consent',async()=>{
 const result=await build({entryPoints:['src/index.jsx'],plugins:[snapDependencies(snapDir,{monitoring:true})],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',define:{POA_ENABLE_MONITORING:'true',POA_MONITORING_URL:JSON.stringify('https://monitor.example.invalid'),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.6.0'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify({keys:[],policyVersions:[]})}});
 let locked=true,unsupported=false;const calls=[],module={exports:{}};const context=vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,fetch:()=>{throw Error('no network before opt-in');},snap:{request:async r=>{calls.push(r.method);if(r.method==='snap_getClientStatus'){if(unsupported)throw Object.assign(Error('method not found'),{code:-32601});return {locked,active:true};}if(r.method==='snap_manageState')return null;throw Error('unexpected method');}}});vm.runInContext(result.outputFiles[0].text,context,{timeout:5000});
 const handler=module.exports.onCronjob;
 assert.equal((await handler({request:{method:'poa_pollAlerts'}})).status,'LOCKED');assert.deepEqual(calls,['snap_getClientStatus']);calls.length=0;locked=false;assert.equal((await handler({request:{method:'poa_pollAlerts'}})).notified,0);assert.deepEqual(calls,['snap_getClientStatus','snap_manageState']);calls.length=0;unsupported=true;assert.equal((await handler({request:{method:'poa_pollAlerts'}})).status,'UNAVAILABLE');assert.deepEqual(calls,['snap_getClientStatus']);calls.length=0;await handler({request:{method:'unknown'}});assert.deepEqual(calls,[]);
});
// Recorded real mainnet Aave V3 borrow, signed per request with the PUBLIC development key (as in review-handler.test.mjs).
test('verified transaction subjects are only offered; one Watch click with alerts ON sends exactly one watch request',async()=>{
 const fixture=readProofFixture('aave-v3-pool-borrow'),monitor='https://monitor.example.invalid';
 const code=(await build({entryPoints:['src/index.jsx'],absWorkingDir:snapDir,plugins:[snapDependencies(snapDir,{monitoring:true})],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',define:{POA_ENABLE_MONITORING:'true',POA_MONITORING_URL:JSON.stringify(monitor),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.6.1'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(developmentTrustFor('1'))}})).outputFiles[0].text;
 const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));let state=null,ui;const fetches=[],module={exports:{}};
 const snap={request:async r=>{if(r.method==='snap_manageState'){if(r.params.operation==='get')return clone(state);state=clone(r.params.newState);return null;}if(r.method==='snap_createInterface'||r.method==='snap_updateInterface'){ui=JSON.stringify(r.params.ui);return 'interface-1';}throw Error('unexpected method '+r.method);}};
 const fetch=async(url,options={})=>{fetches.push({url:String(url),method:options.method??'GET',body:options.body});
  if(String(url).endsWith('/api/proof/analyze'))return {ok:true,status:200,headers:{get:()=>null},json:async()=>clone(developmentSignedProof(fixture.proof,{nonce:options.headers['x-poa-nonce'],analysisId:'0f8b1a52-5c4e-4c1d-9a51-6b7f4b1f2c3d'}))};
  if(String(url)===monitor+'/api/poa/wallet/watch'){const b=JSON.parse(options.body);return new Response(JSON.stringify({chain_id:b.chainId,address:b.address,enabled:true}));}
  return {ok:false,status:503,headers:{get:()=>null},json:async()=>({}),body:null};};
 vm.runInContext(code,vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,Response,setTimeout,clearTimeout,AbortController,crypto:globalThis.crypto,fetch,snap}),{timeout:5000});
 const h=module.exports,wallet=()=>fetches.filter(f=>f.url.startsWith(monitor));
 const p=fixture.proof,tx={from:p.transaction.from,to:p.transaction.to,data:p.transaction.data,value:'0x0'};
 await h.onTransaction({transaction:tx,chainId:'eip155:1'});assert.doesNotMatch(ui,/could not be authenticated/);
 const expected=[...new Set([p.target,...p.components.filter(c=>c.codeHash).map(c=>c.context)])].slice(0,5);
 // Alerts OFF (default): nothing offered on screen, clicks are refused, no monitoring request.
 const {id}=await h.onHomePage();assert.doesNotMatch(ui,/Offered for monitoring/);await h.onUserInput({id,event:{type:'ButtonClickEvent',name:'poa-monitor-watch:0'}});assert.match(ui,/No POA request was made/);
 await h.onUserInput({id,event:{type:'ButtonClickEvent',name:'poa-settings-alerts'}});assert.equal(state.settings.alerts,'ON');
 assert.match(ui,/Offered for monitoring \(opt-in\)/);assert.match(ui,/only while MetaMask is open and unlocked/);for(const [i,address] of expected.entries()){assert(ui.includes('Chain 1 · '+address));assert(ui.includes('poa-monitor-watch:'+i));}assert(!ui.includes('poa-monitor-watch:5'));
 assert.equal(wallet().length,0,'offering and turning alerts ON send nothing');
 await h.onUserInput({id,event:{type:'ButtonClickEvent',name:'poa-monitor-watch:0'}});
 assert.deepEqual(wallet().map(f=>[f.url,f.method,JSON.parse(f.body)]),[[monitor+'/api/poa/wallet/watch','POST',{chainId:'1',address:p.target,enabled:true}]]);
 assert.deepEqual(state.monitoring.watches,[{chainId:'1',address:p.target}]);assert.match(ui,/Watch enabled/);assert(!ui.includes('poa-monitor-watch:0'),'a watched subject shows Watching, not a button');
 await h.onUserInput({id,event:{type:'ButtonClickEvent',name:'poa-monitor-watch:7'}});assert.equal(wallet().length,1,'unknown offer index sends nothing');
});
