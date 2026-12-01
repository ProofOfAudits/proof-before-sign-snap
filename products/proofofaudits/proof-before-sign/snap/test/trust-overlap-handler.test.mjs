import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
import {verifyRuntimeProof,verifyRuntimeObservation} from '../src/runtime-proof.mjs';
const snapDir=fileURLToPath(new URL('..',import.meta.url));
// Offline handler-level replay of two REAL production-key responses through the built onTransaction with the 0.7.0
// v2+v3 overlap trust (snap/trust/production-ethereum-v2v3.json, same key poa-google-runtime-v1):
//  - v3: docs/release/0.7.0/evidence/launch/mainnet-launch-usdc-transfer.json (0.7.0 runtime, poa_policy_v3)
//  - v2: docs/release/0.6.1/evidence/mainnet-usdc-transfer.json (platform API, poa_policy_v2)
// Clock and nonce are fixed to the recorded values so the real signature, binding and expiry checks run unchanged.
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const overlap=read('../trust/production-ethereum-v2v3.json'),v2Only=read('../trust/production-ethereum-v2.json');
const v3=read('../../docs/release/0.7.0/evidence/launch/mainnet-launch-usdc-transfer.json'),v2=read('../../docs/release/0.6.1/evidence/mainnet-usdc-transfer.json');
const payloadOf=r=>JSON.parse(Buffer.from(r.response.body.runtimeProof.payload,'base64'));
const issued=r=>Date.parse(payloadOf(r).issuedAt)+1000,expires=r=>Date.parse(payloadOf(r).expiresAt)+1000;
const bundle=trust=>build({entryPoints:['src/index.jsx'],plugins:[snapDependencies(snapDir)],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',define:{POA_ENABLE_MONITORING:'false',POA_MONITORING_URL:JSON.stringify(''),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.7.0'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(trust)}}).then(r=>r.outputFiles[0].text);
const overlapBundle=await bundle(overlap),v2OnlyBundle=await bundle(v2Only);
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
async function replay(record,{code=overlapBundle,now=issued(record),body=record.response.body}={}){
 const nonceBytes=Uint8Array.from(Buffer.from(record.request.headers['x-poa-nonce'].replaceAll('-',''),'hex'));let nonceUsed=false;
 const fixedCrypto={getRandomValues:a=>{if(!nonceUsed&&a.length===16){nonceUsed=true;a.set(nonceBytes);return a;}return globalThis.crypto.getRandomValues(a);},subtle:globalThis.crypto.subtle};
 class FixedDate extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
 const h={fetches:[],store:{value:null},ui:undefined};const module={exports:{}};
 const snap={request:async r=>{if(r.method==='snap_manageState'){if(r.params.operation==='get')return clone(h.store.value);h.store.value=clone(r.params.newState);return null;}
  if(r.method==='snap_createInterface'||r.method==='snap_updateInterface'){h.ui=r.params.ui;h.context=clone(r.params.context);return r.method==='snap_createInterface'?'interface-1':null;}throw Error('unexpected method '+r.method);}};
 const fetch=async(url,options={})=>{h.fetches.push({url:String(url),headers:options.headers,body:options.body});return {ok:true,status:200,headers:{get:()=>null},json:async()=>clone(body)};};
 vm.runInContext(code,vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,crypto:fixedCrypto,Date:FixedDate,fetch,snap}),{timeout:5000});
 const tx={from:record.request.body.from,to:record.request.body.to,data:record.request.body.data,value:'0x0'};
 const result=await module.exports.onTransaction({transaction:tx,chainId:'eip155:1',transactionOrigin:'https://app.example.invalid'});
 h.click=async name=>{await module.exports.onUserInput({id:'interface-1',event:{type:'ButtonClickEvent',name},context:h.context});return JSON.stringify(h.ui);};
 return Object.assign(h,{screen:JSON.stringify(h.ui??result)});
}
const tamper=record=>{const env=record.response.body.runtimeProof;return {...record.response.body,runtimeProof:{...env,payload:Buffer.from(Buffer.from(env.payload,'base64').toString().replace('"UNKNOWN"','"VERIFIED"')).toString('base64')}};};
test('fixtures are real production-key responses in both policy versions',()=>{
 assert.equal(payloadOf(v3).policyVersion,'poa_policy_v3');assert.equal(payloadOf(v2).policyVersion,'poa_policy_v2');
 for(const r of [v3,v2])assert.deepEqual(r.response.body.runtimeProof.signatures.map(s=>s.keyid),['poa-google-runtime-v1']);
 assert.deepEqual(payloadOf(v3).proof.runtimeSigningKeys,[{keyId:'poa-google-runtime-v1',kmsKeyVersion:overlap.keys[0].kmsKeyVersion}]);
});
test('verifier: the production v3 proof authenticates under the overlap trust and is a read-only UNKNOWN observation',()=>{
 const env=v3.response.body.runtimeProof,tx=v3.request.body,nonce=v3.request.headers['x-poa-nonce'],at=issued(v3);
 // OBSERVED (not STANDARD) assurance never becomes a strongest/VERIFIED wallet result.
 assert.throws(()=>verifyRuntimeProof(env,tx,nonce,overlap,at),/minimum_observation_assurance_failed/);
 assert.equal(verifyRuntimeObservation(env,tx,nonce,overlap,at).proof.state,'UNKNOWN');
 assert.throws(()=>verifyRuntimeObservation(env,tx,nonce,v2Only,at),/invalid_runtime_metadata/,'v2-only trust still rejects v3');
 const otherKms=clone(overlap);otherKms.keys[0].kmsKeyVersion=otherKms.keys[0].kmsKeyVersion.replace(/1$/,'2');
 assert.throws(()=>verifyRuntimeObservation(env,tx,nonce,otherKms,at),/runtime_key_version_binding_failed/);
 const otherKey=clone(overlap);otherKey.keys[0].publicKeyHex='a'.repeat(64);
 assert.throws(()=>verifyRuntimeObservation(env,tx,nonce,otherKey,at));
 assert.throws(()=>verifyRuntimeObservation(env,tx,nonce,overlap,expires(v3)));
 assert.throws(()=>verifyRuntimeObservation(env,tx,'00000000-0000-4000-8000-000000000000',overlap,at));
 assert.throws(()=>verifyRuntimeObservation(tamper(v3).runtimeProof,tx,nonce,overlap,at));
});
test('verifier: the production v2 proof still verifies under the overlap trust',()=>{
 const env=v2.response.body.runtimeProof,tx=v2.request.body,nonce=v2.request.headers['x-poa-nonce'],at=issued(v2);
 assert.equal(verifyRuntimeProof(env,tx,nonce,overlap,at).policyVersion,'poa_policy_v2');
 assert.throws(()=>verifyRuntimeProof(env,tx,nonce,overlap,expires(v2)));
 assert.throws(()=>verifyRuntimeProof(tamper(v2).runtimeProof,tx,nonce,overlap,at));
});
test('handler: the v3 proof is authenticated and shows chain, contract and the observed call tree, never COVERED',async()=>{
 const h=await replay(v3);
 assert.equal(h.fetches.length,1);assert.equal(h.fetches[0].headers['x-poa-snap-version'],'0.7.0');
 assert.doesNotMatch(h.screen,/could not be authenticated/);
 assert.match(h.screen,/The server signature and this transaction match/);
 assert.match(h.screen,/Chain 1 · 0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48/);
 assert.match(h.screen,/"label":"Unknown calls","children":\{[^}]*"children":"2"/,'unknown review evidence stays UNKNOWN');
 assert.match(h.screen,/"label":"Identified call instances"/);
 assert.doesNotMatch(h.screen,/Current review coverage confirmed|"COVERED"/);
 const calls=await h.click('poa-observation-section-calls');
 assert.match(calls,/0x43506849d7c04f9138d1a2050bbf3a0c054402dd/i,'implementation behind the FiatToken proxy is shown');
 assert.match(calls,/DELEGATECALL/i);
 assert.doesNotMatch(calls,/Observation could not be verified|expired or unavailable/);
});
test('handler: the same v3 proof is rejected by a v2-only build, after expiry and when tampered',async()=>{
 for(const h of [await replay(v3,{code:v2OnlyBundle}),await replay(v3,{now:expires(v3)}),await replay(v3,{body:tamper(v3)})]){
  assert.match(h.screen,/POA proof could not be authenticated/);assert.doesNotMatch(h.screen,/The server signature and this transaction match/);assert.doesNotMatch(h.screen,/Current review coverage confirmed/);assert.equal(h.store.value?.runtimeEpochs,undefined);
 }
});
test('handler: the v2 proof still verifies with the overlap build',async()=>{
 const h=await replay(v2);
 assert.ok(h.store.value?.runtimeEpochs?.[overlap.trustDomain],'v2 epoch persisted');assert.doesNotMatch(h.screen,/could not be authenticated/);
 assert.match(h.screen,/"label":"Contract"[^\]]*0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48/);
});
