// Test-only signer for the PUBLIC development key (scripts/runtime-fixture.ts seed; never a production or
// wallet key). Builds the same poa-runtime-v1 envelope as src/assurance.ts signedRuntimeProof (review snapshots
// referenced by components are committed with their protectedEvidence metadata), so the real shipped verifier runs unchanged against it.
import {createHash,createPrivateKey,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {canonical,commitment,pae,TYPE} from '../../web/runtime-verifier.mjs';
import {RUNTIME_SCHEMA,userState,weakestLink} from '../../web/runtime-contract.mjs';
import {normalizedTransaction} from '../../web/transaction-context.mjs';
import {runtimeContentManifest} from '../../web/runtime-content.mjs';
const seed=createHash('sha256').update('POA PUBLIC LOCAL TEST SIGNER — NOT FOR PRODUCTION').digest();
const privateKey=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),seed]),format:'der',type:'pkcs8'});
export const developmentTrust=JSON.parse(readFileSync(new URL('../development-trust.json',import.meta.url),'utf8'));
// The shipped development trust only accepts chain 31337. Handler tests that replay a mainnet (chain 1)
// proof re-scope the same public key to chain 1 inside the test bundle only.
export const developmentTrustFor=chainId=>({...developmentTrust,keys:developmentTrust.keys.map(k=>({...k,chains:[chainId]}))});
export function readProofFixture(label='aave-v3-pool-borrow'){
 const fixture=JSON.parse(readFileSync(new URL('./fixtures/'+label+'.proof.json',import.meta.url),'utf8'));
 if(fixture.label!=='recorded real mainnet')throw Error('fixture_label_invalid');
 return fixture;
}
// Same envelope fields as signedRuntimeProof (empty controller manifest).
export function developmentSignedProof(input,{nonce,analysisId,now=new Date()}){
 const proof=JSON.parse(JSON.stringify({...input,passportUrl:'/proof/transaction/'+analysisId}));
 // Snapshots referenced by components are committed exactly as signedRuntimeProof commits db.snapshots.
 const referenced=new Map();for(const c of proof.components){const s=c.snapshot??c.previousReview;if(s?.protectedEvidence)referenced.set(s.id,s);}
 const evidenceSnapshots=[...referenced.values()].map(s=>({id:s.id,epoch:s.protectedEvidence.evidenceEpoch,packageSha256:s.protectedEvidence.packageSha256,root:s.protectedEvidence.evidenceRootSha256})).sort((a,b)=>a.epoch-b.epoch||a.id.localeCompare(b.id));
 const tx=normalizedTransaction(proof.transaction),controllerManifest=[],epoch=Math.max(0,...evidenceSnapshots.map(s=>s.epoch));
 const payload={schemaVersion:RUNTIME_SCHEMA,analysisId,requestBinding:{target:proof.transaction.to.toLowerCase(),value:tx.value,calldataSha256:commitment(tx.data)},transactionFingerprintSha256:commitment(tx),chainId:proof.chainId,analysisBlock:proof.block??null,
  evidenceSnapshots,evidenceEpoch:epoch,controllerManifest,evidenceRootSha256:commitment({snapshots:evidenceSnapshots,controllers:controllerManifest}),policyVersion:proof.policy?.version??'poa_policy_v2',policy:proof.policy??null,
  executionGraphRootSha256:proof.executionGraph?.executionGraphRootSha256??null,coverageDecisions:proof.components,controlResult:{authorities:proof.components.map(c=>({context:c.context,authority:c.authority??null})),capabilityGraph:proof.controlGraph??null},
  overallResult:proof.state,userState:userState(proof.state),weakestLink:weakestLink(proof),warnings:proof.reasons,proof,issuedAt:now.toISOString(),expiresAt:new Date(now.getTime()+60000).toISOString(),nonce};
 const bytes=Buffer.from(canonical(JSON.parse(JSON.stringify(payload))),'utf8');
 return {...proof,runtimeProof:{payloadType:TYPE,payload:bytes.toString('base64'),signatures:[{keyid:developmentTrust.keys[0].id,sig:sign(null,Buffer.from(pae(TYPE,bytes)),privateKey).toString('base64')}]}};
}
// Re-signs a full runtime payload with the development key as a content-commitment envelope (signed manifest +
// exact content bytes), the shape the analyzer returns for content-commitment-v1 clients.
export function developmentSignedContent(payload){
 const {bytes,manifest}=runtimeContentManifest(JSON.parse(JSON.stringify(payload)),canonical),signed=Buffer.from(canonical(manifest),'utf8');
 return {payloadType:TYPE,payload:signed.toString('base64'),signatures:[{keyid:developmentTrust.keys[0].id,sig:sign(null,Buffer.from(pae(TYPE,signed)),privateKey).toString('base64')}],content:Buffer.from(bytes).toString('base64')};
}
// A chain-rebound copy (proof, transaction and analysis chain) for the default local build, whose
// development trust only accepts 31337. Frames, components and the execution graph stay as recorded.
export function reboundToChain(proof,chainId){return {...JSON.parse(JSON.stringify(proof)),chainId,transaction:{...proof.transaction,chainId}};}
// SYNTHETIC, test-only review evidence (not real audit evidence): marks every recorded component as covered by an
// exact-deployment review so wallet tests can exercise a FULLY REVIEW-COVERED verdict. proof.state and the policy
// gates stay as recorded (LIVE_ANALYSIS, failed gates), which is the "FULLY coverage, weaker overall check" case.
export function syntheticFullyCovered(input){
 const proof=JSON.parse(JSON.stringify(input));proof.evidenceEpochUsed=1;
 for(const [i,c] of proof.components.entries()){
  Object.assign(c,{state:'VERIFIED',coverageLevel:'FUNCTION_REVIEW_CONFIRMED',currentMatch:'MATCH',reason:'Synthetic test review evidence.',snapshot:{id:'synthetic-review-'+i,auditor:'Synthetic auditor',reviewer:'synthetic-reviewer',report:'https://example.invalid/synthetic-report',
   chainId:proof.chainId,deployment:c.context,implementation:c.address,runtimeHash:c.codeHash,functions:[{selector:c.selector,signature:c.signature,coverageLevel:'FUNCTION_REVIEW_CONFIRMED'}],
   protectedEvidence:{schemaVersion:'poa_protected_evidence_v1',packageSha256:'b'.repeat(64),evidenceRootSha256:'c'.repeat(64),evidenceEpoch:1,issuedAt:'2026-10-01T00:00:00.000Z',expiresAt:'2030-01-01T00:00:00.000Z',policyVersion:'poa_policy_v2',supersedesSnapshotId:null}}});
 }
 proof.covered=proof.components.length;return proof;
}
// SYNTHETIC oversized trace built from the recorded frames: the signed proof carries the engine's 1024-frame bound
// of `observed` frames (trace_frames_truncated), exactly as engine.ts signs a larger mined trace.
export function syntheticTruncated(input,{returned=1024,observed=5000}={}){
 const proof=JSON.parse(JSON.stringify(input)),base=proof.traceFrames,frames=[...base];
 for(let i=base.length;i<returned;i++){const src=base[2+((i-base.length)%(base.length-2))];frames.push({...src,index:i,parentIndex:0,path:'0.'+(i-1),depth:1});}
 proof.traceFrames=frames;proof.traceComplete=false;proof.traceCompleteness={status:'TRUNCATED',observedFrames:observed,returnedFrames:returned,limitations:['frame_limit_exceeded']};
 proof.reasons=[...proof.reasons,'trace_frames_truncated'];return proof;
}
// SYNTHETIC minimal signed-UNKNOWN proof as the runtime returns it for a plain transfer to a wallet
// (no_contract_code, 0 components) or a server deadline (analysis_deadline_exceeded, no block).
export function syntheticUnknown(transaction,reasons,{block=null}={}){
 return {schemaVersion:'poa_transaction_evidence_v1',state:'UNKNOWN',chainId:transaction.chainId,target:String(transaction.to).toLowerCase(),function:String(transaction.data??'0x').slice(0,10)||'0x',components:[],covered:0,total:0,traceComplete:false,reasons,staticRelationships:[],
  privacy:{persistedWalletAddress:false,persistedCalldata:false},...(block?{block}:{}),transaction,timings:{totalMs:6500,stages:{}}};
}
export const SYNTHETIC_AUDIT=findingsOpen=>({firmId:'7d1c2f8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f',firmName:'Synthetic Firm',reportTitle:'Synthetic audit',reportUri:'https://example.invalid/report',reportSha256:null,auditedCommit:'c'.repeat(40),auditDate:'2026-01-02',findingsOpen});
export const SYNTHETIC_PROTECTED_EVIDENCE={schemaVersion:'poa_protected_evidence_v1',packageSha256:'b'.repeat(64),evidenceRootSha256:'c'.repeat(64),evidenceEpoch:1,issuedAt:'2026-10-01T00:00:00.000Z',expiresAt:'2030-10-31T00:00:00.000Z',policyVersion:'poa_policy_v2',supersedesSnapshotId:null};
// SYNTHETIC, test-only: component 1 has an exact released review with audit attribution; the proof state is PARTIAL.
// demo:true marks the snapshot as demo evidence, which validateProof accepts only on the local chain 31337.
export function syntheticReleasedMatch(input,{demo=false}={}){
 const p=JSON.parse(JSON.stringify(input)),c=p.components[1];p.evidenceEpochUsed=1;
 Object.assign(c,{state:'VERIFIED',coverageLevel:'FUNCTION_REVIEW_CONFIRMED',currentMatch:'MATCH',reason:'Synthetic test review evidence.',audit:SYNTHETIC_AUDIT({critical:0,high:0,medium:1,low:2}),upgradedSinceAudit:{value:false,observedBlock:null,source:'RUNTIME_HASH'},
  snapshot:{id:'synthetic-review-1',auditor:'Synthetic Firm',reviewer:'synthetic-reviewer',report:'https://example.invalid/report',chainId:p.chainId,deployment:c.context,implementation:c.address,runtimeHash:c.codeHash,...(demo?{demo:true}:{}),functions:[{selector:c.selector,signature:c.signature,coverageLevel:'FUNCTION_REVIEW_CONFIRMED'}],protectedEvidence:SYNTHETIC_PROTECTED_EVIDENCE}});
 p.covered=1;p.state='PARTIAL';return p;
}
