import {test} from 'node:test';import assert from 'node:assert/strict';
import {loadPoa} from './poa-load.mjs';
import {buildPreview,baseTx,wide} from './poa-mock-fixtures.mjs';
// Measured local timings (this machine, node, no MetaMask). Printed as PERF lines; never asserted against targets.
const pct=(xs,p)=>{const s=[...xs].sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.floor(p*s.length))];};
async function measure(frames,runs=30){
 const poa=await loadPoa();const n=poa.normalizeSnapTx(baseTx(),'eip155:1',{local:false});const now=Date.now();
 const body=buildPreview(n.expected,{frames:wide(frames),t7:'all:firm_attested_function'},now);const text=JSON.stringify(body);
 const first=[],page=[];let display;
 for(let i=0;i<runs;i++){let t=performance.now();const g=poa.verifyPreview(JSON.parse(text),{expected:n.expected,now,maxFrames:5000});display=poa.toDisplay(g,{chainCaip2:'eip155:1',chainName:'Ethereum'});poa.summaryScreen(display,false);first.push(performance.now()-t);
  t=performance.now();poa.treeScreen(display,i%Math.ceil(frames/10),10,false);poa.frameScreen(display.frames[i%frames],false);page.push(performance.now()-t);}
 const r={frames,bytes:text.length,firstRender:{p50:+pct(first,0.5).toFixed(2),p95:+pct(first,0.95).toFixed(2)},pageAndFrame:{p50:+pct(page,0.5).toFixed(3),p95:+pct(page,0.95).toFixed(3)},runs};
 console.log('PERF '+JSON.stringify(r));return {r,display,poa};
}
test('T8-077 100-frame: report p50/p95 of verify+present+render',async()=>{for(const f of [1,20])await measure(f);const {r}=await measure(100);assert.equal(r.runs,30);});
test('T8-078 500-frame pressure: time recorded; navigable via 50 pages; 5001 frames rejected as incomplete',async()=>{
 const {display,poa}=await measure(500);const seen=new Set();for(let p=0;p<50;p++)for(const row of poa.treePage(display,p,10).rows)seen.add(row.index);assert.equal(seen.size,500);
 const n=poa.normalizeSnapTx(baseTx(),'eip155:1',{local:false});const g=poa.verifyPreview(buildPreview(n.expected,{frames:wide(5001)}),{expected:n.expected,now:Date.now(),maxFrames:5000});
 assert.ok(g.failures.includes('FRAME_LIMIT_EXCEEDED'));assert.equal(g.positiveAllowed,false);});
