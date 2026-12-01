import {test} from 'node:test';import assert from 'node:assert/strict';
import {scenario,noFirmInSummary} from './poa-helpers.mjs';
import {baseTx,wide,chain,frameIdOf} from './poa-mock-fixtures.mjs';
const FIRM='all:firm_attested_function';
// Every negative case: no positive aggregate, no "Firm-attested" text on the summary screen.
const negative=(s,code)=>{assert.equal(s.gate.positiveAllowed,false);if(code)assert.ok(s.gate.failures.includes(code),JSON.stringify(s.gate.failures));if(s.display){assert.notEqual(s.display.aggregate,'all_observed_frames_covered_at_stated_scope');assert.equal(s.display.counts.withApplicableEvidence,0);assert.ok(noFirmInSummary(s.poa,s.display));}};
test('baseline: a fully consistent MOCK preview with firm function scope passes every gate',async()=>{const s=await scenario({frames:wide(3),t7:FIRM});assert.equal(s.gate.status,'valid',JSON.stringify(s.gate.failures));assert.equal(s.gate.positiveAllowed,true);assert.equal(s.display.aggregate,'all_observed_frames_covered_at_stated_scope');});
test('T8-014 schemaVersion v999 is SCHEMA_INCOMPATIBLE',async()=>{const s=await scenario({t7:FIRM,response:{schemaVersion:'poa.tx-preview.response.v999'}});assert.equal(s.gate.status,'invalid');negative(s,'SCHEMA_INCOMPATIBLE');assert.equal(s.display,null);});
test('T8-015 inputHash of tx A rejected for tx B',async()=>{
 const a=await scenario({t7:FIRM},{tx:baseTx({data:'0xaaaaaaaa'})});
 const b=a.poa.normalizeSnapTx(baseTx({data:'0xbbbbbbbb'}),'eip155:1',{local:false});
 const g=a.poa.verifyPreview(a.body,{expected:b.expected,now:Date.now(),maxFrames:5000});
 assert.equal(g.status,'invalid');assert.deepEqual(g.failures,['INPUT_HASH_MISMATCH']);assert.equal(g.positiveAllowed,false);
});
test('T8-016 anchor chain differs: CHAIN_MISMATCH',async()=>{const s=await scenario({t7:FIRM,anchor:{chainId:'8453'}});assert.equal(s.gate.status,'invalid');negative(s,'CHAIN_MISMATCH');});
test('T8-017 reorgCheck reorged blocks positive',async()=>{for(const rc of ['reorged','not_checked']){const s=await scenario({t7:FIRM,anchor:{reorgCheck:rc}});negative(s,'ANCHOR_REORGED');assert.equal(s.display.aggregate,'cannot_determine');assert.match(s.display.frames[0].coverageLabel,/as of block 21000000, not current/);}});
test('T8-018 statePhase unknown blocks positive aggregate',async()=>{const s=await scenario({t7:FIRM,anchor:{statePhase:'unknown'}});negative(s,'STATE_PHASE_UNRELIABLE');const u=await scenario({t7:FIRM,anchor:{tracerStateSemantics:'unverified'}});negative(u,'STATE_PHASE_UNRELIABLE');});
test('T8-019 duplicate frameIds: FRAME_TREE_INVALID',async()=>{const s=await scenario({frames:wide(3),t7:FIRM,mutate:b=>{b.frames[2].frameId=b.frames[1].frameId;}});negative(s);assert.ok(s.gate.failures.includes('FRAME_TREE_INVALID')||s.gate.failures.includes('TASK7_NOT_JOINED'));assert.equal(s.display.treeValid,false);});
test('T8-020 parent cycle A->B->A: FRAME_TREE_INVALID',async()=>{const s=await scenario({frames:chain(3),t7:FIRM,mutate:b=>{b.frames[1].parentFrameId=b.frames[2].frameId;}});negative(s,'FRAME_TREE_INVALID');assert.equal(s.display.treeValid,false);});
test('T8-021 counts.observedEvmFrames != rows: FRAME_COUNT_MISMATCH',async()=>{const s=await scenario({frames:wide(4),t7:FIRM,mutate:b=>{b.counts.observedEvmFrames=6;}});negative(s,'FRAME_COUNT_MISMATCH');const {countsLine}=s.poa;assert.match(countsLine(s.display),/Call tree incomplete; observed 4/);});
test('T8-022 Task7 previewId differs: not joined',async()=>{const s=await scenario({t7:FIRM,mutate:b=>{b.coverageResult.previewId='pv_other';}});negative(s,'TASK7_NOT_JOINED');assert.equal(s.gate.task7,undefined);assert.equal(s.display.aggregate,'evidence_unmatched');});
test('T8-023 Task7 blockHash differs: not joined',async()=>{const s=await scenario({t7:FIRM,mutate:b=>{b.coverageResult.observedAt.blockHash='0x'+'99'.repeat(32);}});negative(s,'TASK7_NOT_JOINED');assert.equal(s.gate.task7,undefined);
 const f=await scenario({frames:wide(2),t7:FIRM,mutate:b=>{b.coverageResult.results[1].frameIds=[frameIdOf('pv_x',[0])];}});negative(f,'TASK7_NOT_JOINED');});
test('T8-025 EVIDENCE_POINTER_STALE / atomic false / validUntil passed: no positive',async()=>{
 negative(await scenario({t7:FIRM,response:{reasonCodes:['EVIDENCE_POINTER_STALE']}}),'EVIDENCE_STALE');
 negative(await scenario({t7:{results:[{frames:[0],verdict:'firm_attested_function'}],snapshot:{atomic:false}}}),'EVIDENCE_STALE');
 negative(await scenario({t7:{results:[{frames:[0],verdict:'firm_attested_function'}],snapshot:{validUntilMs:1}}}),'EVIDENCE_STALE');
 negative(await scenario({t7:{results:[{frames:[0],verdict:'firm_attested_function'}],snapshot:{canonical:'reorged'}}}),'EVIDENCE_STALE');
});
test('T8-026 watchFreshnessState unknown: no positive',async()=>{for(const w of ['unknown','stale']){const s=await scenario({t7:{results:[{frames:[0],verdict:'firm_attested_function'}],snapshot:{watchFreshnessState:w}}});negative(s,'FRESHNESS_NOT_CURRENT');assert.equal(s.display.task7.historyOnly,true);}});
test('T8-028 partial_frames: cannot_determine',async()=>{const s=await scenario({frames:wide(3),t7:FIRM,response:{completeness:'partial_frames',reasonCodes:['CALL_TREE_INCOMPLETE']}});negative(s,'TRACE_PARTIAL');assert.equal(s.display.aggregate,'cannot_determine');assert.match(s.poa.countsLine(s.display),/Call tree incomplete; observed 3/);});
test('T8-029 no_trusted_trace: no execution claim',async()=>{const s=await scenario({frames:[],response:{completeness:'no_trusted_trace'},mutate:b=>{b.counts.observedEvmFrames=0;}});negative(s,'NO_TRUSTED_TRACE');assert.match(s.poa.countsLine(s.display),/incomplete; observed 0/);assert.equal(s.poa.topFunction(s.display),'No execution observed');});
test('T8-030 fence active (Task6 blocked_by_change_fence or Task7 fences) blocks positive',async()=>{
 const a=await scenario({response:{coverageEvaluation:'blocked_by_change_fence',reasonCodes:['TASK5_FENCE_ACTIVE']}});negative(a,'CHANGE_FENCE');
 const b=await scenario({t7:{results:[{frames:[0],verdict:'firm_attested_function'}],snapshot:{fences:['fence:dep:root']}}});negative(b,'CHANGE_FENCE');assert.match(b.display.frames[0].coverageLabel,/not current/);
 const why=JSON.stringify(b.poa.whyScreen(b.display,false));assert.match(why,/change fence active/);
});
test('T8-019 T8-020 a frame tree with wrong frameId hash or depth is invalid (client re-derivation, D-9)',async()=>{
 negative(await scenario({frames:wide(2),t7:FIRM,mutate:b=>{b.frames[1].depth=3;}}),'FRAME_TREE_INVALID');
 negative(await scenario({frames:wide(3),mutate:b=>{[b.frames[1],b.frames[2]]=[b.frames[2],b.frames[1]];}}),'FRAME_TREE_INVALID');
});
test('T8-078 more than 5000 frames rejected as incomplete',async()=>{const s=await scenario({frames:wide(5001)});negative(s,'FRAME_LIMIT_EXCEEDED');});
// Review follow-up L4: the join also checks Task 7 parentFrameIds and frameCounts.observed against Task 6.
test('L4 Task 7 parentFrameIds or frameCounts.observed differ from Task 6: TASK7_NOT_JOINED',async()=>{
 negative(await scenario({frames:wide(3),t7:FIRM,mutate:b=>{b.coverageResult.results[2].parentFrameIds=[b.frames[1].frameId];}}),'TASK7_NOT_JOINED');
 negative(await scenario({frames:wide(2),t7:FIRM,mutate:b=>{b.coverageResult.results[0].parentFrameIds=[b.frames[1].frameId];}}),'TASK7_NOT_JOINED');
 // A length mismatch is already a Task 7 schema failure.
 negative(await scenario({frames:wide(2),t7:FIRM,mutate:b=>{b.coverageResult.results[1].parentFrameIds=[];}}),'TASK7_INVALID');
 negative(await scenario({frames:wide(2),t7:FIRM,mutate:b=>{b.coverageResult.results[1].parentFrameIds=[null];}}),'TASK7_NOT_JOINED');
 negative(await scenario({frames:wide(3),t7:FIRM,mutate:b=>{b.coverageResult.frameCounts.observed=4;}}),'TASK7_NOT_JOINED');
 const ok=await scenario({frames:wide(3),t7:FIRM});assert.equal(ok.gate.positiveAllowed,true);
});
