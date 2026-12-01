import {test} from 'node:test';import assert from 'node:assert/strict';
import {walletReviewModel,reviewPage,reviewNavigation,walletActivityFact,activityLine} from '../../web/wallet-review-view.mjs';
import {reviewCoverage} from '../../web/review-coverage.mjs';
import {readProofFixture,syntheticFullyCovered} from './dev-runtime-signer.mjs';
// Pure wallet review model over the recorded real mainnet Aave V3 borrow (33 frames, 32 components).
const recorded=readProofFixture('aave-v3-pool-borrow').proof;
const clone=v=>JSON.parse(JSON.stringify(v));
const pageRows=(proof,section)=>{const first=walletReviewModel(proof,{section});const all=[];for(let p=0;p<first.pages;p++)all.push(...reviewPage(first,{section,page:p}).rows);return {first,all};};
test('summary is verdict-first and identical to the shared classifier',()=>{
 const m=walletReviewModel(recorded,{issuedAt:'2026-10-18T00:00:00.000Z',now:Date.parse('2026-10-18T00:00:07.000Z')}),rc=reviewCoverage(recorded);
 assert.deepEqual(Object.keys(m.summary).slice(0,4),['verdict','label','explanation','reason']);
 assert.equal(m.summary.verdict,rc.verdict);assert.deepEqual(m.summary.counts,rc.counts);assert.equal(m.summary.verdict,'UNKNOWN');
 assert.equal(m.summary.countsLine,'33 observed frames · 32 assessed · 0 covered · 0 changed · 0 excluded · 32 unknown · 0 unresolved');
 assert.equal(m.summary.checkedBlockLine,'Checked block 26217404 · 0xfdc8c69f…fab35f');assert.equal(m.summary.freshness,'Evidence issued 7 s ago · 2026-10-18T00:00:00.000Z');
 assert.equal(m.section,'summary');assert.deepEqual(m.rows,[]);assert.deepEqual(m.warnings,[]);
 assert.deepEqual(walletReviewModel(recorded,{issuedAt:'2026-10-18T00:00:00.000Z',now:Date.parse('2026-10-18T00:00:07.000Z')}),m,'deterministic');
 assert.deepEqual(recorded,readProofFixture('aave-v3-pool-borrow').proof,'proof not mutated');
 assert.equal(walletReviewModel(recorded).summary.freshness.startsWith('Evidence issue time not established'),true);
});
test('Calls pagination covers all 33 frames in order; pages clamp and navigation is deterministic',()=>{
 const {first,all}=pageRows(recorded,'calls');
 assert.equal(first.pages,7);assert.equal(first.rows.length,5);assert.equal(reviewPage(first,{section:'calls',page:6}).rows.length,3);
 assert.deepEqual(all.map(r=>Number(r.lines[0].match(/^#([0-9]+) /)[1])),Array.from({length:33},(_,i)=>i+1));
 assert.equal(reviewPage(first,{section:'calls',page:99}).page,6);assert.equal(reviewPage(first,{section:'calls',page:-3}).page,0);
 assert.match(all[1].title,/^↳ PoolInstance\.borrow\(address,uint256,uint256,uint16,address\)$/);
 assert.match(all[1].lines[2],/^Proxy 0x8787…a4e2 → implementation 0x728a…03cf · ERC1967 resolved$/);
 assert.equal(all.filter(r=>/ · DELEGATECALL · /.test(r.lines[0])).length,11);assert.equal(all.filter(r=>/ · STATICCALL · /.test(r.lines[0])).length,17);
 let nav=reviewNavigation(first,'poa-review-next');assert.equal(nav.page,1);
 for(let i=0;i<10;i++)nav=reviewNavigation(nav,'poa-review-next');assert.equal(nav.page,6);
 nav=reviewNavigation(nav,'poa-review-calls');assert.equal(nav.section,'summary','clicking the open section closes it');
 nav=reviewNavigation(nav,'poa-review-evidence');assert.deepEqual([nav.section,nav.page,nav.pages],['evidence',0,7]);
 assert.equal(reviewNavigation(nav,'poa-review-bogus'),null);assert.equal(reviewNavigation(nav,'poa-feedback-up'),null);
});
const callFact=(c,extra)=>({context:c.context,address:c.address,selector:c.selector,runtimeHash:c.codeHash,disclosure:'Confirmed mainnet traces in the indexed scope.',lastIndexerUpdate:'2026-10-18T00:00:00Z',
 indexedRange:{low:26210000,high:26217404},window:{fromBlock:26210230,toBlock:26217404,fromTime:'2026-10-17T00:00:00Z',toTime:'2026-10-18T00:00:00Z'},lastInvocation:{block:26217404,txHash:'0x'+'cd'.repeat(32),timestamp:1792281600},...extra});
test('24h activity: NOT INDEXED and PARTIAL DATA are explicit; direct-only COMPLETE is shown as PARTIAL DATA; never a bare count',()=>{
 const proof=clone(recorded),[a,b,c,d,e]=proof.components;
 proof.callActivity=[
  callFact(a,{completeness:'COMPLETE',transactions24h:1,invocations24h:3,relevantTransactions:{discovered:4,indexed:4}}),
  callFact(b,{completeness:'PARTIAL_DATA',reason:'trace_budget_exhausted',transactions24h:2,invocations24h:2,relevantTransactions:{discovered:9,indexed:5}}),
  {context:c.context,address:c.address,selector:c.selector,completeness:'NOT_INDEXED',reason:'not_in_indexed_scope',disclosure:'x'},
  // A COMPLETE claim with unindexed relevant transactions is not shown as a count.
  callFact(e,{completeness:'COMPLETE',transactions24h:5,invocations24h:5,relevantTransactions:{discovered:6,indexed:5}})];
 proof.onchainActivity=[{context:d.context,address:d.address,selector:d.selector,codeHash:d.codeHash,activity:{available:true,scope:'TOP_LEVEL_SELECTOR',today:4,last7d:10,daily:[1,1,1,1,1,1,4],indexedThrough:'2026-10-18T00:00:00Z',stale:false,disclosure:'Top-level only.'}}];
 const {all}=pageRows(proof,'activity');assert.equal(all.length,32);
 assert.equal(all[0].lines[0],'1 tx · 3 calls in 24h · PARTIAL DATA (indexed 4 of 4 direct tx, blocks 26210230-26217404) · direct transactions only, internal calls via routers/Safes not indexed');
 assert.equal(all[0].tone,'muted');
 assert.match(all[0].lines[1],/^Last call block 26217404 · tx 0xcdcdcdcd…cdcdcd · 2026-/);assert.match(all[0].lines[2],/^Indexed blocks 26210000-26217404 · indexer updated 2026-10-18T00:00:00.000Z/);
 assert.equal(all[1].lines[0],'2 tx · 2 calls in 24h · PARTIAL DATA (indexed 5 of 9 direct tx, blocks 26210230-26217404) · trace budget exhausted');
 assert.equal(all[2].lines[0],'NOT INDEXED · not in indexed scope');
 // The older UTC-day top-level fact has no block range or indexed-vs-discovered ratio: 24h is NOT INDEXED and
 // the UTC-day count is a separately labelled fact.
 assert.equal(all[3].lines[0],'NOT INDEXED · trailing 24h not indexed');
 assert.equal(all[3].lines[1],'Separate fact, not a 24h count: 4 top-level tx this UTC day through 2026-10-18T00:00:00.000Z · PARTIAL DATA · nested calls, indexed block range and indexed-vs-discovered not established');
 assert.equal(all[4].lines[0],'NOT INDEXED · activity evidence not established');
 assert.equal(all[5].lines[0],'NOT INDEXED · 24h activity not indexed for this call');
 for(const row of all)assert.match(row.lines[0],/^(NOT INDEXED|PARTIAL DATA) · |· PARTIAL DATA \(indexed [0-9]+ of [0-9]+ direct tx, blocks [0-9]+-[0-9]+\)/);
 // Validator contract used by FEAT-003.
 assert.equal(walletActivityFact(callFact(a,{completeness:'PARTIAL_DATA',transactions24h:1,invocations24h:1,relevantTransactions:{discovered:2,indexed:1}})),null,'PARTIAL_DATA needs a reason');
 assert.equal(walletActivityFact(callFact(a,{completeness:'COMPLETE',transactions24h:1,invocations24h:1,relevantTransactions:{discovered:1,indexed:1},indexedRange:undefined})),null,'counts need an indexed range');
 assert.equal(walletActivityFact({completeness:'MOSTLY'}),null);
 // The indexer's own direct-only fact renders the same line as a legacy COMPLETE fact.
 assert.equal(activityLine(walletActivityFact(callFact(a,{completeness:'PARTIAL_DATA',reason:'direct_transactions_only',transactions24h:1,invocations24h:3,relevantTransactions:{discovered:4,indexed:4}}))),all[0].lines[0]);assert.equal(activityLine(null),'NOT INDEXED · 24h activity not indexed for this call');
 assert.equal(walletActivityFact({activity:{available:false,reason:'? History not indexed yet'}}).status,'NOT_INDEXED');
 // /analyze always attaches callActivity (NOT_INDEXED fallback): the UTC-day fact stays visible beside it.
 const both=clone(recorded),[x]=both.components;
 both.callActivity=[{context:x.context,address:x.address,selector:x.selector,completeness:'NOT_INDEXED',reason:'activity_index_not_configured',disclosure:'A missing count is not zero.'}];
 both.onchainActivity=[{context:x.context,address:x.address,selector:x.selector,codeHash:x.codeHash,activity:{available:true,scope:'TOP_LEVEL_SELECTOR',today:2,last7d:2,daily:[0,0,0,0,0,0,2],indexedThrough:'2026-10-18T00:00:00Z',stale:false,disclosure:'Top-level only.'}}];
 const row=pageRows(both,'activity').all[0];
 assert.deepEqual(row.lines,['NOT INDEXED · activity index not configured','Separate fact, not a 24h count: 2 top-level tx this UTC day through 2026-10-18T00:00:00.000Z · PARTIAL DATA · nested calls, indexed block range and indexed-vs-discovered not established','A missing count is not zero.','Top-level only.']);
});
test('function names transfer only to a proxy entry, never by a bare selector match across contracts',()=>{
 const proof=clone(recorded),verified=proof.components[1];
 // Synthetic unverified contract called from the root whose selector collides with PoolInstance.borrow.
 const spoof='0x'+'5'.repeat(40);
 proof.traceFrames.push({...proof.traceFrames[2],address:spoof,context:spoof,type:'CALL',input:verified.selector+'00',index:33,parentIndex:0,path:'0.99',depth:1,codePresent:true});
 proof.components.push({address:spoof,context:spoof,selector:verified.selector,signature:null,name:'UnverifiedContract',callType:'CALL',state:'UNKNOWN',coverageLevel:'REVIEW_NOT_CONFIRMED',codeHash:'0x'+'e'.repeat(64)});proof.total++;
 const calls=pageRows(proof,'calls').all,evidence=pageRows(proof,'evidence').all;
 assert.equal(calls[0].title,'InitializableImmutableAdminUpgradeabilityProxy.borrow(address,uint256,uint256,uint16,address)','proxy entry borrows from its DELEGATECALL child');
 assert.equal(calls[33].title,'↳ UnverifiedContract.'+verified.selector);assert.equal(evidence.at(-1).title,'UnverifiedContract.'+verified.selector);
 // Without parent links (older proofs) nothing is borrowed.
 const flat=clone(recorded);for(const f of flat.traceFrames)delete f.parentIndex;flat.decoded=null;
 assert.equal(pageRows(flat,'calls').all[0].title,'InitializableImmutableAdminUpgradeabilityProxy.'+verified.selector);
});
test('an unconfirmed proxy routing read is labelled as such and does not change the verdict',()=>{
 const proof=clone(recorded);proof.executionGraph.nodes[1].routing={...proof.executionGraph.nodes[1].routing,status:'UNRESOLVED',reason:'routing_observation_budget'};
 const m=walletReviewModel(proof,{section:'calls'});
 assert.deepEqual([m.summary.verdict,m.summary.counts],[walletReviewModel(recorded).summary.verdict,walletReviewModel(recorded).summary.counts]);
 assert.equal(m.rows[1].lines[2],'Proxy 0x8787…a4e2 → implementation 0x728a…03cf · ERC1967 routing not confirmed · executed code identified from the trace');
});
test('FULLY coverage never hides a weaker overall check',()=>{
 const covered=syntheticFullyCovered(recorded);
 const m=walletReviewModel(covered);assert.equal(m.summary.verdict,'FULLY_REVIEW_COVERED');
 assert.equal(m.warnings[0],'⚠ Overall check is not VERIFIED (live analysis) · current review for every node · reviewed code alone does not establish the whole check');
 const custom=clone(covered);custom.state='VERIFIED';custom.policy={...custom.policy,failedGates:[]};custom.reasons=['unsupported_proxy_pattern'];
 assert.equal(walletReviewModel(custom).warnings[0],'⚠ Overall check is VERIFIED with failed gates · unsupported proxy pattern · reviewed code alone does not establish the whole check');
 const clean=clone(custom);clean.reasons=[];assert.deepEqual(walletReviewModel(clean).warnings,[]);
});
test('unresolved frames and an incomplete path are listed with reasons and force INCOMPLETE',()=>{
 const proof=clone(recorded),gone=proof.components.splice(5,1)[0];proof.total=proof.components.length;proof.traceComplete=false;proof.traceCompleteness={...proof.traceCompleteness,status:'TRUNCATED',limitations:['frame_limit_exceeded']};
 const m=walletReviewModel(proof,{section:'unresolved'});
 assert.equal(m.summary.verdict,'INCOMPLETE');assert.equal(m.summary.counts.unresolved,1);
 assert.ok(m.warnings.includes('? 1 unresolved call path · open Unresolved'));assert.ok(m.warnings.includes('? Complete execution path not established'));
 const frames=recorded.traceFrames.map((f,i)=>[f,i+1]).filter(([f])=>f.address===gone.address&&f.context===gone.context&&f.input.slice(0,10)===gone.selector).map(([,n])=>n);
 assert.deepEqual(m.rows.map(r=>r.title.replace(/^(↳ )+/,'')).slice(0,1),[gone.name+'.'+(gone.signature??gone.selector)]);
 assert.equal(m.rows[0].lines[0].startsWith('Frames #'+frames.join(', #')),true);assert.equal(m.rows[0].lines[1],'Unresolved: no matching assessed component (code not assessed)');
 assert.equal(m.rows.at(-1).title,'Execution path incomplete');assert.match(m.rows.at(-1).lines.join(' '),/frame limit exceeded/);
 assert.match(m.summary.reason,/no matching assessed component/);
 const calls=pageRows(proof,'calls').all;assert.match(calls[frames[0]-1].lines[1],/^UNRESOLVED: no matching assessed component$/);
});
test('change history lists continuity, relevant changes and changed components; CHANGED warning is independent',()=>{
 const proof=clone(recorded),c=proof.components[1];
 Object.assign(c,{state:'CHANGED',currentMatch:'CHANGED',reason:'Implementation differs from the reviewed version.',previousReview:{id:'synthetic-prev',auditor:'Synthetic auditor',report:'https://example.invalid/r',implementation:'0x'+'1'.repeat(40),runtimeHash:'0x'+'a'.repeat(64)}});
 proof.sinceReview={schemaVersion:'poa_since_review_v1',state:'BROKEN',freshness:'FRESH',checkedThrough:{number:'0x1900bbc',hash:proof.block.hash},monitoringStartedAt:'2026-10-01T00:00:00Z',transactionImpact:'AFFECTS_THIS_TRANSACTION',historyComplete:false,coverageBasis:'BLOCK_END_OBSERVATIONS_ONLY',
  relevantChanges:[{kind:'IMPLEMENTATION_CHANGED',dimension:'CODE',deployment:c.context,timeQuality:'BLOCK_BOUNDARY_PROVEN',firstObservedAt:'2026-10-10T00:00:00Z',blockNumber:'0x18f0000',boundary:{fromBlock:'26148863',toBlock:'26148864'}}],limitations:[]};
 proof.presentationFacts=[{context:c.context,address:c.address,selector:c.selector,codeHash:c.codeHash,change:{firstObservedAt:'2026-10-10T00:00:00Z',firstObservedBlock:'26148864'}}];
 const m=walletReviewModel(proof,{section:'history'});
 assert.equal(m.summary.changedWarning,true);assert.equal(m.summary.verdict,'UNKNOWN','CHANGED is a warning, not a verdict');
 assert.match(m.warnings[0],/^⚠ CHANGED · 1 component differs from the reviewed version: PoolInstance\.borrow/);
 assert.match(m.summary.reason,/^PoolInstance\.borrow\(address,uint256,uint256,uint16,address\): Implementation differs/);
 assert.deepEqual(m.rows.map(r=>r.title),['Continuity · broken','implementation changed · code','Review gap opened · PoolInstance.borrow(address,uint256,uint256,uint16,address)','PoolInstance.borrow(address,uint256,uint256,uint16,address) changed since review']);
 assert.match(m.rows[0].lines[0],/checked through block 26217404/);assert.match(m.rows[1].lines.join(' '),/Between blocks 26148863 and 26148864/);
 const evidence=walletReviewModel(proof,{section:'evidence'}).rows[1].lines;
 assert.ok(evidence.includes('Change: implementation 0x1111…1111 → 0x728a…03cf'));assert.ok(evidence.some(l=>l.startsWith('Audit: Synthetic auditor')));
 assert.deepEqual(walletReviewModel(recorded,{section:'history'}).rows,[]);
});
