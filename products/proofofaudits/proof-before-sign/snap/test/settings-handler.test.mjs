import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
const snapDir=fileURLToPath(new URL('..',import.meta.url));
import {DEFAULT_SETTINGS,readSettings,saveSettings} from '../src/settings.mjs';
// Handler-level checks of the built entry point (same vm harness as monitoring-handler.test.mjs). Every fetch is recorded.
const trust=JSON.parse(readFileSync(new URL('../development-trust.json',import.meta.url),'utf8'));
const bundles=new Map();
async function bundle(monitoring){
 if(!bundles.has(monitoring))bundles.set(monitoring,(await build({entryPoints:['src/index.jsx'],plugins:[snapDependencies(snapDir,{monitoring})],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',define:{POA_ENABLE_MONITORING:String(monitoring),POA_MONITORING_URL:JSON.stringify('https://monitor.example.invalid'),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.6.1'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(trust)}})).outputFiles[0].text);
 return bundles.get(monitoring);
}
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
const unavailable=()=>({ok:false,status:503,headers:{get:()=>null},json:async()=>({}),body:null});
// A fresh vm context is a fresh module load (Snap restart); `store` is the persisted snap_manageState.
async function load({monitoring=true,store={value:null},fetchImpl=unavailable}={}){
 const h={calls:[],fetches:[],ui:undefined,n:0,locked:false,failRead:false,store};const module={exports:{}};
 const snap={request:async r=>{h.calls.push(r.method);
  if(r.method==='snap_manageState'){if(r.params.operation==='get'){if(h.failRead)throw Error('synthetic_state_read_failure');return clone(store.value);}store.value=clone(r.params.newState);return null;}
  if(r.method==='snap_createInterface'){h.ui=r.params.ui;return 'interface-'+(++h.n);}
  if(r.method==='snap_updateInterface'){h.ui=r.params.ui;return null;}
  if(r.method==='snap_getClientStatus')return {locked:h.locked,active:true};
  throw Error('unexpected method '+r.method);}};
 const fetch=async(url,options={})=>{h.fetches.push({url:String(url),method:options.method??'GET'});return fetchImpl(url,options);};
 const context=vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,crypto:globalThis.crypto,fetch,snap});
 vm.runInContext(await bundle(monitoring),context,{timeout:5000});h.handlers=module.exports;
 h.text=()=>JSON.stringify(h.ui);
 h.home=async()=>{const {id}=await h.handlers.onHomePage();return id;};
 h.click=(id,name,context)=>h.handlers.onUserInput({id,event:{type:'ButtonClickEvent',name},context});
 h.cron=async()=>clone(await h.handlers.onCronjob({request:{method:"poa_pollAlerts"}}));
 return h;
}
const tx={from:'0x0000000000000000000000000000000000000001',to:'0x000000000000000000000000000000000000dead',data:'0x',value:'0x0'};
const check=(h,chainId='eip155:1')=>h.handlers.onTransaction({transaction:tx,chainId,transactionOrigin:'https://app.example.invalid'});
const analyses=h=>h.fetches.filter(f=>f.url==='https://runtime.example.invalid/api/proof/analyze'&&f.method==='POST').length;
const noVerdict=screen=>{assert.match(screen,/No verdict is shown/);assert.doesNotMatch(screen,/Proof verified|Current review coverage confirmed|PARTIAL ·|CHANGED ·|LIVE ANALYSIS ·/);};
const paused=result=>{const s=JSON.stringify(result);assert.match(s,/Checks paused/);assert.match(s,/Nothing was sent/);};
const settingsOf=store=>store.value?.settings;
const preferences=(enabled=true)=>({schemaVersion:'poa.wallet-monitoring.v1',enabled,capability:'a'.repeat(64),cursor:'0',watches:[{chainId:'1',address:'0x'+'b'.repeat(40)}],delivered:[],history:[],lastPollAt:0});
// Shape-valid stale transaction interface context; the render after feedback is not under test here.
const staleContext={view:{check:{checkId:'12345678-1234-4234-8234-123456789012',verdict:{state:'POA_UNVERIFIED'},transaction:{functionClass:'other'}},nodes:[]},path:'/proof/transaction/12345678-1234-4234-8234-123456789012',expiresAt:Date.now()+600000,feedback:null};

test('settings defaults: checks ON, alerts OFF, not paused; invalid or missing settings fall back to defaults',async()=>{
 assert.deepEqual({...DEFAULT_SETTINGS},{schemaVersion:'poa.settings.v1',checks:'ON',alerts:'OFF',pausedAll:false});
 for(const state of [null,undefined,{},{settings:null},{settings:{schemaVersion:'poa.settings.v1',checks:'OFF',alerts:'OFF',pausedAll:false}},{settings:{schemaVersion:'other',checks:'PAUSED',alerts:'OFF',pausedAll:false}},{settings:{schemaVersion:'poa.settings.v1',checks:'PAUSED',alerts:'OFF',pausedAll:'yes'}}])assert.deepEqual(readSettings(state),{...DEFAULT_SETTINGS});
 const store={value:{lastCheck:{verdict:'POA_UNVERIFIED'}}},request=async r=>{if(r.params.operation==='get')return clone(store.value);store.value=clone(r.params.newState);};
 await assert.rejects(saveSettings(request,{checks:'OFF'}),/SETTINGS_INVALID/);assert.equal(store.value.settings,undefined);
 assert.deepEqual(await saveSettings(request,{checks:'PAUSED',extra:'ignored'}),{schemaVersion:'poa.settings.v1',checks:'PAUSED',alerts:'OFF',pausedAll:false});assert.deepEqual(store.value,{lastCheck:{verdict:'POA_UNVERIFIED'},settings:{schemaVersion:'poa.settings.v1',checks:'PAUSED',alerts:'OFF',pausedAll:false}});
});

test('(a) default ON on Ethereum mainnet sends exactly one analysis request and shows an honest UNKNOWN on HTTP 503',async()=>{
 const h=await load();const result=await check(h);
 assert.equal(h.fetches.length,1);assert.equal(analyses(h),1);noVerdict(JSON.stringify(result));assert.match(JSON.stringify(result),/PoA unavailable — could not check/);
});

test('(b)(c)(d) PAUSED shows the paused notice and makes no requests, survives a restart, and resume restores one request',async()=>{
 const store={value:null};let h=await load({store});const id=await h.home();assert.equal(h.fetches.length,1,'home page config check while ON');assert.match(h.text(),/Transaction checks: ON/);
 await h.click(id,'poa-settings-checks');assert.deepEqual(settingsOf(store),{schemaVersion:'poa.settings.v1',checks:'PAUSED',alerts:'OFF',pausedAll:false});assert.match(h.text(),/Transaction checks: PAUSED/);assert.match(h.text(),/Resume transaction checks/);assert.match(h.text(),/not contacted while paused/);assert.equal(h.fetches.length,1,'re-render while paused makes no request');
 paused(await check(h));assert.equal(h.fetches.length,1);
 await h.home();assert.equal(h.fetches.length,1);assert.match(h.text(),/Runtime: not contacted while paused/);
 // (d) restart: a fresh module load reads the persisted PAUSED setting.
 h=await load({store});paused(await check(h));await h.home();assert.equal(h.fetches.length,0);assert.match(h.text(),/Transaction checks: PAUSED/);
 // (c) resume
 const id2=await h.home();await h.click(id2,'poa-settings-checks');assert.equal(settingsOf(store).checks,'ON');const before=h.fetches.length;
 noVerdict(JSON.stringify(await check(h)));assert.equal(analyses(h),1);assert.equal(h.fetches.length,before+1);
});

test('(e) locked wallet cron returns LOCKED without reading encrypted state or fetching, even with alerts ON',async()=>{
 const store={value:{settings:{schemaVersion:'poa.settings.v1',checks:'ON',alerts:'ON',pausedAll:false},monitoring:preferences()}};const h=await load({store});h.locked=true;
 assert.deepEqual(await h.cron(),{notified:0,status:'LOCKED'});assert.deepEqual(h.calls,['snap_getClientStatus']);assert.equal(h.fetches.length,0);
});

test('(f) offline transaction check shows a friendly UNKNOWN failure and no verdict',async()=>{
 const h=await load({fetchImpl:()=>{throw new TypeError('Failed to fetch');}});const screen=JSON.stringify(await check(h));
 assert.equal(analyses(h),1);noVerdict(screen);assert.match(screen,/PoA unavailable — could not check/);assert.match(screen,/network error/);
});

test('(g) non-mainnet and malformed chains make zero requests and show the chain-not-covered notice',async()=>{
 const h=await load();
 for(const chainId of ['eip155:137','eip155:31337','eip155:01','eip155:1 ','eip155:','solana:1',undefined,1]){const screen=JSON.stringify(await h.handlers.onTransaction({transaction:tx,chainId}));assert.match(screen,/Chain not yet covered/,String(chainId));assert.match(screen,/No PoA request was made\./,String(chainId));assert.doesNotMatch(screen,/UNKNOWN · No verdict|Proof verified/);}
 assert.equal(h.fetches.length,0);
});

test('(h) pause all blocks transaction, home, cron, monitor and feedback requests until Resume POA',async()=>{
 const store={value:{settings:{schemaVersion:'poa.settings.v1',checks:'ON',alerts:'ON',pausedAll:false},monitoring:preferences()}};const h=await load({store,fetchImpl:()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>({}),body:null})});
 const id=await h.home();assert.match(h.text(),/poa-settings-pause-all/);assert.match(h.text(),/Watch contracts/);h.fetches.length=0;
 await h.click(id,'poa-settings-pause-all');assert.equal(settingsOf(store).pausedAll,true);assert.equal(settingsOf(store).alerts,'ON');assert.match(h.text(),/POA is paused\. No POA requests are made\./);assert.match(h.text(),/poa-settings-resume/);assert.doesNotMatch(h.text(),/poa-settings-checks|poa-monitor-poll|poa-monitor-watch-last/);
 paused(await check(h));
 h.calls.length=0;assert.deepEqual(await h.cron(),{notified:0,status:'PAUSED'});assert.deepEqual(h.calls,['snap_getClientStatus','snap_manageState'],'only the local lock check and settings read');
 await h.home();assert.match(h.text(),/Runtime: not contacted while paused/);
 for(const name of ['poa-monitor-poll','poa-monitor-watch-last','poa-monitor-disable'])await h.click(id,name);assert.match(h.text(),/No POA request was made/);
 await h.click('stale-tx','poa-feedback-up',staleContext).catch(()=>{});
 await h.click(id,'poa-settings-checks');assert.equal(settingsOf(store).checks,'ON','stale buttons cannot change checks while paused');
 assert.equal(h.fetches.length,0);assert.equal(store.value.monitoring.enabled,true);
 await h.click(id,'poa-settings-resume');assert.equal(settingsOf(store).pausedAll,false);assert.match(h.text(),/Transaction checks: ON/);
 // Control: the same stale feedback button does send once POA is active, so the zero above is the pause gate.
 await h.click('stale-tx','poa-feedback-up',staleContext).catch(()=>{});assert.deepEqual(h.fetches.filter(f=>f.url.endsWith('/api/proof/feedback')).length,1);
});

test('(i) alerts default OFF: cron and monitor buttons make no requests; ON is local consent; OFF opts out once',async()=>{
 const store={value:null};const h=await load({store,fetchImpl:()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>({}),body:null})});
 assert.deepEqual(await h.cron(),{notified:0,status:'ALERTS_OFF'});
 const id=await h.home();h.fetches.length=0;assert.match(h.text(),/Change alerts: OFF/);assert.doesNotMatch(h.text(),/poa-monitor-poll|Watch contracts/);
 await h.click(id,'poa-monitor-poll');await h.click(id,'poa-monitor-watch-last');assert.equal(h.fetches.length,0);
 await h.click(id,'poa-settings-alerts');assert.equal(settingsOf(store).alerts,'ON');assert.equal(h.fetches.length,0,'turning alerts ON makes no request');assert.match(h.text(),/Change alerts: ON/);assert.match(h.text(),/Watch contracts/);
 assert.deepEqual(await h.cron(),{notified:0},'no watch preferences yet: nothing to poll');assert.equal(h.fetches.length,0);
 store.value={...store.value,monitoring:preferences()};
 await h.click(id,'poa-settings-alerts');assert.equal(settingsOf(store).alerts,'OFF');
 assert.deepEqual(h.fetches,[{url:'https://monitor.example.invalid/api/poa/wallet/disable',method:'POST'}]);assert.equal(store.value.monitoring.enabled,false);
 assert.deepEqual(await h.cron(),{notified:0,status:'ALERTS_OFF'});assert.equal(h.fetches.length,1);
});

test('(j) monitoring compiled out: alerts unavailable, no alerts toggle, stored ON is forced OFF',async()=>{
 const store={value:{settings:{schemaVersion:'poa.settings.v1',checks:'ON',alerts:'ON',pausedAll:false}}};const h=await load({monitoring:false,store});
 const id=await h.home();assert.match(h.text(),/Change alerts: unavailable in this build/);assert.doesNotMatch(h.text(),/poa-settings-alerts|Watch contracts|poa-monitor-/);
 await h.click(id,'poa-settings-alerts');assert.match(h.text(),/unavailable in this build/);assert.equal(settingsOf(store).alerts,'ON','refused toggle does not write');assert.equal(await h.cron(),undefined);
 assert.equal(h.fetches.filter(f=>f.url.includes('monitor')).length,0);
});

test('(k) settings writes preserve runtimeEpochs, lastCheck and monitoring',async()=>{
 const existing={runtimeEpochs:{'poa-local-development-v1':{schemaVersion:2,epoch:4,maxSeenEvidenceEpoch:4,root:'c'.repeat(64),acceptedRootByEpoch:{4:'c'.repeat(64)}}},lastCheck:{protocol:'Example',verdict:'POA_UNVERIFIED',at:'2026-10-17T00:00:00.000Z'},monitoring:preferences(false)};
 const store={value:clone(existing)};const h=await load({store});const id=await h.home();
 for(const name of ['poa-settings-checks','poa-settings-pause-all','poa-settings-resume','poa-settings-alerts','poa-settings-checks']){await h.click(id,name);const {settings,...rest}=store.value;assert.deepEqual(rest,existing);assert.equal(settings.schemaVersion,'poa.settings.v1');}
 assert.deepEqual(settingsOf(store),{schemaVersion:'poa.settings.v1',checks:'ON',alerts:'ON',pausedAll:false});
});

test('(l) unreadable state fails closed: no analysis, config, cron or feedback request',async()=>{
 const h=await load();h.failRead=true;
 const screen=JSON.stringify(await check(h));assert.match(screen,/POA settings unavailable/);assert.match(screen,/No POA analysis was performed/);assert.doesNotMatch(screen,/Proof verified|UNKNOWN · No verdict/);
 const id=await h.home();assert.match(h.text(),/POA settings unavailable\. No POA requests were made\./);assert.match(h.text(),/Runtime: not contacted · settings unavailable/);
 assert.deepEqual(await h.cron(),{notified:0,status:'SETTINGS_UNAVAILABLE'});
 await h.click('stale-tx','poa-feedback-up',staleContext).catch(()=>{});await h.click(id,'poa-monitor-poll');await h.click(id,'poa-settings-checks');
 assert.equal(h.fetches.length,0);
});
