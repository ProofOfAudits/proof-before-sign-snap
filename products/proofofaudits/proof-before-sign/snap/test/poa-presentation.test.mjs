import {test} from 'node:test';import assert from 'node:assert/strict';
import {scenario,noFirmInSummary} from './poa-helpers.mjs';
import {wide,claim,A,baseTx} from './poa-mock-fixtures.mjs';
const one=(verdict,claims,extra={})=>scenario({t7:{results:[{frames:[0],verdict,...(claims?{claims}:{})}]},...extra});
test('T8-024 Task6 frame without Task7 mapping is unresolved',async()=>{const s=await scenario({frames:wide(3),t7:{results:[{frames:[0],verdict:'firm_attested_function'},{frames:[1],verdict:'firm_attested_function'}]}});
 assert.equal(s.display.frames[2].verdict,'unresolved_no_mapping');assert.equal(s.display.frames[2].coverageLabel,'Unable to verify');assert.equal(s.display.aggregate,'some_frames_with_evidence_gaps');assert.equal(s.display.counts.unresolved,1);});
test('T8-027 not_evaluated synthesizes no reviewed claim',async()=>{const s=await scenario({frames:wide(2)});assert.equal(s.display.aggregate,'not_evaluated');assert.equal(s.display.aggregateLabel,'Audit evidence not evaluated');assert.ok(s.display.frames.every(f=>f.claims.length===0&&f.coverageLabel==='Audit evidence not evaluated'));assert.ok(noFirmInSummary(s.poa,s.display));});
test('T8-031 firm_attested_function label',async()=>{const s=await one('firm_attested_function');assert.equal(s.display.frames[0].coverageLabel,'Firm-attested function scope');assert.equal(s.display.frames[0].positive,true);});
test('T8-032 firm_attested_contract is contract level, not function',async()=>{const s=await one('firm_attested_contract');assert.equal(s.display.frames[0].coverageLabel,'Firm-attested contract scope');assert.doesNotMatch(s.display.frames[0].coverageLabel,/function/);});
test('T8-033 documented_function never says firm',async()=>{const s=await one('documented_function');assert.equal(s.display.frames[0].coverageLabel,'Documented function review');assert.doesNotMatch(JSON.stringify(s.poa.frameDetail(s.display.frames[0])),/Firm-signed/);});
test('T8-034 documented_contract never per-function',async()=>{const s=await one('documented_contract');assert.equal(s.display.frames[0].coverageLabel,'Documented contract scope');});
test('T8-035 ai_candidate claim gives no firm label; inconsistent firm verdict downgraded',async()=>{
 const a=await one('firm_attested_function',[claim({authority:'ai_candidate'})]);assert.equal(a.display.frames[0].coverageLabel,'Candidate only, no firm claim');assert.equal(a.display.frames[0].positive,false);assert.ok(noFirmInSummary(a.poa,a.display));
 const b=await one('firm_attested_function',[claim({authority:'original_document'})]);assert.equal(b.display.frames[0].coverageLabel,'Unable to verify');assert.deepEqual(b.display.frames[0].displayReasons,['AUTHORITY_INCONSISTENT']);
 const c=await one('documented_function',[claim({authority:'firm_verified_eoa',result:'inapplicable'})]);assert.equal(c.display.frames[0].positive,false);
});
test('T8-036 changed verdict on same selector new runtime shows Reviewed version changed',async()=>{const s=await one('changed',[claim({result:'inapplicable',reasonCodes:['RUNTIME_CHANGED']})]);assert.equal(s.display.frames[0].coverageLabel,'Reviewed version changed');assert.equal(s.display.frames[0].positive,false);assert.equal(s.display.aggregate,'some_frames_with_evidence_gaps');});
test('T8-037 revoked shows Attestation revoked, counted without applicable evidence (not unresolved)',async()=>{const s=await one('revoked',[claim({result:'inapplicable'})]);assert.equal(s.display.frames[0].coverageLabel,'Attestation revoked');assert.equal(s.display.counts.unresolved,0);assert.equal(s.display.counts.withoutApplicableEvidence,1);assert.equal(s.display.counts.withApplicableEvidence,0);
 assert.match(s.poa.countsLine(s.display),/1 observed EVM frames \| 0 with applicable evidence \| 0 unresolved \| 1 without applicable evidence$/);});
test('T8-039 no_applicable_evidence label never says never audited',async()=>{const s=await one('no_applicable_evidence');assert.equal(s.display.frames[0].coverageLabel,'No applicable POA evidence found');assert.doesNotMatch(JSON.stringify(s.poa.summaryScreen(s.display,false)),/never audited|not audited|unaudited/i);});
test('T8-040 unable_to_verify label never says unreviewed',async()=>{const s=await one('unable_to_verify');assert.equal(s.display.frames[0].coverageLabel,'Unable to verify');assert.doesNotMatch(JSON.stringify(s.poa.frameScreen(s.display.frames[0],false)),/unreviewed/i);});
test('T8-041 not_applicable_non_solidity is not a gap',async()=>{const s=await scenario({frames:wide(2),t7:{results:[{frames:[0],verdict:'firm_attested_function'},{frames:[1],verdict:'not_applicable_non_solidity'}]}});
 assert.equal(s.display.frames[1].coverageLabel,'No Solidity contract code in this frame');assert.equal(s.display.aggregate,'all_observed_frames_covered_at_stated_scope');assert.equal(s.display.counts.nonSolidity,1);assert.equal(s.display.counts.unresolved,0);});
test('T8-042 valid scope plus open critical finding: both visible',async()=>{const s=await one('firm_attested_function',[claim({findings:[{findingId:'F-1',severity:'critical',state:'open',recheckProofRefs:[]}]})]);
 assert.equal(s.display.openSerious,1);const t=JSON.stringify(s.poa.summaryScreen(s.display,false));assert.match(t,/Open serious finding/);assert.match(t,/Review evidence available at stated scope/);assert.equal(s.display.frames[0].coverageLabel,'Firm-attested function scope');});
test('T8-056 native transfer: not-applicable category',async()=>{const s=await scenario({frames:[{ta:[],to:A.eoa,codeAddress:undefined,storageContextAddress:A.eoa,logicalRootAddress:undefined,runtimeHash:undefined,selector:undefined,codeResolution:'no_code',classification:'eoa',functionResolution:{kind:'none',confidenceReasons:[],proofRefs:[]}}]});
 assert.equal(s.display.frames[0].verdict,'no_code_observed');assert.equal(s.display.frames[0].coverageLabel,'No contract code in this frame');assert.equal(s.display.counts.nonSolidity,1);assert.equal(s.display.counts.unresolved,0);
 const t=await scenario({frames:[{ta:[],codeResolution:'no_code',classification:'eoa',functionResolution:{kind:'none',confidenceReasons:[],proofRefs:[]}}],t7:'all:not_applicable_non_solidity'});assert.equal(t.display.frames[0].coverageLabel,'No Solidity contract code in this frame');});
// Review follow-up M2: resolved negative verdicts are not "unresolved"; not_evaluated is its own count.
test('M2 counts split: unresolved, without applicable evidence, not evaluated, without Solidity code',async()=>{
 const verdicts=['firm_attested_function','unable_to_verify','changed','excluded','revoked','no_applicable_evidence','not_applicable_non_solidity'];
 const s=await scenario({frames:wide(8),t7:{results:verdicts.map((verdict,i)=>({frames:[i],verdict,...(verdict==='firm_attested_function'?{}:{claims:[]})}))}});
 assert.deepEqual(s.display.counts,{withApplicableEvidence:1,unresolved:2,withoutApplicableEvidence:4,notEvaluated:0,nonSolidity:1});
 assert.equal(s.poa.countsLine(s.display),'8 observed EVM frames | 1 with applicable evidence | 2 unresolved | 4 without applicable evidence | 1 without Solidity code');
 const n=await scenario({frames:wide(3)});
 assert.deepEqual(n.display.counts,{withApplicableEvidence:0,unresolved:0,withoutApplicableEvidence:0,notEvaluated:3,nonSolidity:0});
 assert.equal(n.poa.countsLine(n.display),'3 observed EVM frames | 0 with applicable evidence | 0 unresolved | 3 not evaluated');
 // A positive label kept only as history (failed gate) is unresolved, never applicable evidence.
 const h=await scenario({frames:wide(2),t7:'all:firm_attested_function',response:{reasonCodes:['EVIDENCE_POINTER_STALE']}});
 assert.deepEqual(h.display.counts,{withApplicableEvidence:0,unresolved:2,withoutApplicableEvidence:0,notEvaluated:0,nonSolidity:0});
});
// Review follow-up L3: a foreign or invalid Task 7 result has its own heading, not "not evaluated".
test('L3 Task 7 result that cannot be joined: Audit evidence could not be matched to this preview',async()=>{
 for(const mutate of [b=>{b.coverageResult.previewId='pv_other';},b=>{b.coverageResult.schemaVersion='x';}]){
  const s=await scenario({t7:'all:firm_attested_function',mutate});assert.equal(s.display.aggregate,'evidence_unmatched');assert.equal(s.display.aggregateLabel,'Audit evidence could not be matched to this preview');assert.equal(s.display.counts.withApplicableEvidence,0);
  assert.ok(s.gate.failures.includes('TASK7_NOT_JOINED')||s.gate.failures.includes('TASK7_INVALID'));}
 const absent=await scenario({});assert.equal(absent.display.aggregate,'not_evaluated');
});
// Review follow-up M1: an EIP-7702 authorization list caps the aggregate unless delegated code is exact.
const AUTH=[{chainId:'0x1',address:A.impl,nonce:'0x0',yParity:'0x1',r:'0x'+'1'.repeat(64),s:'0x'+'2'.repeat(64)}];
const tx7702=baseTx({type:'0x4',authorizationList:AUTH});
const FIRM='all:firm_attested_function';
test('M1 EIP-7702 authorizationList with unresolved delegated frame: cannot_determine, delegated frame not positive',async()=>{
 const s=await scenario({frames:[{ta:[]},{ta:[0],codeOrigin:'eip7702_delegate',codeResolution:'unverified_runtime'}],t7:FIRM},{tx:tx7702});
 assert.equal(s.gate.positiveAllowed,true);
 assert.equal(s.display.aggregate,'cannot_determine');assert.equal(s.display.aggregateLabel,'Unable to verify complete coverage');
 assert.deepEqual(s.display.aggregateReasons,['EIP7702_DELEGATION_UNRESOLVED']);
 assert.equal(s.display.frames[1].positive,false);assert.equal(s.display.frames[1].coverageLabel,'Unable to verify');assert.ok(s.display.frames[1].displayReasons.includes('EIP7702_DELEGATION_UNRESOLVED'));
 const t=JSON.stringify(s.poa.summaryScreen(s.display,false));assert.doesNotMatch(t,/Review evidence available at stated scope/);
 assert.match(JSON.stringify(s.poa.whyScreen(s.display,false)),/EIP-7702 authorization and the delegated code was not resolved/);
});
test('M1 EIP-7702 authorizationList: Task 6 EIP7702_AUTH_CONTEXT_MISSING caps the aggregate even with exact delegated code',async()=>{
 const frame=await scenario({frames:[{ta:[],codeOrigin:'eip7702_delegate',codeResolution:'exact_runtime',reasonCodes:['EIP7702_AUTH_CONTEXT_MISSING']}],t7:FIRM},{tx:tx7702});
 assert.equal(frame.display.aggregate,'cannot_determine');
 const top=await scenario({frames:[{ta:[],codeOrigin:'eip7702_delegate',codeResolution:'exact_runtime'}],t7:FIRM,response:{reasonCodes:['EIP7702_AUTH_CONTEXT_MISSING']}},{tx:tx7702});
 assert.equal(top.display.aggregate,'cannot_determine');
 const empty=await scenario({frames:[{ta:[],codeOrigin:'eip7702_delegate',codeResolution:'unresolved'}],t7:FIRM},{tx:baseTx({authorizationList:[]})});
 assert.equal(empty.display.aggregate,'cannot_determine','an empty list still counts as present');
});
test('M1 EIP-7702 authorizationList with every delegated frame exact and no missing-context report keeps the Task 7 aggregate',async()=>{
 const s=await scenario({frames:[{ta:[]},{ta:[0],codeOrigin:'eip7702_delegate',codeResolution:'exact_runtime'}],t7:FIRM},{tx:tx7702});
 assert.equal(s.display.aggregate,'all_observed_frames_covered_at_stated_scope');assert.deepEqual(s.display.aggregateReasons,[]);assert.equal(s.display.counts.withApplicableEvidence,2);
});
