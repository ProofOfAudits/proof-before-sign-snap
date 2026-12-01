// Agent rules adapter: changed code, missing evidence and bypass attempts.
// The fake analyzer signs SYNTHETIC evidence with the PUBLIC development key (snap/test/dev-runtime-signer.mjs) over
// the recorded production analysis of aave-v3-supply-usdc, so every response passes through the real verifier.
// One test replays the recorded production response itself against the production trust.
import {test,mock} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createAgentGuard,parseRules} from '../index.mjs';
import {developmentTrust,developmentSignedContent,developmentSignedProof,readProofFixture,syntheticTruncated} from '../../snap/test/dev-runtime-signer.mjs';
import {syntheticCallEvidence} from '../../snap/test/call-evidence-fixture.mjs';
import {changedSinceAudit} from '../../snap/test/matrix-harness.mjs';
import {canonical,pae,TYPE} from '../../web/runtime-verifier.mjs';

const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const clone=v=>JSON.parse(JSON.stringify(v));
const RECORD=read('../../../frontend/public/evidence/demos/analyses/aave-v3-supply-usdc.json');
const PRODUCTION_TRUST=read('../../../../../runtime-trust.json');
const CONTENT=JSON.parse(Buffer.from(RECORD.body.runtimeProof.content,'base64').toString('utf8'));
// The verifier checks freshness against Date.now(); the clock sits one second after the recording was issued.
const CLOCK=Date.parse(CONTENT.issuedAt)+1000;
mock.method(Date,'now',()=>CLOCK);

const TEST_KMS='projects/poa-local-test/locations/global/keyRings/poa-local/cryptoKeys/runtime/cryptoKeyVersions/1';
const TRUST={...developmentTrust,policyVersions:['poa_policy_v2','poa_policy_v3'],keys:developmentTrust.keys.map(k=>({...k,chains:['1'],kmsKeyVersion:TEST_KMS}))};
const P=RECORD.request.payload;
const TX={chainId:'1',from:P.from,to:P.to,data:P.data,value:'0x0'};
const API='https://analyzer.example.invalid';

const STRICT={schema:'poa-agent-rules-v1',minimumCallEvidence:'in-scope',maxCallsBelowMinimum:0,denyChangedCode:true,requireCompleteTrace:true};
const BYTE_ONLY={...STRICT,minimumCallEvidence:'byte-match'};
const NO_CALL_EVIDENCE={...STRICT,minimumCallEvidence:'none'};

// Per-call evidence variants over the recorded 14 frames.
function callEvidence(variant){
  const e=syntheticCallEvidence(CONTENT.proof);
  if(variant==='all-byte-match'){const byte=e.calls[1].sources[0];for(const c of e.calls){c.status='byte-match';c.sources=[byte];c.firms=[byte.firm];c.sourcePath='src/Synthetic.sol';}e.counts={total:e.calls.length,byteMatch:e.calls.length,inScope:0,noAudit:0,notChecked:0};e.reviewers=[byte.firm];}
  return e;
}
// Signs the recorded observation content (policy v3) for the request the guard actually sent.
function signedObservation(nonce,{evidence,editAfterSigning}={}){
  const payload=clone(CONTENT);payload.nonce=nonce;payload.proof.runtimeSigningKeys=[{keyId:TRUST.keys[0].id,kmsKeyVersion:TEST_KMS}];
  if(evidence)payload.proof.callEvidence=evidence;
  const body=clone(RECORD.body);body.runtimeProof=developmentSignedContent(payload);
  if(editAfterSigning){const c=JSON.parse(Buffer.from(body.runtimeProof.content,'base64').toString('utf8'));editAfterSigning(c);body.runtimeProof.content=Buffer.from(canonical(c),'utf8').toString('base64');}
  return body;
}
// Signs an assured v1 envelope (policy v2) built from the recorded Aave borrow fixture, bound to TX.
const BORROW=readProofFixture('aave-v3-pool-borrow').proof;
const assured=(nonce,proof)=>developmentSignedProof({...proof,transaction:{...TX}},{nonce,analysisId:crypto.randomUUID(),now:new Date(CLOCK)});

// A fake analyzer: `answer(request)` returns the body; every call is recorded.
function analyzer(answer){
  const calls=[];
  const fetch=async(url,init)=>{const request={url,headers:init.headers,body:JSON.parse(init.body)};calls.push(request);const r=await answer(request);if(r instanceof Response)return r;return Response.json(r);};
  return {fetch,calls};
}
const guardWith=(rules,answer,extra={})=>{const a=analyzer(answer);return {guard:createAgentGuard({rules,trust:TRUST,apiOrigin:API,fetch:a.fetch,now:()=>CLOCK,...extra}),calls:a.calls};};

// ---- evidence rules ------------------------------------------------------------------------------------------------
test('ALLOW: every call is a byte-for-byte match, the trace is complete and nothing changed',async()=>{
  const {guard,calls}=guardWith(BYTE_ONLY,r=>signedObservation(r.headers['x-poa-nonce'],{evidence:callEvidence('all-byte-match')}));
  const d=await guard.check(TX);
  assert.equal(d.decision,'ALLOW',JSON.stringify(d.reasons));assert.equal(calls.length,1);
  assert.deepEqual(d.evidence.callEvidence.counts,{total:14,byteMatch:14,inScope:0,noAudit:0,notChecked:0});
  assert.equal(calls[0].headers['x-poa-runtime-schema'],'poa-runtime-v1+content-commitment-v1+firm-release-v1+call-evidence-v1');
});
test('DENY: calls without an audit (no-audit or not-checked) are below the in-scope minimum',async()=>{
  const {guard}=guardWith(STRICT,r=>signedObservation(r.headers['x-poa-nonce'],{evidence:callEvidence('mixed')}));
  const d=await guard.check(TX);
  assert.equal(d.decision,'DENY');assert.deepEqual(d.reasons,['calls_below_in-scope:8']);
});
test('ALLOW only within the owner\'s tolerance for calls below the minimum',async()=>{
  const answer=r=>signedObservation(r.headers['x-poa-nonce'],{evidence:callEvidence('mixed')});
  assert.equal((await guardWith({...STRICT,maxCallsBelowMinimum:8},answer).guard.check(TX)).decision,'ALLOW');
  assert.equal((await guardWith({...STRICT,maxCallsBelowMinimum:7},answer).guard.check(TX)).decision,'DENY');
  assert.deepEqual((await guardWith({...BYTE_ONLY,maxCallsBelowMinimum:12},answer).guard.check(TX)).reasons,['calls_below_byte-match:13']);
});
test('DENY: missing per-call evidence is never treated as approval',async()=>{
  const {guard}=guardWith(STRICT,r=>signedObservation(r.headers['x-poa-nonce']));
  const d=await guard.check(TX);
  assert.equal(d.decision,'DENY');assert.deepEqual(d.reasons,['call_evidence_unavailable']);assert.equal(d.evidence.callEvidence.unavailable,'missing');
});
test('DENY: changed code since the review',async()=>{
  const {guard}=guardWith(NO_CALL_EVIDENCE,r=>assured(r.headers['x-poa-nonce'],changedSinceAudit(BORROW)));
  const d=await guard.check(TX);
  assert.equal(d.decision,'DENY');assert.ok(d.reasons.includes('changed_code'),JSON.stringify(d.reasons));assert.equal(d.evidence.changedComponents,1);
});
test('DENY: incomplete execution trace',async()=>{
  const {guard}=guardWith(NO_CALL_EVIDENCE,r=>assured(r.headers['x-poa-nonce'],syntheticTruncated(BORROW)));
  const d=await guard.check(TX);
  assert.equal(d.decision,'DENY');assert.ok(d.reasons.includes('trace_incomplete'),JSON.stringify(d.reasons));
});
test('DENY: an UNKNOWN analysis is never an approval, whatever the rules say',async()=>{
  const loosest={schema:'poa-agent-rules-v1',minimumCallEvidence:'none',maxCallsBelowMinimum:0,denyChangedCode:false,requireCompleteTrace:false};
  const {guard}=guardWith(loosest,r=>assured(r.headers['x-poa-nonce'],{...BORROW,state:'UNKNOWN'}));
  const d=await guard.check(TX);
  assert.equal(d.decision,'DENY');assert.deepEqual(d.reasons,['analysis_unknown']);
});
test('DENY: per-call byte matches cannot satisfy a rule that requires a released VERIFIED result',async()=>{
  const {guard}=guardWith({...BYTE_ONLY,requireReleasedVerifiedResult:true},r=>signedObservation(r.headers['x-poa-nonce'],{evidence:callEvidence('all-byte-match')}));
  const d=await guard.check(TX);
  assert.equal(d.decision,'DENY');assert.deepEqual(d.reasons,['no_released_verified_result']);
});

// ---- bypass attempts -----------------------------------------------------------------------------------------------
test('bypass: an unsigned response claiming VERIFIED with byte-for-byte evidence is refused',async()=>{
  const {guard}=guardWith(BYTE_ONLY,()=>({...clone(CONTENT.proof),state:'VERIFIED',callEvidence:callEvidence('all-byte-match')}));
  const d=await guard.check(TX);
  assert.equal(d.decision,'DENY');assert.deepEqual(d.reasons,['evidence_not_signed']);
});
test('bypass: per-call evidence edited after signing is refused',async()=>{
  const {guard}=guardWith(STRICT,r=>signedObservation(r.headers['x-poa-nonce'],{evidence:callEvidence('mixed'),editAfterSigning:c=>{for(const call of c.proof.callEvidence.calls)call.status='byte-match';}}));
  const d=await guard.check(TX);
  assert.equal(d.decision,'DENY');assert.match(d.reasons[0],/^evidence_not_authenticated:/);
});
test('bypass: a valid response for different calldata is refused',async()=>{
  const other={...TX,data:TX.data.slice(0,-2)+(TX.data.endsWith('ff')?'00':'ff')};
  const {guard}=guardWith(NO_CALL_EVIDENCE,r=>developmentSignedProof({...BORROW,transaction:other},{nonce:r.headers['x-poa-nonce'],analysisId:crypto.randomUUID(),now:new Date(CLOCK)}));
  const d=await guard.check(TX);
  assert.equal(d.decision,'DENY');assert.match(d.reasons[0],/^evidence_not_authenticated:/);
});
test('bypass: replaying a captured response for a later check is refused (nonce binding)',async()=>{
  let captured;
  const {guard}=guardWith(BYTE_ONLY,r=>{captured??=signedObservation(r.headers['x-poa-nonce'],{evidence:callEvidence('all-byte-match')});return captured;});
  assert.equal((await guard.check(TX)).decision,'ALLOW');
  const second=await guard.check(TX);
  assert.equal(second.decision,'DENY');assert.match(second.reasons[0],/^evidence_not_authenticated:/);
});
test('bypass: a response signed by a key outside the trust is refused, even under the trusted key id',async()=>{
  const key=generateKeyPairSync('ed25519').privateKey;
  const {guard}=guardWith(NO_CALL_EVIDENCE,r=>{const s=assured(r.headers['x-poa-nonce'],BORROW),bytes=Buffer.from(s.runtimeProof.payload,'base64');s.runtimeProof.signatures=[{keyid:s.runtimeProof.signatures[0].keyid,sig:sign(null,Buffer.from(pae(TYPE,bytes)),key).toString('base64')}];return s;});
  const d=await guard.check(TX);
  assert.equal(d.decision,'DENY');assert.match(d.reasons[0],/^evidence_not_authenticated:/);
});
test('bypass: override flags or embedded rules in the transaction deny before any request',async()=>{
  const {guard,calls}=guardWith(STRICT,()=>{throw Error('no request expected');});
  for(const extra of [{poaOverride:true},{rules:{minimumCallEvidence:'none'}},{authorizationList:[]}]){
    const d=await guard.check({...TX,...extra});
    assert.equal(d.decision,'DENY');assert.match(d.reasons[0],/^unexpected_transaction_field:/);
  }
  assert.equal(calls.length,0);
});
test('bypass: the rules are frozen and extra arguments to check() are ignored',async()=>{
  const {guard}=guardWith(STRICT,r=>signedObservation(r.headers['x-poa-nonce']));
  assert.throws(()=>{guard.rules.minimumCallEvidence='none';},TypeError);
  assert.throws(()=>{guard.check=async()=>({decision:'ALLOW'});},TypeError);
  const d=await guard.check(TX,{...STRICT,minimumCallEvidence:'none'});
  assert.equal(d.decision,'DENY');assert.deepEqual(d.reasons,['call_evidence_unavailable']);
  assert.ok(Object.isFrozen(d)&&Object.isFrozen(d.reasons));
});
test('bypass: rules that try to relax the guard are rejected when the guard is created',()=>{
  for(const bad of [{...STRICT,allowUnknownEvidence:true},{...STRICT,schema:'poa-agent-rules-v0'},{...STRICT,minimumCallEvidence:'any'},{...STRICT,maxCallsBelowMinimum:-1},{...STRICT,denyChangedCode:'no'},{...STRICT,allowedTargets:['0xABC']},null])
    assert.throws(()=>parseRules(bad));
  assert.throws(()=>createAgentGuard({rules:STRICT,trust:{keys:[]},apiOrigin:API}),/trust_required/);
  assert.throws(()=>createAgentGuard({rules:STRICT,trust:TRUST,apiOrigin:'http://analyzer.example.org'}),/api_origin_must_be_https/);
});
test('other chains, deployments, target allowlists and value caps deny with no request',async()=>{
  const {guard,calls}=guardWith({...STRICT,allowedTargets:['0x'+'1'.repeat(40)],maxValueWei:'0'},()=>{throw Error('no request expected');});
  assert.deepEqual((await guard.check({...TX,chainId:'137'})).reasons,['chain_not_supported']);
  assert.deepEqual((await guard.check({...TX,to:undefined})).reasons,['contract_deployment_not_supported']);
  assert.deepEqual((await guard.check({...TX,value:'0x1'})).reasons,['target_not_allowed','value_above_limit']);
  assert.equal(calls.length,0);
});
test('analyzer unavailable, HTTP errors, invalid JSON and timeouts deny',async()=>{
  assert.deepEqual((await guardWith(STRICT,()=>{throw Error('offline');}).guard.check(TX)).reasons,['analyzer_unreachable']);
  assert.deepEqual((await guardWith(STRICT,()=>new Response('busy',{status:503})).guard.check(TX)).reasons,['analyzer_http_503']);
  assert.deepEqual((await guardWith(STRICT,()=>new Response('{not json',{status:200})).guard.check(TX)).reasons,['evidence_not_signed']);
  const hang=createAgentGuard({rules:STRICT,trust:TRUST,apiOrigin:API,deadlineMs:50,fetch:(url,init)=>new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(Error('aborted'))))});
  assert.deepEqual((await hang.check(TX)).reasons,['analyzer_unreachable']);
});
test('an older analyzer (HTTP 406) gets one retry with the previous schema header and a fresh nonce',async()=>{
  let n=0;const {guard,calls}=guardWith(NO_CALL_EVIDENCE,r=>++n===1?new Response('{}',{status:406}):signedObservation(r.headers['x-poa-nonce']));
  const d=await guard.check(TX);
  assert.equal(d.decision,'ALLOW',JSON.stringify(d.reasons));assert.equal(calls.length,2);
  assert.equal(calls[1].headers['x-poa-runtime-schema'],'poa-runtime-v1+content-commitment-v1+firm-release-v1');
  assert.notEqual(calls[0].headers['x-poa-nonce'],calls[1].headers['x-poa-nonce']);
});

// ---- real production signature -------------------------------------------------------------------------------------
test('the recorded production response verifies under the production trust; strict rules still deny it',async()=>{
  const replay=rules=>{const a=analyzer(()=>clone(RECORD.body));return createAgentGuard({rules,trust:PRODUCTION_TRUST,apiOrigin:'https://proofofaudits.com',fetch:a.fetch,now:()=>CLOCK,nonce:()=>RECORD.request.nonce});};
  const tx={chainId:'1',from:P.from,to:P.to,data:P.data,value:'0x0'};
  const strict=await replay(STRICT).check(tx);
  assert.equal(strict.decision,'DENY');assert.deepEqual(strict.reasons,['call_evidence_unavailable']);
  assert.equal(strict.evidence.overallResult,'LIVE_ANALYSIS');assert.equal(strict.evidence.traceComplete,true);
  const owner=await replay(NO_CALL_EVIDENCE).check(tx);
  assert.equal(owner.decision,'ALLOW',JSON.stringify(owner.reasons));
  const forged=await createAgentGuard({rules:NO_CALL_EVIDENCE,trust:TRUST,apiOrigin:'https://proofofaudits.com',fetch:analyzer(()=>clone(RECORD.body)).fetch,now:()=>CLOCK,nonce:()=>RECORD.request.nonce}).check(tx);
  assert.equal(forged.decision,'DENY','a guard that does not trust the production key refuses the production response');
});
