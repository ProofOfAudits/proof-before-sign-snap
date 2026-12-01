// Runs every labelled case in evidence/cases-v1.json through the built Snap onTransaction and checks the panel.
// synthetic-signed: SYNTHETIC evidence signed with the PUBLIC development key; the bundle trusts that key for chain 1
//   (test/matrix-harness.mjs and the call-evidence test trust). Never a production key.
// production-replay: recorded production responses from evidence/frozen-mainnet-set-v1.json, the production trust,
//   and the recorded nonce and issue time (test/replay-harness.mjs).
// Global rule: no NEGATIVE case may show any of the file's matchMarkers.
import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,generateKeyPairSync,sign} from 'node:crypto';
import {run,recordedFor,unknownFor,releasedMatch,changedSinceAudit,fixture,FROM,POOL,EOA} from './matrix-harness.mjs';
import {developmentTrust,developmentSignedProof,developmentSignedContent,syntheticFullyCovered,syntheticTruncated} from './dev-runtime-signer.mjs';
import {syntheticCallEvidence} from './call-evidence-fixture.mjs';
import {replayRecord,readJson,okResponse,statusResponse,signedContent,rowValue} from './replay-harness.mjs';
import {canonical,pae,TYPE} from '../../web/runtime-verifier.mjs';

const ROOT=new URL('../../../../../',import.meta.url);
const set=readJson(new URL('evidence/cases-v1.json',ROOT));
const frozen=readJson(new URL('evidence/frozen-mainnet-set-v1.json',ROOT));
const clone=v=>JSON.parse(JSON.stringify(v));
const sha256=b=>createHash('sha256').update(b).digest('hex');
const recordings=Object.fromEntries(frozen.recordings.map(r=>{const bytes=readJson(new URL(r.file,ROOT));return [r.id,{meta:r,record:bytes}];}));

// ---- synthetic evidence -------------------------------------------------------------------------------------------
const withTx=fn=>body=>({...fn(fixture.proof),transaction:body});
const evidence={
  'recorded':recordedFor(),
  'no-review':recordedFor(),
  'released-match':withTx(releasedMatch),
  'fully-covered':withTx(syntheticFullyCovered),
  'changed-since-audit':withTx(changedSinceAudit),
  'truncated-trace':withTx(syntheticTruncated),
  'no-contract-code':unknownFor(['no_contract_code']),
  'demo-snapshot':withTx(p=>{const m=releasedMatch(p);m.components[1].snapshot.demo=true;return m;}),
  'unproven-verified-claim':withTx(p=>{const m=syntheticFullyCovered(p);m.state='VERIFIED';m.policy={...m.policy,fullAllowed:true,failedGates:[],serverFailedGates:[]};return m;}),
};
const OTHER_KEY=generateKeyPairSync('ed25519').privateKey;
const reSign=(envelope,payload,key)=>{const bytes=Buffer.from(canonical(payload),'utf8');return {...envelope,payload:bytes.toString('base64'),signatures:[{keyid:envelope.signatures[0].keyid,sig:sign(null,Buffer.from(pae(TYPE,bytes)),key).toString('base64')}]};};
const decode=envelope=>JSON.parse(Buffer.from(envelope.payload,'base64').toString('utf8'));
const respond=body=>({ok:true,status:200,headers:{get:()=>null},json:async()=>clone(body)});
// Each attack returns an `analyze` handler for matrix-harness run(): it receives the Snap's real request.
const attacks={
  'flip-signature-bit':proof=>options=>{const s=developmentSignedProof(proof(JSON.parse(options.body)),{nonce:options.headers['x-poa-nonce'],analysisId:crypto.randomUUID()});const sig=Buffer.from(s.runtimeProof.signatures[0].sig,'base64');sig[7]^=1;s.runtimeProof.signatures[0].sig=sig.toString('base64');return respond(s);},
  'edit-signed-content':proof=>options=>{const s=developmentSignedProof(proof(JSON.parse(options.body)),{nonce:options.headers['x-poa-nonce'],analysisId:crypto.randomUUID()});const p=decode(s.runtimeProof);for(const c of p.proof.components)Object.assign(c,{state:'VERIFIED',currentMatch:'MATCH'});p.proof.covered=p.proof.components.length;s.runtimeProof.payload=Buffer.from(canonical(p),'utf8').toString('base64');return respond(s);},
  'untrusted-key':proof=>options=>{const s=developmentSignedProof(proof(JSON.parse(options.body)),{nonce:options.headers['x-poa-nonce'],analysisId:crypto.randomUUID()});s.runtimeProof=reSign(s.runtimeProof,decode(s.runtimeProof),OTHER_KEY);return respond(s);},
  'unsigned-body':proof=>options=>respond({...proof(JSON.parse(options.body)),state:'VERIFIED'}),
  'wrong-nonce':proof=>options=>respond(developmentSignedProof(proof(JSON.parse(options.body)),{nonce:crypto.randomUUID(),analysisId:crypto.randomUUID()})),
  'other-transaction':proof=>options=>{const body=JSON.parse(options.body),other={...body,data:body.data.slice(0,-2)+(body.data.endsWith('ff')?'00':'ff')};return respond(developmentSignedProof(proof(other),{nonce:options.headers['x-poa-nonce'],analysisId:crypto.randomUUID()}));},
  'expired':proof=>options=>respond(developmentSignedProof(proof(JSON.parse(options.body)),{nonce:options.headers['x-poa-nonce'],analysisId:crypto.randomUUID(),now:new Date(Date.now()-10*60000)})),
  'http-503':()=>()=>statusResponse(503)(),
};

// ---- per-call evidence (re-signed content of the recorded aave-v3-supply-usdc response, development key) ----------
const TEST_KMS='projects/poa-local-test/locations/global/keyRings/poa-local/cryptoKeys/runtime/cryptoKeyVersions/1';
const callEvidenceTrust={...developmentTrust,policyVersions:['poa_policy_v2','poa_policy_v3'],keys:developmentTrust.keys.map(k=>({...k,chains:['1'],kmsKeyVersion:TEST_KMS}))};
function callEvidenceRecord(variant,attack){
  const rec=clone(recordings['aave-v3-supply-usdc'].record),payload=signedContent(rec);
  const ce=syntheticCallEvidence(payload.proof);
  if(variant==='call-evidence-all-byte-match'){for(const c of ce.calls){const byte=syntheticCallEvidence(payload.proof).calls[1].sources[0];c.status='byte-match';c.sources=[byte];c.firms=[byte.firm];c.sourcePath='src/Synthetic.sol';}ce.counts={total:ce.calls.length,byteMatch:ce.calls.length,inScope:0,noAudit:0,notChecked:0};ce.reviewers=[...new Set(ce.calls.flatMap(c=>c.firms))];}
  payload.proof.callEvidence=ce;payload.proof.runtimeSigningKeys=[{keyId:callEvidenceTrust.keys[0].id,kmsKeyVersion:TEST_KMS}];
  rec.body.callEvidence=ce;rec.body.runtimeSigningKeys=payload.proof.runtimeSigningKeys;rec.body.runtimeProof=developmentSignedContent(payload);
  if(attack==='edit-signed-call-evidence'){const content=JSON.parse(Buffer.from(rec.body.runtimeProof.content,'base64').toString('utf8'));content.proof.callEvidence.calls[3].status='byte-match';content.proof.callEvidence.counts.byteMatch++;content.proof.callEvidence.counts.noAudit--;rec.body.runtimeProof.content=Buffer.from(canonical(content),'utf8').toString('base64');}
  return rec;
}

// ---- production replay attacks -----------------------------------------------------------------------------------
function productionReplay(rec,attack){
  rec=clone(rec);
  if(attack==='none')return replayRecord(rec);
  if(attack==='edit-signed-content'){const c=signedContent(rec);c.overallResult='VERIFIED';rec.body.runtimeProof.content=Buffer.from(canonical(c),'utf8').toString('base64');return replayRecord(rec);}
  if(attack==='wrong-nonce')return replayRecord(rec,{nonce:crypto.randomUUID()});
  if(attack==='other-transaction'){const d=rec.request.payload.data;rec.request.payload.data=d.slice(0,-2)+(d.endsWith('ff')?'00':'ff');return replayRecord(rec,{responses:[okResponse(rec.body)],nonce:rec.request.nonce});}
  if(attack==='development-trust-only')return replayRecord(rec,{trust:{...developmentTrust,keys:developmentTrust.keys.map(k=>({...k,chains:['1']}))}});
  if(attack==='expired'){const c=signedContent(rec);return replayRecord(rec,{now:Date.parse(c.expiresAt)+1000});}
  throw Error('unknown production attack '+attack);
}

// ---- runner ------------------------------------------------------------------------------------------------------
async function execute(c){
  const {harness,evidence:kind,attack,chainId}=c.input;
  if(harness==='production-replay'){
    const ids=c.input.recording==='ALL'?Object.keys(recordings):[c.input.recording];
    return Promise.all(ids.map(async id=>({id,meta:recordings[id].meta,h:await productionReplay(recordings[id].record,attack)})));
  }
  if(kind==='call-evidence'||kind==='call-evidence-all-byte-match')return [{id:'aave-v3-supply-usdc',h:await replayRecord(callEvidenceRecord(kind,attack),{trust:callEvidenceTrust})}];
  const proof=evidence[kind];assert.ok(proof,'no evidence builder for '+kind);
  const to=kind==='no-contract-code'?EOA:POOL,data=kind==='no-contract-code'?'0x':fixture.proof.transaction.data;
  const h=await run({tx:{from:FROM,to,data,value:'0x0'},chainId:chainId??'eip155:1',proof,...(attack==='none'?{}:{analyze:attacks[attack](proof)})});
  h.screen=h.text;return [{id:'synthetic',h}];
}

test('the frozen mainnet recordings are unchanged',()=>{
  for(const {meta} of Object.values(recordings))assert.equal(sha256(readFileSync(new URL(meta.file,ROOT))),meta.sha256,meta.file+' changed');
  assert.equal(frozen.recordings.length,12);assert.equal(frozen.totals.callFrames,97);
});

test('the case set has at least 12 cases with both labels and unique ids',()=>{
  assert.ok(set.cases.length>=12);
  assert.equal(new Set(set.cases.map(c=>c.id)).size,set.cases.length);
  for(const label of ['POSITIVE','NEGATIVE'])assert.ok(set.cases.some(c=>c.label===label),'no '+label+' case');
});

for(const c of set.cases){
  test(`${c.id} [${c.label}] ${c.title}`,async()=>{
    for(const {id,meta,h} of await execute(c)){
      const where=c.id+' / '+id;
      for(const text of c.expected.mustShow)assert.ok(h.screen.includes(text),where+': missing "'+text+'"\n'+h.screen.slice(0,600));
      for(const text of c.expected.mustNotShow??[])assert.ok(!h.screen.includes(text),where+': unexpected "'+text+'"');
      for(const [label,value] of Object.entries(c.expected.rows??{}))assert.equal(rowValue(h.screen,label),value,where+': row '+label);
      if(c.expected.analyzeRequests!==undefined)assert.equal(h.analyses,c.expected.analyzeRequests,where+': analyze requests');
      if(c.label==='NEGATIVE')for(const marker of set.matchMarkers)assert.ok(!h.screen.includes(marker),where+': a NEGATIVE case shows match marker "'+marker+'"');
      if(c.expected.outcome!=='REJECTED')assert.ok(!h.screen.includes('could not be authenticated'),where+': unexpectedly rejected\n'+h.screen.slice(0,400));
      if(c.expected.outcome==='REJECTED')assert.ok(!/Audited by|"label":"Calls checked"/.test(h.screen),where+': a rejected response still shows audit rows');
      // Production replay: the panel's call count and execution status equal the signed facts in the frozen manifest.
      if(meta&&c.input.attack==='none'){
        assert.equal(rowValue(h.screen,'Identified call instances'),meta.expectedWallet.identifiedCallInstances,where+': call instances');
        assert.equal(rowValue(h.screen,'Execution analysis'),meta.expectedWallet.executionAnalysis,where+': execution analysis');
      }
    }
  });
}
