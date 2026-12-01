import {test} from 'node:test';import assert from 'node:assert/strict';
import {scenario} from './poa-helpers.mjs';
import {A,RUNTIME,claim} from './poa-mock-fixtures.mjs';
import {elements,textOf} from './poa-load.mjs';
const rows=(s,i=0)=>Object.fromEntries(s.poa.frameDetail(s.display.frames[i]).map(r=>[r.label,r]));
const fr=(o)=>({kind:'exact_verified_abi_selector_match',canonicalSignature:'deposit(uint256)',selector:'0x12345678',confidenceReasons:[],proofRefs:[],...o});
test('T8-045 reverted frame with review: execution and scope separate',async()=>{const s=await scenario({frames:[{ta:[],execution:'reverted',effectsCommitted:'no',error:'execution reverted'}],t7:'all:firm_attested_function',response:{outcome:'revert'}});
 const r=rows(s);assert.equal(r.Execution.value,'Reverted');assert.equal(r['Effects committed'].value,'no');assert.equal(r['Audit scope'].value,'Firm-attested function scope');});
test('T8-046 DELEGATECALL code and storage addresses distinct',async()=>{const s=await scenario({frames:[{ta:[]},{ta:[0],callType:'DELEGATECALL',from:A.proxy,to:A.impl,codeAddress:A.impl,storageContextAddress:A.proxy,logicalRootAddress:A.proxy}]});
 const r=rows(s,1);assert.equal(r['Executed code'].copy,A.impl);assert.equal(r['Storage context'].copy,A.proxy);assert.equal(r['Original target'].copy,A.impl);assert.equal(r['Root context'].copy,A.proxy);assert.ok(r['Proxy context']);
 assert.match(s.poa.treePage(s.display,0,10).rows[1].text,/code 0x3333…3333 · storage 0x2222…2222/);});
test('T8-048 candidate_signature_only marked unverified',async()=>{const s=await scenario({frames:[{ta:[],functionResolution:fr({kind:'candidate_signature_only',canonicalSignature:'withdraw(uint256)'})}]});
 assert.equal(s.display.frames[0].functionLabel,'Candidate (unverified): withdraw(uint256)');assert.equal(s.display.frames[0].functionKind,'candidate_only');assert.equal(s.poa.topFunction(s.display),'Candidate (unverified): withdraw(uint256)');
 const n=await scenario({frames:[{ta:[],functionResolution:{kind:'none',confidenceReasons:[],proofRefs:[]}}]});assert.equal(n.display.frames[0].functionLabel,'Unknown selector 0x12345678');});
test('T8-049 pc_source_attributed not counted as proven entry',async()=>{const s=await scenario({frames:[{ta:[],sourceAttributions:[{kind:'pc_source_attributed',functionId:'fn:_updateRates',pcRanges:[{fromPc:1,toPc:9}],proofRefs:['p1']}]}]});
 const src=s.poa.sourceRegions(s.display.frames[0]);assert.equal(src[0].label,'Source region (entry not proven)');assert.notEqual(src[0].label,'Internal entry proven');assert.equal(s.display.observedCount,1);});
test('T8-050 internal_entry_observed labelled Internal entry proven',async()=>{const s=await scenario({frames:[{ta:[],sourceAttributions:[{kind:'internal_entry_observed',functionId:'fn:_accrue',proofRefs:['p1']},{kind:'pc_source_attributed',functionId:'fn:_x',proofRefs:[]}]}]});
 const src=s.poa.sourceRegions(s.display.frames[0]);assert.equal(src[0].label,'Internal entry proven');assert.notEqual(src[0].label,src[1].label);assert.match(textOf(s.poa.sourceScreen(s.display.frames[0],false)),/not counted as executed calls/);});
test('T8-052 CREATE then CALL: frame_created code identity or unknown',async()=>{const s=await scenario({frames:[{ta:[]},{ta:[0],callType:'CREATE',codeOrigin:'frame_created',runtimeHash:undefined,codeResolution:'unresolved',selector:undefined,functionResolution:{kind:'none',confidenceReasons:[],proofRefs:[]}},{ta:[1],codeOrigin:'frame_created',runtimeHash:RUNTIME}]});
 const c=rows(s,1);assert.equal(c['Code origin'].value,'Code created in this transaction');assert.equal(c['Created code'].value,'Frame-time code identity unknown');assert.equal(c['Runtime hash'].value,'unknown');assert.equal(s.display.frames[1].functionLabel,'Contract creation');
 const k=rows(s,2);assert.equal(k['Runtime hash'].copy,RUNTIME);});
test('T8-052 EIP-7702 delegated code unresolved is explicit uncertainty',async()=>{const s=await scenario({frames:[{ta:[],codeOrigin:'eip7702_delegate',codeResolution:'unresolved',reasonCodes:['EIP7702_AUTH_CONTEXT_MISSING']}]});const r=rows(s);assert.match(r['EIP-7702'].value,/no earlier review is borrowed/);});
test('T8-053 child returned, ancestor reverted: Effects committed no',async()=>{const s=await scenario({frames:[{ta:[],execution:'reverted',effectsCommitted:'no'},{ta:[0],execution:'returned',revertedAncestor:true,effectsCommitted:'yes'}]});
 const r=rows(s,1);assert.equal(r.Execution.value,'Returned');assert.equal(r['Reverted ancestor'].value,'yes');assert.equal(r['Effects committed'].value,'no');});
test('T8-058 malformed decodedArgs render safely, no exact name claim',async()=>{
 const s=await scenario({frames:[{ta:[],functionResolution:fr({decodedArgs:[1,{a:'x'}]})}]});assert.notEqual(s.gate.status,'invalid');
 const d=s.display.frames[0];const bad={...d,frame:{...d.frame,functionResolution:{...d.frame.functionResolution,decodedArgs:[()=>1]}}};
 const p=s.poa.toDisplay({...s.gate,preview:{...s.gate.preview,frames:[bad.frame]}},{chainCaip2:'eip155:1',chainName:'Ethereum'});
 assert.equal(p.frames[0].functionLabel,'Function identity unresolved (arguments invalid)');assert.equal(p.frames[0].functionKind,'unknown');
 assert.equal(Object.fromEntries(s.poa.frameDetail(p.frames[0]).map(r=>[r.label,r])).Arguments.value,'Arguments could not be displayed');
 assert.equal(s.poa.boundedArgs([1n]),null);assert.equal(s.poa.boundedArgs('x'),null);
});
test('T8-068 huge nested args bounded; console never called',async()=>{
 const calls=[];const saved={};for(const k of ['log','info','warn','error','debug'])(saved[k]=console[k],console[k]=(...a)=>calls.push(a));
 try{
  const deep=[[[[['deep']]]]];const huge=Array.from({length:500},(_,i)=>'v'.repeat(300)+i);
  const s=await scenario({frames:[{ta:[],functionResolution:fr({decodedArgs:[huge,deep,{k:'y'.repeat(1000)}]})}]});
  const r=rows(s);assert.ok(r.Arguments.value.length<=620,String(r.Arguments.value.length));assert.match(r.Arguments.value,/shortened/);assert.doesNotMatch(r.Arguments.value,/deep/);
  s.poa.frameScreen(s.display.frames[0],false);
 }finally{for(const k of Object.keys(saved))console[k]=saved[k];}
 assert.equal(calls.length,0);
});
test('T8-070 Copyable runtimeHash value is full 66 chars',async()=>{const s=await scenario({frames:[{ta:[]}]});const ui=s.poa.frameScreen(s.display.frames[0],false);
 const vals=elements(ui,'Copyable').map(c=>c.props.value);assert.ok(vals.includes(RUNTIME));assert.equal(RUNTIME.length,66);assert.ok(vals.includes(s.display.frames[0].frame.frameId));});
test('T8-083 long overloaded signature: display bounded, Copyable exact',async()=>{
 const sig='swapExactTokensForTokensSupportingFeeOnTransferTokens('+Array(40).fill('(address,uint256,bytes32[],(uint8,bytes))').join(',')+')';
 const s=await scenario({frames:[{ta:[],functionResolution:fr({canonicalSignature:sig})}]});const f=s.display.frames[0];
 assert.ok(f.functionLabel.length<=120);assert.equal(f.functionExact,sig);
 const ui=s.poa.frameScreen(f,false);assert.ok(elements(ui,'Copyable').some(c=>c.props.value===sig));
 assert.ok(s.poa.treePage(s.display,0,10).rows[0].text.length<400);
});
// Review follow-up M3: Claim authority follows Task 7 strongestApplicableClaimId, else the highest authority.
test('M3 Claim authority uses strongestApplicableClaimId with mixed claim order',async()=>{
 const claims=[claim({claimId:'cand',authority:'ai_candidate'}),claim({claimId:'doc',authority:'original_document'}),claim({claimId:'firm',authority:'firm_verified_eoa'})];
 const named=await scenario({t7:{results:[{frames:[0],verdict:'firm_attested_function',claims}]},mutate:b=>{b.coverageResult.results[0].strongestApplicableClaimId='firm';}});
 let r=rows(named);assert.equal(r['Audit scope'].value,'Firm-attested function scope');assert.equal(r['Claim authority'].value,'Firm-signed (EOA signature verified)');
 const fallback=await scenario({t7:{results:[{frames:[0],verdict:'firm_attested_function',claims}]}});
 r=rows(fallback);assert.equal(r['Claim authority'].value,'Firm-signed (EOA signature verified)','no id: highest authority, not the first claim');
 const unknownId=await scenario({t7:{results:[{frames:[0],verdict:'documented_function',claims:[claims[0],claims[1]]}]},mutate:b=>{b.coverageResult.results[0].strongestApplicableClaimId='missing';}});
 r=rows(unknownId);assert.equal(r['Claim authority'].value,'Documented in original report (not firm-signed)');
 const reverse=await scenario({t7:{results:[{frames:[0],verdict:'documented_function',claims:[claims[1],claims[0]]}]},mutate:b=>{b.coverageResult.results[0].strongestApplicableClaimId='doc';}});
 r=rows(reverse);assert.equal(r['Claim authority'].value,'Documented in original report (not firm-signed)');
});
