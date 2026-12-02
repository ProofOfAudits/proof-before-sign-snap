import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
import {developmentTrust,developmentSignedContent} from './dev-runtime-signer.mjs';
import {AAVE_RECORD as record,FIRM_A,FIRM_B,syntheticCallEvidence} from './call-evidence-fixture.mjs';
const snapDir=fileURLToPath(new URL('..',import.meta.url));
// Handler-level replay through the built onTransaction (vm bundle, fixed clock and nonce, no network):
//  (a) OLD FORMAT: the recorded production response for aave-v3-supply-usdc with its real production signature
//      (trust/production-ethereum-v2v3.json). It carries no proof.callEvidence.
//  (b) NEW FORMAT: the same signed content plus a SYNTHETIC test callEvidence, re-signed with the PUBLIC development
//      key bound to a chain-1 v2+v3 test trust with a fake KMS key-version string. Not a production key or trust.
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const production=read('../trust/production-ethereum-v2v3.json');
const TEST_KMS='projects/poa-local-test/locations/global/keyRings/poa-local/cryptoKeys/runtime/cryptoKeyVersions/1';
const testTrust={...developmentTrust,policyVersions:['poa_policy_v2','poa_policy_v3'],keys:developmentTrust.keys.map(k=>({...k,chains:['1'],kmsKeyVersion:TEST_KMS}))};
const NEW_HEADER='poa-runtime-v1+content-commitment-v1+firm-release-v1+call-evidence-v1',OLD_HEADER='poa-runtime-v1+content-commitment-v1+firm-release-v1';
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
const content=JSON.parse(Buffer.from(record.body.runtimeProof.content,'base64').toString('utf8'));
const now=Date.parse(content.issuedAt)+1000;
const newFormatBody=(()=>{const payload=clone(content);payload.proof.callEvidence=syntheticCallEvidence(payload.proof);payload.proof.runtimeSigningKeys=[{keyId:testTrust.keys[0].id,kmsKeyVersion:TEST_KMS}];
 const body=clone(record.body);body.callEvidence=payload.proof.callEvidence;body.runtimeSigningKeys=payload.proof.runtimeSigningKeys;body.runtimeProof=developmentSignedContent(payload);return body;})();
const bundle=trust=>build({entryPoints:['src/index.jsx'],plugins:[snapDependencies(snapDir)],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',define:{POA_ENABLE_MONITORING:'false',POA_MONITORING_URL:JSON.stringify(''),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.10.0'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(trust)}}).then(r=>r.outputFiles[0].text);
const productionBundle=await bundle(production),testBundle=await bundle(testTrust);
const bytesOf=nonce=>Uint8Array.from(Buffer.from(nonce.replaceAll('-',''),'hex'));
const ok=body=>()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>clone(body)});
async function replay({code,responses,nonces=[record.request.nonce]}){
 const queue=nonces.map(bytesOf);
 const fixedCrypto={getRandomValues:a=>{if(queue.length&&a.length===16){a.set(queue.shift());return a;}return globalThis.crypto.getRandomValues(a);},subtle:globalThis.crypto.subtle};
 class FixedDate extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
 const h={fetches:[],store:{value:null},ui:undefined};const module={exports:{}};
 const snap={request:async r=>{if(r.method==='snap_manageState'){if(r.params.operation==='get')return clone(h.store.value);h.store.value=clone(r.params.newState);return null;}
  if(r.method==='snap_createInterface'||r.method==='snap_updateInterface'){h.ui=r.params.ui;h.context=clone(r.params.context);return r.method==='snap_createInterface'?'interface-1':null;}throw Error('unexpected method '+r.method);}};
 const fetch=async(url,options={})=>{h.fetches.push({url:String(url),headers:options.headers,body:options.body});const next=responses[Math.min(h.fetches.length-1,responses.length-1)];return next();};
 vm.runInContext(code,vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,crypto:fixedCrypto,Date:FixedDate,fetch,snap}),{timeout:5000});
 const p=record.request.payload,tx={from:p.from,to:p.to,data:p.data,value:'0x0'};
 const result=await module.exports.onTransaction({transaction:tx,chainId:'eip155:1',transactionOrigin:'https://app.example.invalid'});
 h.click=async name=>{await module.exports.onUserInput({id:'interface-1',event:{type:'ButtonClickEvent',name},context:h.context});return JSON.stringify(h.ui);};
 return Object.assign(h,{screen:JSON.stringify(h.ui??result)});
}
const UNAVAILABLE='Audit evidence by call is unavailable for this response. Treat every call as Not checked.';
const rowValue=(screen,label)=>new RegExp('"label":"'+label.replace(/[()]/g,'\\$&')+'","children":\\{[^}]*"children":"([^"]*)"').exec(screen)?.[1];
test('fixture: the recorded response is production-signed content with no callEvidence',()=>{
 assert.equal(record.verification.ok,true);assert.deepEqual(record.body.runtimeProof.signatures.map(s=>s.keyid),['poa-google-runtime-v1']);
 assert.equal(content.proof.callEvidence,undefined);assert.equal(content.proof.traceFrames.length,14);
});
test('(a) old format with the real production signature: panel renders with the unavailable sentence and no counts',async()=>{
 const h=await replay({code:productionBundle,responses:[ok(record.body)]});
 assert.equal(h.fetches.length,1);assert.equal(h.fetches[0].headers['x-poa-runtime-schema'],NEW_HEADER);assert.equal(h.fetches[0].headers['x-poa-nonce'],record.request.nonce);
 assert.doesNotMatch(h.screen,/could not be authenticated/);assert.match(h.screen,/The server signature and this transaction match/);
 assert.match(h.screen,/Audit evidence by call/);assert.ok(h.screen.includes(UNAVAILABLE));assert.ok(h.screen.includes('This response carries no per-call audit evidence.'));
 assert.doesNotMatch(h.screen,/"label":"Calls checked"/);
 const audit=await h.click('poa-observation-section-audit');assert.doesNotMatch(audit,/Audited, same code ·|Audit found, code not confirmed ·|In audit scope ·/);
});
test('(b) new format, dev-key signed: counts, reviewers and per-call rows with status and firm',async()=>{
 const h=await replay({code:testBundle,responses:[ok(newFormatBody)]});
 assert.equal(h.fetches.length,1);assert.equal(h.fetches[0].headers['x-poa-runtime-schema'],NEW_HEADER);
 assert.doesNotMatch(h.screen,/could not be authenticated/);assert.ok(!h.screen.includes(UNAVAILABLE));
 assert.equal(rowValue(h.screen,'Calls checked'),'14');assert.equal(rowValue(h.screen,'Audited, same code'),'1');assert.equal(rowValue(h.screen,'Audit found, code not confirmed'),'5');
 assert.equal(rowValue(h.screen,'Audited earlier version, code changed'),'0');assert.equal(rowValue(h.screen,'No report found yet'),'4');assert.equal(rowValue(h.screen,'Not checked'),'4');
 assert.ok(h.screen.includes('1 of 14 calls audited, same code'));
 for(const old of ['In audit scope','No audit found','was not compared','unaudited'])assert.ok(!h.screen.includes(old),old);assert.equal(rowValue(h.screen,'Firms named across calls'),FIRM_A+', '+FIRM_B);
 assert.ok(h.screen.includes('is in its row under Audit evidence by call.'),'second sentence is not cut by safeText');
 assert.match(h.screen,/None of these is a Proof of Audits release \(0 of 2 independent human reviewers\)/);
 assert.ok(h.screen.includes('Only \\"Audited, same code\\" means a public report credits the file'));
 assert.match(h.screen,/\? NOT VERIFIED/,'the verdict is unchanged');
 const audit=await h.click('poa-observation-section-audit');
 assert.ok(audit.includes('Call 1 · InitializableImmutableAdminUpgradeabilityProxy'),'call 1 row');assert.ok(audit.includes('? Audit found, code not confirmed · '+FIRM_A));
 assert.ok(audit.includes('↳ Call 2 · PoolInstance · supply'));assert.ok(audit.includes('✓ Audited, same code · '+FIRM_B+', '+FIRM_A));
 assert.ok(audit.includes('⊘ No report found yet · No firm'));assert.match(audit,/audit · page 1 of 4/);
 assert.doesNotMatch(audit,/"color":"success"/);
 const next=await h.click('poa-observation-next');assert.ok(next.includes('○ Not checked · No firm'));assert.match(next,/audit · page 2 of 4/);
});
test('(c) a 406 answer gets exactly one retry with the 0.10.0 header and a fresh nonce',async()=>{
 const first='11111111-1111-4111-8111-111111111111';
 const h=await replay({code:testBundle,responses:[()=>({ok:false,status:406,headers:{get:()=>null},json:async()=>({})}),ok(newFormatBody)],nonces:[first,record.request.nonce]});
 assert.equal(h.fetches.length,2);assert.equal(h.fetches[0].headers['x-poa-runtime-schema'],NEW_HEADER);assert.equal(h.fetches[1].headers['x-poa-runtime-schema'],OLD_HEADER);
 assert.equal(h.fetches[0].headers['x-poa-nonce'],first);assert.equal(h.fetches[1].headers['x-poa-nonce'],record.request.nonce);
 assert.doesNotMatch(h.screen,/could not be authenticated/);assert.match(h.screen,/The server signature and this transaction match/);
 const twice=await replay({code:testBundle,responses:[()=>({ok:false,status:406,headers:{get:()=>null},json:async()=>({})})],nonces:[first,record.request.nonce]});
 assert.equal(twice.fetches.length,2,'never a second retry');assert.match(twice.screen,/request rejected \(406\)/);
});
test('(d) a tampered signature shows the failure panel and never the breakdown',async()=>{
 const env=newFormatBody.runtimeProof,sig=Buffer.from(env.signatures[0].sig,'base64');sig[0]^=1;
 const body={...newFormatBody,runtimeProof:{...env,signatures:[{...env.signatures[0],sig:sig.toString('base64')}]}};
 const h=await replay({code:testBundle,responses:[ok(body)]});
 assert.match(h.screen,/POA proof could not be authenticated/);assert.doesNotMatch(h.screen,/Audit evidence by call|"label":"Calls checked"/);
});
