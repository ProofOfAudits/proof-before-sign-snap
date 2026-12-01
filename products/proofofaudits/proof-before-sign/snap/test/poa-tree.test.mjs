import {test} from 'node:test';import assert from 'node:assert/strict';
import {scenario} from './poa-helpers.mjs';
import {wide,chain,claim} from './poa-mock-fixtures.mjs';
import {textOf,buttonNames} from './poa-load.mjs';
test('T8-047 three frames same evidence key: three rows',async()=>{
 const s=await scenario({frames:wide(4),t7:{results:[{frames:[0],verdict:'firm_attested_function'},{frames:[1,2,3],verdict:'firm_attested_function',claims:[claim()]}]}});
 const p=s.poa.treePage(s.display,0,10);assert.equal(p.rows.length,4);assert.equal(p.total,4);
 assert.deepEqual(p.rows.map(r=>r.ordinal),['1','1.1','1.2','1.3']);assert.ok(p.rows.slice(1).every(r=>r.scope==='Firm-attested function scope'));
 assert.equal(s.display.counts.withApplicableEvidence,4);assert.match(s.poa.countsLine(s.display),/^4 observed EVM frames/);
});
test('T8-051 static_reachable_only never a tree row or execution count',async()=>{
 const s=await scenario({frames:[{ta:[],sourceAttributions:[{kind:'static_reachable_only',functionId:'fn:_recalculate',proofRefs:[]},{kind:'pc_source_attributed',functionId:'fn:_update',proofRefs:['p']}]}]});
 const p=s.poa.treePage(s.display,0,10);assert.equal(p.rows.length,1);assert.equal(s.display.observedCount,1);assert.doesNotMatch(JSON.stringify(p.rows),/_recalculate/);
 const src=s.poa.sourceRegions(s.display.frames[0]);assert.equal(src[0].label,'Static reachable only, NOT observed');
});
test('T8-054 depth 25 ordinals and parents exact; pagination',async()=>{
 const s=await scenario({frames:chain(26)});assert.equal(s.gate.treeValid,true);
 const all=[0,1,2].flatMap(n=>s.poa.treePage(s.display,n,10).rows);assert.equal(all.length,26);
 assert.equal(all[25].ordinal,'1'+'.1'.repeat(25));assert.equal(all[25].indent,6,'indent capped, ordinal exact');
 for(let i=1;i<26;i++)assert.equal(s.display.frames[i].frame.parentFrameId,s.display.frames[i-1].frame.frameId);
 const last=s.poa.treeScreen(s.display,2,10,false);assert.match(textOf(last),/Frames 21-26 of 26 · page 3 of 3/);assert.ok(buttonNames(last).includes('poa8:prev'));assert.ok(!buttonNames(last).includes('poa8:next'));
});
test('T8-055 100 frames all reachable via 10 pages',async()=>{
 const s=await scenario({frames:wide(100)});const seen=new Set();
 for(let n=0;n<10;n++){const ui=s.poa.treeScreen(s.display,n,10,false);for(const b of buttonNames(ui))if(b.startsWith('poa8:frame:'))seen.add(Number(b.slice(11)));}
 assert.equal(seen.size,100);assert.deepEqual([...seen].sort((a,b)=>a-b),[...Array(100).keys()]);assert.equal(s.poa.treePage(s.display,99,10).page,9,'clamped');
});
