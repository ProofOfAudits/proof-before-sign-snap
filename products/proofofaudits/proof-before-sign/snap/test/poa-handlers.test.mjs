import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
import {buildPreview,baseTx,wide} from './poa-mock-fixtures.mjs';
import {loadPoa,textOf} from './poa-load.mjs';
// The real entry point src/index.jsx bundled with the Task 8 flag on/off, run in node:vm with stub snap and fetch.
const snapDir=fileURLToPath(new URL('..',import.meta.url));
const trust=JSON.parse(readFileSync(new URL('../development-trust.json',import.meta.url),'utf8'));
const bundles=new Map();
const bundle=task8=>{if(!bundles.has(task8))bundles.set(task8,build({entryPoints:['src/index.jsx'],absWorkingDir:snapDir,plugins:[snapDependencies(snapDir,{monitoring:false})],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',
 define:{POA_ENABLE_MONITORING:'false',POA_MONITORING_URL:'""',POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:'"0.10.0"',POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(trust),
  POA_TASK8_PREVIEW:String(task8),POA_PREVIEW_URL:JSON.stringify('https://preview.example.invalid'),POA_PROOF_LINK_HOSTS:'[]',POA_TASK8_LOCAL:'false',POA_TASK8_MOCK_PROOF_METADATA:'[]'}}).then(r=>r.outputFiles[0].text));return bundles.get(task8);};
async function load({task8=true,settings,respond}={}){
 const poa=await loadPoa();const h={calls:[],fetches:[],writes:[],ui:null,state:settings?{settings:{schemaVersion:'poa.settings.v1',alerts:'OFF',...settings}}:null};let n=0;const module={exports:{}};
 const snap={request:async r=>{h.calls.push(r.method);if(r.method==='snap_manageState'){if(r.params.operation==='get')return h.state;h.writes.push(r.params.newState);h.state=r.params.newState;return null;}
  if(r.method==='snap_createInterface'){h.ui=r.params.ui;h.context=r.params.context;return 'if-'+(++n);}if(r.method==='snap_updateInterface'){h.ui=r.params.ui;h.context=r.params.context;return null;}if(r.method==='snap_dialog'){h.ui=r.params.content;return null;}throw Error('unexpected '+r.method);}};
 const fetch=async(url,init={})=>{h.fetches.push({url:String(url),init});
  if(String(url).endsWith('/v1/previews/transactions')){const body=JSON.parse(init.body);if(respond)return respond(body);const nr=poa.normalizeSnapTx(body.tx,body.chainId,{local:false});return {ok:true,status:200,headers:{get:()=>null},text:async()=>JSON.stringify(buildPreview(nr.expected,{frames:wide(3),t7:'all:firm_attested_function'}))};}
  return {ok:false,status:503,headers:{get:()=>null},json:async()=>({}),text:async()=>'{}'};};
 vm.runInContext(await bundle(task8),vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,crypto:globalThis.crypto,fetch,snap}),{timeout:5000});
 h.handlers=module.exports;h.text=()=>textOf(h.ui);
 h.tx=(tx=baseTx(),chainId='eip155:1')=>h.handlers.onTransaction({transaction:tx,chainId,transactionOrigin:'https://dapp.example.invalid'});
 h.click=(id,name,context=h.context)=>h.handlers.onUserInput({id,event:{type:'ButtonClickEvent',name},context});
 return h;
}
const previews=h=>h.fetches.filter(f=>f.url==='https://preview.example.invalid/v1/previews/transactions').length;
test('T8-001 T8-076 flag on: one Task 6 request per onTransaction, interactive interface, no analyze call',async()=>{const h=await load();const r=await h.tx();
 assert.equal(r.id,'if-1');assert.equal(previews(h),1);assert.equal(h.fetches.length,1);assert.match(h.text(),/Review evidence available at stated scope/);
 const sent=JSON.parse(h.fetches[0].init.body);assert.deepEqual(sent.tx,baseTx());assert.doesNotMatch(h.fetches[0].init.body,/dapp\.example/);
 assert.ok(!h.calls.some(m=>/sign|send|eth_/i.test(m)),h.calls.join());
 await h.click('if-1','poa8:tree');assert.match(h.text(),/Frames 1-3 of 3/);await h.click('if-1','poa8:frame:1');assert.match(h.text(),/Frame 1\.1/);assert.equal(previews(h),1,'navigation never refetches');});
test('T8-079 no snap_manageState write of tx data during preview',async()=>{const h=await load({settings:{checks:'ON',pausedAll:false}});await h.tx();await h.click('if-1','poa8:tree');assert.deepEqual(h.writes,[]);});
test('T8-003 T8-005 T8-080 rejected inputs and unsupported chains make zero requests',async()=>{const h=await load();
 for(const [tx,chain,re] of [[baseTx(),'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',/Unsupported chain/],[baseTx({from:'0x123'}),'eip155:1',/Transaction input rejected/],[{sender:'0x'+'1'.repeat(40),callData:'0x',entryPoint:'0x'+'2'.repeat(40)},'eip155:1',/UserOperation, not a raw transaction/]]){const r=await h.tx(tx,chain);assert.match(textOf(r.content),re);assert.match(textOf(r.content),/No preview request was made/);}
 assert.equal(h.fetches.length,0);});
test('T8-010 T8-011 every transport failure is a cannot-verify panel with a manual Retry button',async()=>{
 for(const respond of [()=>({ok:false,status:500,headers:{get:()=>null},text:async()=>'{}'}),()=>{throw TypeError('offline');},()=>({ok:true,status:200,headers:{get:()=>null},text:async()=>'{bad'})]){
  const h=await load({respond});const r=await h.tx();assert.equal(r.id,'if-1');assert.match(h.text(),/Simulation unavailable: cannot verify/);assert.match(h.text(),/No audit coverage is shown/);assert.equal(previews(h),1);assert.match(JSON.stringify(h.ui),/poa8:retry/);}});
test('paused settings make no Task 6 request (settings read first)',async()=>{const h=await load({settings:{checks:'PAUSED',pausedAll:false}});const r=await h.tx();assert.match(textOf(r.content),/Checks paused/);assert.equal(h.fetches.length,0);});
test('flag off: release flow unchanged (analyze path, no Task 6 request, poa8 events ignored)',async()=>{const h=await load({task8:false});await h.tx();assert.equal(previews(h),0);assert.ok(h.fetches.some(f=>f.url.endsWith('/api/proof/analyze')));
 const before=h.calls.length;await h.click('if-1','poa8:tree',{poa8:'x',n:'y',v:1});assert.equal(h.calls.length,before);});
test('T8-081 onInstall dialog discloses unsigned tx egress when the flag is on, not when off',async()=>{const on=await load();await on.handlers.onInstall();assert.match(on.text(),/unsigned fields/);const off=await load({task8:false});await off.handlers.onInstall();assert.doesNotMatch(off.text(),/unsigned fields/);});
test('T8-011 HTTP 4xx (not 429) is a distinct rejected panel without Retry',async()=>{const h=await load({respond:()=>({ok:false,status:422,headers:{get:()=>null},text:async()=>'{}'})});await h.tx();assert.match(h.text(),/Preview service rejected this request/);assert.doesNotMatch(JSON.stringify(h.ui),/poa8:retry/);
 const r=await load({respond:()=>({ok:false,status:429,headers:{get:()=>null},text:async()=>'{}'})});await r.tx();assert.match(r.text(),/Simulation unavailable/);assert.match(JSON.stringify(r.ui),/poa8:retry/);});
test('T8-007 EIP-7702 authorization list is sent unchanged and the summary shows an explicit limitation',async()=>{const auth=[{chainId:'0x1',address:'0x'+'33'.repeat(20),nonce:'0x0',yParity:'0x1',r:'0x'+'1'.repeat(64),s:'0x'+'2'.repeat(64)}];
 const h=await load();await h.tx({...baseTx(),type:'0x4',authorizationList:auth});assert.deepEqual(JSON.parse(h.fetches[0].init.body).tx.authorizationList,auth);assert.match(h.text(),/EIP-7702 authorization present: delegated code is not verified/);});
test('T8-080 ERC-4337 EntryPoint target shows that UserOperation contents are not interpreted',async()=>{const h=await load();await h.tx(baseTx({to:'0x0000000071727De22E5E9d8BAf0edAc6f37da032'}));assert.match(h.text(),/UserOperation contents are not interpreted/);});
test('T8-084 drift 40e58a89: UserOperation without entryPoint shows the UserOperation panel and makes no preview request',async()=>{const h=await load();const r=await h.tx({sender:'0x'+'1'.repeat(40),callData:'0x12345678',from:'0x'+'1'.repeat(40),to:'0x'+'2'.repeat(40)});assert.match(textOf(r.content),/UserOperation, not a raw transaction/);assert.match(textOf(r.content),/No preview request was made/);assert.equal(previews(h),0);assert.doesNotMatch(textOf(r.content),/Review evidence available|Firm-attested/);});
