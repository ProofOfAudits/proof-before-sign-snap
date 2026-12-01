import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';
import {fileURLToPath} from 'node:url';import {dirname,resolve} from 'node:path';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
import {developmentSignedProof,developmentTrustFor,readProofFixture,syntheticFullyCovered,syntheticTruncated} from './dev-runtime-signer.mjs';
const snapDir=fileURLToPath(new URL('..',import.meta.url));
// Handler-level replay of the recorded real mainnet Aave V3 borrow (33 frames) through the built onTransaction
// and onUserInput. The proof is signed at request time with the PUBLIC development key, re-scoped to chain 1
// in this test bundle only; the shipped verifier, validateProof and epoch finalization run unchanged.
// A spy wraps the shared aggregation modules so the test can prove they never run before verification.
const fixture=readProofFixture('aave-v3-pool-borrow');
const reviewSpy={name:'review-spy',setup(b){
 b.onResolve({filter:/(wallet-review-view|review-coverage)\.mjs$/},args=>args.namespace==='review-spy'?undefined:{path:resolve(args.resolveDir,args.path),namespace:'review-spy'});
 b.onLoad({filter:/.*/,namespace:'review-spy'},args=>{const name=args.path.endsWith('wallet-review-view.mjs')?'walletReviewModel':'reviewCoverage';
  return {contents:`import * as real from ${JSON.stringify(args.path)};export * from ${JSON.stringify(args.path)};export function ${name}(...a){(globalThis.__reviewSpy??=[]).push(${JSON.stringify(name)});return real.${name}(...a);}`,resolveDir:dirname(args.path),loader:'js'};});
}};
const bundleWith=async extra=>(await build({entryPoints:['src/index.jsx'],absWorkingDir:snapDir,plugins:[reviewSpy,snapDependencies(snapDir)],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',
 define:{POA_ENABLE_MONITORING:'false',POA_MONITORING_URL:JSON.stringify(''),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.6.1'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(developmentTrustFor('1')),...extra}})).outputFiles[0].text;
// The Explorer analysis link is opt-in (the website route ships with the Explorer); the main bundle enables it.
const bundle=await bundleWith({POA_EXPLORER_ANALYSIS_LINK:'true'}),bundleWithoutLink=await bundleWith({});
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
const tx={from:fixture.proof.transaction.from,to:fixture.proof.transaction.to,data:fixture.proof.transaction.data,value:'0x0'};
async function load({proof=fixture.proof,store={value:null},tamper=false,code=bundle,respond,beforeState}={}){
 const h={fetches:[],ui:undefined,context:undefined,store};const module={exports:{}};
 const snap={request:async r=>{
  if(r.method==='snap_manageState'){await beforeState?.(r.params.operation);if(r.params.operation==='get')return clone(store.value);store.value=clone(r.params.newState);return null;}
  if(r.method==='snap_createInterface'||r.method==='snap_updateInterface'){h.ui=r.params.ui;h.context=clone(r.params.context);return r.method==='snap_createInterface'?'interface-1':null;}
  throw Error('unexpected method '+r.method);}};
 const fetch=async(url,options={})=>{h.fetches.push({url:String(url),method:options.method??'GET'});if(respond)return respond(options);const nonce=options.headers?.['x-poa-nonce'];
  const body=developmentSignedProof(proof,{nonce,analysisId:'0f8b1a52-5c4e-4c1d-9a51-6b7f4b1f2c3d'});
  if(tamper)body.runtimeProof={...body.runtimeProof,payload:Buffer.from(Buffer.from(body.runtimeProof.payload,'base64').toString().replace('"LIVE_ANALYSIS"','"VERIFIED"')).toString('base64')};
  return {ok:true,status:200,headers:{get:()=>null},json:async()=>clone(body)};};
 const context=vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,crypto:globalThis.crypto,fetch,snap});
 vm.runInContext(code,context,{timeout:5000});
 h.spy=()=>context.__reviewSpy??[];h.text=()=>JSON.stringify(h.ui);
 h.check=async()=>{h.result=await module.exports.onTransaction({transaction:tx,chainId:'eip155:1',transactionOrigin:'https://app.example.invalid'});return h;};
 h.click=async name=>{await module.exports.onUserInput({id:'interface-1',event:{type:'ButtonClickEvent',name},context:h.context});return h;};
 return h;
}
const frameNumbers=screen=>[...screen.matchAll(/"#([0-9]+) · /g)].map(m=>Number(m[1]));
test('verified recorded mainnet proof: verdict, reason, counts and checked block come first',async()=>{
 const h=await (await load()).check();
 const s=h.text();
 assert.equal(h.fetches.length,1);assert.doesNotMatch(s,/could not be authenticated/);
 assert.ok(h.spy().includes('walletReviewModel'),'aggregation ran on the verified proof');
 const verdict=s.indexOf('Review coverage · this exact transaction'),first=s.indexOf('"UNKNOWN"'),counts=s.indexOf('"label":"Observed call frames"'),block=s.indexOf('Checked block 26217404'),legacy=s.indexOf('"label":"Execution coverage"');
 assert.ok(verdict>0&&first>verdict&&counts>first&&block>counts,'verdict, then counts, then checked block');
 assert.ok(legacy>block,'the existing check summary stays reachable below the review panel');
 assert.match(s,/Review coverage is not established for the assessed components\./);
 assert.match(s,/Why: InitializableImmutableAdminUpgradeabilityProxy\.borrow\(address,uint256,uint256,uint16,address\)/);
 for(const [label,value] of [['Observed call frames','33'],['Assessed components','32'],['Reviewed','0'],['Changed since review','0'],['Excluded from review','0'],['Coverage unknown','32'],['Unresolved','0']])
  assert.match(s,new RegExp('"label":"'+label+'","children":\\{[^}]*"children":"'+value+'"'));
 assert.match(s,/Evidence issued [0-9]+ s ago/);
 assert.match(s,/https:\/\/passport\.example\.invalid\/explorer\/analysis\/0f8b1a52-5c4e-4c1d-9a51-6b7f4b1f2c3d/);
 assert.doesNotMatch(s,/FULLY REVIEW-COVERED/);
});
test('transaction insight returns while the optional last-check storage read is pending',async()=>{
 let reads=0, unblock;
 const pending=new Promise(resolve=>{unblock=resolve;});
 const h=await load({beforeState:operation=>operation==='get'&&++reads===4?pending:undefined});
 let timer;
 try{
  await Promise.race([h.check(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('insight blocked on home summary')),2000);})]);
  assert.equal(h.result.id,'interface-1');
  assert.equal(reads,4,'epoch persistence completed before the optional read started');
  assert.equal(h.store.value.lastCheck,undefined);
 }finally{clearTimeout(timer);unblock();}
});
test('Calls pages through all 33 observed frames in order without a network call',async()=>{
 const h=await (await load()).check();
 await h.click('poa-review-calls');
 assert.match(h.text(),/Observed calls · page 1 of 7/);
 const seen=[...frameNumbers(h.text())];
 for(let page=2;page<=7;page++){await h.click('poa-review-next');assert.match(h.text(),new RegExp('Observed calls · page '+page+' of 7'));seen.push(...frameNumbers(h.text()));}
 assert.deepEqual(seen,Array.from({length:33},(_,i)=>i+1));
 assert.match(h.text(),/poa-review-previous/);assert.doesNotMatch(h.text(),/"name":"poa-review-next"/);
 await h.click('poa-review-previous');assert.match(h.text(),/page 6 of 7/);
 // Proxy -> implementation -> function inline, with call type and status.
 await h.click('poa-review-summary');await h.click('poa-review-calls');
 assert.match(h.text(),/↳ PoolInstance\.borrow\(address,uint256,uint256,uint16,address\)/);assert.match(h.text(),/#2 · DELEGATECALL · depth 1 · success/);
 assert.match(h.text(),/Proxy 0x8787…a4e2 → implementation 0x728a…03cf · ERC1967 resolved/);
 await h.click('poa-review-evidence');assert.match(h.text(),/Per-call audit evidence · page 1 of 7/);assert.match(h.text(),/Approved review evidence: not established/);
 await h.click('poa-review-activity');assert.match(h.text(),/NOT INDEXED/);assert.doesNotMatch(h.text(),/[0-9]+ tx · [0-9]+ calls in 24h/);
 await h.click('poa-review-unresolved');assert.match(h.text(),/No unresolved call paths in this proof\./);
 await h.click('poa-review-history');assert.match(h.text(),/No change history is established/);
 // The first-screen verdict stays visible in every section.
 assert.match(h.text(),/Review coverage · this exact transaction/);
 assert.equal(h.fetches.length,1,'navigation is served from the stored interface context');
});
test('CHANGED warning is on the first screen, independent of the verdict',async()=>{
 // Synthetic CHANGED variant of the recorded proof (test-only previous review; not real audit evidence).
 const proof=clone(fixture.proof),c=proof.components[1];proof.evidenceEpochUsed=1;
 Object.assign(c,{state:'CHANGED',currentMatch:'CHANGED',reason:'Implementation differs from the reviewed version.',previousReview:{id:'synthetic-previous-review',auditor:'Synthetic auditor',reviewer:'synthetic-reviewer',report:'https://example.invalid/report',chainId:'1',deployment:c.context,implementation:'0x'+'1'.repeat(40),runtimeHash:'0x'+'a'.repeat(64),functions:[{selector:c.selector,signature:c.signature,coverageLevel:'FUNCTION_REVIEW_CONFIRMED'}],
  protectedEvidence:{schemaVersion:'poa_protected_evidence_v1',packageSha256:'b'.repeat(64),evidenceRootSha256:'c'.repeat(64),evidenceEpoch:1,issuedAt:'2026-10-01T00:00:00.000Z',expiresAt:'2026-10-31T00:00:00.000Z',policyVersion:'poa_policy_v2',supersedesSnapshotId:null}}});
 const h=await (await load({proof})).check(),s=h.text();
 assert.doesNotMatch(s,/could not be authenticated/);
 const warning=s.indexOf('⚠ CHANGED · 1 component differs from the reviewed version: PoolInstance.borrow');
 assert.ok(warning>0&&warning<s.indexOf('"label":"Observed call frames"'),'CHANGED warning before the counts');
 assert.match(s,/Why: PoolInstance\.borrow\(address,uint256,uint256,uint16,address\): Implementation differs from the reviewed version\./);
 await h.click('poa-review-history');assert.match(h.text(),/changed since review/);assert.match(h.text(),/Reviewed 0x1111…1111 runtime 0xaaaaaaaa…aaaaaa by Synthetic auditor/);
});
test('tampered payload renders no verdict and never reaches the shared aggregation',async()=>{
 const h=await (await load({tamper:true})).check(),s=JSON.stringify(h.result?.content??h.ui);
 assert.match(s,/POA proof could not be authenticated/);
 assert.doesNotMatch(s,/Review coverage · this exact transaction|UNKNOWN ·|REVIEW-COVERED|Observed call frames/);
 assert.deepEqual(h.spy(),[],'walletReviewModel/reviewCoverage not invoked');
 assert.equal(h.store.value?.runtimeEpochs,undefined);
});
test('Explorer link is omitted unless the build enables the website analysis route',async()=>{
 const h=await (await load({code:bundleWithoutLink})).check();
 assert.match(h.text(),/Review coverage · this exact transaction/);assert.doesNotMatch(h.text(),/\/explorer\/analysis\//);
});
test('FULLY verdict with a weaker overall check: the gate warning is on the first screen before the counts',async()=>{
 // Synthetic test-only review evidence on every recorded component; state and failed gates stay as recorded.
 const h=await (await load({proof:syntheticFullyCovered(fixture.proof)})).check(),s=h.text();
 assert.doesNotMatch(s,/could not be authenticated/);
 assert.match(s,/FULLY REVIEW-COVERED/);
 const warning=s.indexOf('⚠ Overall check is not VERIFIED (live analysis) · current review for every node');
 assert.ok(warning>s.indexOf('FULLY REVIEW-COVERED')&&warning<s.indexOf('"label":"Observed call frames"'),'gate warning before the counts');
 assert.match(s,/"label":"Reviewed","children":\{[^}]*"children":"32"/);
});
test('truncated signed trace (1024 of 5000 observed frames): INCOMPLETE, disclosed, and every carried frame is reachable',async()=>{
 const h=await (await load({proof:syntheticTruncated(fixture.proof)})).check(),s=h.text();
 assert.doesNotMatch(s,/could not be authenticated/);
 assert.match(s,/"INCOMPLETE"/);assert.match(s,/\? Complete execution path not established/);
 assert.match(s,/"label":"Observed call frames","children":\{[^}]*"children":"5000"/);
 await h.click('poa-review-unresolved');assert.match(h.text(),/Signed proof carries 1024 of 5000 observed frames/);assert.match(h.text(),/frame limit exceeded/);
 await h.click('poa-review-calls');assert.match(h.text(),/Observed calls · page 1 of 205/);
 const seen=[...frameNumbers(h.text())];
 for(let page=2;page<=205;page++){await h.click('poa-review-next');seen.push(...frameNumbers(h.text()));}
 assert.deepEqual(seen,Array.from({length:1024},(_,i)=>i+1));
 assert.equal(h.fetches.length,1);
});
// Synthetic: extra distinct components (one per added frame) on top of the recorded proof.
const withComponents=(count)=>{
 const proof=clone(fixture.proof),c0=proof.components[2],f0=proof.traceFrames.find(f=>f.address===c0.address&&f.selector===c0.selector)??proof.traceFrames[2];
 for(let i=0;proof.components.length<count;i++){const selector='0x'+(0x10000000+i).toString(16);proof.components.push({...c0,selector});proof.traceFrames.push({...f0,selector,input:selector,index:proof.traceFrames.length,parentIndex:0,path:'0.'+proof.traceFrames.length,depth:1});}
 proof.total=proof.components.length;proof.traceCompleteness={...proof.traceCompleteness,observedFrames:proof.traceFrames.length,returnedFrames:proof.traceFrames.length};
 return proof;
};
test('more than 256 assessed components: signed proof renders its verdict and pages every component',async()=>{
 const proof=withComponents(300),h=await (await load({proof})).check(),s=h.text();
 assert.doesNotMatch(s,/could not be authenticated/);
 assert.match(s,/Review coverage · this exact transaction/);
 assert.match(s,/"label":"Assessed components","children":\{[^}]*"children":"300"/);
 assert.match(s,new RegExp('"label":"Observed call frames","children":\\{[^}]*"children":"'+proof.traceFrames.length+'"'));
 await h.click('poa-review-calls');const pages=Number(/Observed calls · page 1 of ([0-9]+)/.exec(h.text())?.[1]);
 const seen=[...frameNumbers(h.text())];for(let page=2;page<=pages;page++){await h.click('poa-review-next');seen.push(...frameNumbers(h.text()));}
 assert.deepEqual(seen,Array.from({length:proof.traceFrames.length},(_,i)=>i+1));
 assert.equal(h.fetches.length,1);
});
test('more components than the engine can sign fails closed (validateProof cap): no verdict, no aggregation',async()=>{
 const h=await (await load({proof:withComponents(1025)})).check(),s=JSON.stringify(h.result?.content??h.ui);
 assert.match(s,/POA proof could not be authenticated\..*No audit verdict is shown/);
 assert.doesNotMatch(s,/Review coverage · this exact transaction|REVIEW-COVERED|Observed call frames/);
 assert.deepEqual(h.spy(),[]);
});
test('paused checks show the paused notice, make zero fetches and never aggregate',async()=>{
 for(const settings of [{checks:'PAUSED',pausedAll:false},{checks:'ON',pausedAll:true}]){
  const h=await (await load({store:{value:{settings:{schemaVersion:'poa.settings.v1',alerts:'OFF',...settings}}}})).check();
  assert.match(JSON.stringify(h.result.content),/Checks paused.*Nothing was sent/);assert.equal(h.fetches.length,0);assert.deepEqual(h.spy(),[]);
 }
});
// 0.8.0 audit summary and failure panels (design 3.2).
import {mock} from 'node:test';
const audit={firmId:'7d1c2f8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f',firmName:'Example Firm',reportTitle:'Example audit',reportUri:'https://example.invalid/report',reportSha256:null,auditedCommit:'c'.repeat(40),auditDate:'2026-01-02',findingsOpen:{critical:0,high:1,medium:0,low:2}};
test('audit summary lines come right after the verdict and reason, from signed fields only',async()=>{
 const proof=syntheticFullyCovered(fixture.proof);for(const c of proof.components)Object.assign(c,{audit,upgradedSinceAudit:{value:false,observedBlock:null,source:'RUNTIME_HASH'}});
 proof.firmReported=[{firmName:'Candidate Firm',auditedCommit:'e'.repeat(40),contractAddress:proof.components[0].context,submittedAt:'2026-10-20T00:00:00.000Z'}];
 const h=await (await load({proof})).check(),s=h.text();
 assert.doesNotMatch(s,/could not be authenticated/);
 const verdict=s.indexOf('FULLY REVIEW-COVERED'),audited=s.indexOf('"label":"Audited by"'),counts=s.indexOf('"label":"Observed call frames"');
 assert.ok(verdict>0&&audited>verdict&&counts>audited,'verdict, then audit summary, then counts');
 assert.match(s,/Example Firm · Example audit · commit cccccccccccc · 2026-01-02/);
 assert.match(s,/"label":"Implementation matches audited build","children":\{[^}]*"children":"matches"/);
 assert.match(s,/Released audit by Example Firm · live code matches the audited build/);
 assert.match(s,/"label":"Upgraded since audit","children":\{[^}]*"children":"no"/);
 const n=proof.components.length;assert.ok(s.includes('"label":"Open findings at audit release","children":{"type":"Text","props":{"children":"C 0 / H '+n+' / M 0 / L '+2*n+'"}'),'findings summed over audited components');
 assert.match(s,/Firm-reported, not verified by PoA: Candidate Firm, commit eeeeeeeeeeee/);assert.doesNotMatch(s,/CHANGED since the audited build/);
 await h.click('poa-review-calls');assert.match(h.text(),/"label":"Audited by"/,'summary survives navigation');
});
test('a changed component shows the CHANGED badge, its previous audit and upgraded since audit',async()=>{
 const proof=clone(fixture.proof),c=proof.components[1];proof.evidenceEpochUsed=1;
 Object.assign(c,{state:'CHANGED',currentMatch:'CHANGED',reason:'Implementation differs from the reviewed version.',audit,upgradedSinceAudit:{value:true,observedBlock:21000000,source:'UPGRADE_NOTICE'},previousReview:{id:'synthetic-previous-review',auditor:'Synthetic auditor',reviewer:'synthetic-reviewer',report:'https://example.invalid/report',chainId:'1',deployment:c.context,implementation:'0x'+'1'.repeat(40),runtimeHash:'0x'+'a'.repeat(64),functions:[{selector:c.selector,signature:c.signature,coverageLevel:'FUNCTION_REVIEW_CONFIRMED'}],
  protectedEvidence:{schemaVersion:'poa_protected_evidence_v1',packageSha256:'b'.repeat(64),evidenceRootSha256:'c'.repeat(64),evidenceEpoch:1,issuedAt:'2026-10-01T00:00:00.000Z',expiresAt:'2030-10-31T00:00:00.000Z',policyVersion:'poa_policy_v2',supersedesSnapshotId:null}}});
 const h=await (await load({proof})).check(),s=h.text();
 assert.doesNotMatch(s,/could not be authenticated/);
 assert.match(s,/CHANGED since the audited build/);
 assert.match(s,/"label":"Implementation matches audited build","children":\{[^}]*"children":"not matched"/);
 assert.match(s,/yes \(first observed at block 21000000\)/);
 assert.match(s,/"label":"Open findings at audit release","children":\{[^}]*"children":"C 0 \/ H 1 \/ M 0 \/ L 2"/);
});
const failures=[
 ['offline',()=>{throw TypeError('Failed to fetch');},/PoA unavailable — could not check/,/network error/],
 ['5xx',()=>({ok:false,status:503,headers:{get:()=>null},json:async()=>({})}),/PoA unavailable — could not check/,/service returned 503/],
 ['4xx',()=>({ok:false,status:400,headers:{get:()=>null},json:async()=>({error:'invalid_transaction'})}),/Not checked: request rejected \(400\)/,/No verdict is shown/],
 ['bad json',()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>{throw SyntaxError('Unexpected token');}}),/Proof failed verification/,/invalid_json/],
 ['no runtime proof',()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>({state:'VERIFIED'})}),/Proof failed verification/,/missing_runtime_proof/],
];
for(const [name,respond,title,detail] of failures)test('failure panel without a verdict: '+name,async()=>{
 const h=await (await load({respond})).check(),s=JSON.stringify(h.result?.content??h.ui);
 assert.match(s,title);assert.match(s,detail);
 assert.doesNotMatch(s,/Review coverage · this exact transaction|REVIEW-COVERED|"UNKNOWN"|Audited by/);assert.deepEqual(h.spy(),[]);
});
test('failure panel without a verdict: bad signature',async()=>{
 const h=await (await load({tamper:true})).check(),s=JSON.stringify(h.result?.content??h.ui);
 assert.match(s,/Proof failed verification/);assert.match(s,/untrusted_or_invalid_signature/);assert.doesNotMatch(s,/Audited by/);
});
test('a hanging analysis request times out after 9 s with a panel, never an exception',async()=>{
 mock.timers.enable({apis:['setTimeout']});
 try{
  const h=await load({respond:()=>new Promise(()=>{})}),pending=h.check();
  await new Promise(r=>setImmediate(r));mock.timers.tick(8999);await new Promise(r=>setImmediate(r));
  let done=false;pending.then(()=>{done=true;});await new Promise(r=>setImmediate(r));assert.equal(done,false);
  mock.timers.tick(1);await pending;const s=JSON.stringify(h.result?.content??h.ui);
  assert.match(s,/PoA unavailable — could not check/);assert.match(s,/timed out after 9 s/);
 }finally{mock.timers.reset();}
});
