// SYNTHETIC, test-only per-call audit evidence (proof.callEvidence, poa-call-evidence-v1) over the 14 frames of the
// recorded production analysis FE/public/evidence/demos/analyses/aave-v3-supply-usdc.json. The firms, reports,
// hashes and quotes below are invented test values, not real audit evidence. The real values come from the analyzer.
import {readFileSync} from 'node:fs';
import {frameSelector} from '../../web/review-coverage.mjs';
export const AAVE_RECORD=JSON.parse(readFileSync(new URL('../../../frontend/public/evidence/demos/analyses/aave-v3-supply-usdc.json',import.meta.url),'utf8'));
export const FIRM_A='Synthetic Test Firm A',FIRM_B='Synthetic Test Firm B';
const scope=(firm,file,page)=>({kind:'scope',firm,title:'Synthetic test report '+firm.slice(-1),dateLabel:'January 2026',url:'https://example.invalid/synthetic-report-'+firm.slice(-1).toLowerCase()+'.pdf',documentSha256:'a'.repeat(64),reviewedCommit:'c'.repeat(40),reviewedVersion:null,
 file,basis:'scope-list',page,quote:'SYNTHETIC test quote naming '+file+' in the scope table.',quoteSha256:'d'.repeat(64),locator:'page '+page,runtimeHash:null});
const byte=firm=>({kind:'byte-match',firm,title:'Synthetic test report '+firm.slice(-1),dateLabel:null,url:'https://example.invalid/synthetic-report-'+firm.slice(-1).toLowerCase()+'.pdf',documentSha256:'b'.repeat(64),reviewedCommit:'e'.repeat(40),reviewedVersion:'v1',
 file:null,basis:null,page:null,quote:null,quoteSha256:null,locator:null,runtimeHash:'0x'+'f'.repeat(64)});
// Status per frame index: a mix of all four statuses (1 byte-match, 5 in-scope, 4 no-audit, 4 not-checked).
export const STATUS_PLAN=['in-scope','byte-match','in-scope','no-audit','no-audit','not-checked','in-scope','no-audit','not-checked','not-checked','in-scope','in-scope','not-checked','no-audit'];
const lower=v=>String(v??'').toLowerCase();
export function syntheticCallEvidence(proof){
 const calls=proof.traceFrames.map((f,i)=>{
  const status=STATUS_PLAN[i],c=proof.components.find(x=>lower(x.address)===lower(f.address)&&lower(x.context)===lower(f.context)&&lower(x.selector)===frameSelector(f));
  const file='src/Synthetic'+i+'.sol',sources=status==='byte-match'?[byte(FIRM_B),scope(FIRM_A,file,4)]:status==='in-scope'?[scope(FIRM_A,file,i+2)]:[];
  const label=c?.signature??frameSelector(f);
  return {index:f.index??i,depth:f.depth,callType:f.type,address:lower(f.address),context:lower(f.context),contractName:c?.name??'Unnamed contract',functionLabel:label,functionShort:label.split('(')[0],selector:frameSelector(f),success:f.success,
   protocolName:'Synthetic protocol',sourcePath:status==='not-checked'?null:file,status,firms:[...new Set(sources.map(s=>s.firm))],note:'SYNTHETIC test note for call '+(i+1)+'.',sources,sourcesOmitted:0};
 });
 const n=s=>calls.filter(c=>c.status===s).length;
 return {schemaVersion:'poa-call-evidence-v1',method:'poa-call-evidence-rules-v1',status:'AVAILABLE',reason:null,dataSha256:'9'.repeat(64),traceComplete:proof.traceComplete===true,
  release:{released:false,approvals:0,required:2},counts:{total:calls.length,byteMatch:n('byte-match'),inScope:n('in-scope'),noAudit:n('no-audit'),notChecked:n('not-checked')},
  reviewers:[...new Set(calls.flatMap(c=>c.firms))],calls,excluded:[]};
}
