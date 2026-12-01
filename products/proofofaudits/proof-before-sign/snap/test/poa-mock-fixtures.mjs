// MOCK - Task 8 fixture builder, not a real Task 6/7 response.
// Builds Task 6 PreviewResponseV1 bodies (and an embedded Task 7 CoverageEvaluationResponseV1) for one
// expected request. Hashes are computed here with node:crypto from the documented Task 6 algorithms, as an
// independent check of the client code. The response objects cannot carry a `_mock` key (the strict
// validators reject unknown keys), so MOCK labelling lives in this file name, this header and fixture specs.
import {createHash} from 'node:crypto';
export const MOCK_LABEL='MOCK - Task 8 fixture, not a real Task 6/7 response';
const sha=s=>createHash('sha256').update(s).digest('hex');
export function canonical(v){if(v===null)return 'null';if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';return JSON.stringify(v);}
export const inputHashOf=req=>'0x'+sha(canonical({chainId:req.chainId.caip2,tx:req.tx,txFieldPresence:[...req.txFieldPresence].sort()}));
export const frameIdOf=(previewId,ta)=>sha(previewId+':'+ta.join('.'));
export const A={user:'0x'+'11'.repeat(20),proxy:'0x'+'22'.repeat(20),impl:'0x'+'33'.repeat(20),token:'0x'+'44'.repeat(20),oracle:'0x'+'55'.repeat(20),eoa:'0x'+'66'.repeat(20)};
export const RUNTIME='0x'+'ab'.repeat(32),BLOCK_HASH='0x'+'bc'.repeat(32),PARENT='0x'+'cd'.repeat(32);
export const baseTx=(over={})=>({from:A.user,to:A.proxy,data:'0x12345678',value:'0x0',...over});
const fr=(sig,sel='0x12345678')=>({kind:'exact_verified_abi_selector_match',canonicalSignature:sig,selector:sel,confidenceReasons:[],proofRefs:['code:1']});
export function frameDefaults(ta){return {callType:'CALL',from:A.user,to:A.proxy,logicalRootAddress:A.proxy,codeAddress:A.proxy,storageContextAddress:A.proxy,codeOrigin:'pinned_state',runtimeHash:RUNTIME,selector:'0x12345678',execution:'returned',revertedAncestor:false,effectsCommitted:'yes',codeResolution:'exact_runtime',functionResolution:fr(ta.length?'transfer(address,uint256)':'deposit(uint256)'),sourceAttributions:[],reasonCodes:[]};}
// Linear chain of n frames: [], [0], [0,0], ...
export const chain=n=>Array.from({length:n},(_,i)=>({ta:Array(i).fill(0)}));
// Root with n-1 children: [], [0], [1], ...
export const wide=n=>[{ta:[]},...Array.from({length:n-1},(_,i)=>({ta:[i]}))];
export function claim(over={}){
 const reportSha256=over.reportSha256??'ef'.repeat(32);
 return {claimId:over.claimId??'claim-1',auditReportId:over.auditReportId??'report-1',firmId:over.firmId??'firm-1',authority:over.authority??'firm_verified_eoa',scopeBasis:over.scopeBasis??'firm_attested_function',result:over.result??'applicable_at_anchor',reasonCodes:over.reasonCodes??[],
  gates:[{gate:'scope',passed:over.result!=='inapplicable',reasonCodes:[],evidenceRefs:['proof1:report']}],
  original:{available:over.available??true,hashVerified:true,reviewedSourceVerified:true,reportSha256,citation:over.citation??'page:12',sourceCommit:'a'.repeat(40),reportDate:'2026-10-01'},
  reviewed:{compilationId:'cmp1:v1',runtimeVariantId:'runtime-v1',sourceCommit:'a'.repeat(40),reportDate:'2026-10-01'},
  provenance:{scopeProofRefs:['proof1:report'],sourceProofRefs:['proof1:source'],signatureProofRefs:['proof1:signature'],codeProofRefs:['proof1:code']},
  findings:over.findings??[],exclusions:over.exclusions??[]};
}
const POS=new Set(['firm_attested_function','firm_attested_contract','documented_function','documented_contract']);
const defaultClaimFor=v=>v==='firm_attested_function'?[claim()]:v==='firm_attested_contract'?[claim({scopeBasis:'firm_attested_contract'})]:v==='documented_function'?[claim({authority:'original_document',scopeBasis:'documented_function'})]:v==='documented_contract'?[claim({authority:'original_document',scopeBasis:'documented_contract'})]:[];
// spec: {tx, chainId, frames:[{ta,...overrides}], anchor, response overrides, t7:{results:[{frames:[i],verdict,claims}], snapshot, summary} | 'all:<verdict>' }
export function buildPreview(expected,spec={},now=Date.now()){
 const previewInputHash=inputHashOf(expected);
 const previewId='pv_'+sha(previewInputHash+'|'+BLOCK_HASH+'|post_block|'+(spec.nonce??'00'.repeat(16)));
 const specs=spec.frames??[{ta:[]}];
 const frames=specs.map(({ta,...o})=>{const f={frameId:frameIdOf(previewId,ta),traceAddress:ta,depth:ta.length,...frameDefaults(ta),...o};if(ta.length)f.parentFrameId=frameIdOf(previewId,ta.slice(0,-1));if(o.parentFrameId===null)delete f.parentFrameId;for(const k of Object.keys(o))if(o[k]===undefined)delete f[k];return f;});
 const anchor={chainId:expected.chainId.numeric,blockNumber:'21000000',blockHash:BLOCK_HASH,parentHash:PARENT,statePhase:'post_block',tracerStateSemantics:'calibrated',providerCapabilitiesId:'mock-cap-1',reorgCheck:'stable_at_response',...spec.anchor};
 const body={schemaVersion:'poa.tx-preview.response.v1',previewId,previewInputHash,anchor,simulatedAtIso:new Date(now).toISOString(),outcome:'success',completeness:'full_evm_frames',assumptions:[],frames,
  counts:{observedEvmFrames:frames.length,externallyAbiResolvedFrames:frames.length,pcSourceRegions:0,provenInternalEntries:0,unresolvedFrameCode:0},evidenceQueryKeys:[],coverageEvaluation:'not_evaluated',
  providerInfo:{capabilityVersion:'mock-1',tracer:'callTracer'},errors:[],expiresAtIso:new Date(now+(spec.ttlMs??60000)).toISOString(),reasonCodes:[]};
 let t7=spec.t7;
 if(typeof t7==='string'&&t7.startsWith('all:'))t7={results:frames.map((_,i)=>({frames:[i],verdict:t7.slice(4)}))};
 if(t7){body.coverageEvaluation='resolved_by_task7';body.coverageResult=buildTask7(body,t7,now);}
 Object.assign(body,spec.response??{});
 if(spec.mutate)spec.mutate(body);
 return body;
}
export function buildTask7(p,t7,now=Date.now()){
 const results=t7.results.map(r=>{const fs=r.frames.map(i=>p.frames[i]);const verdict=r.verdict;return {evaluationKey:'0x'+sha('key:'+r.frames.join(',')+verdict),frameIds:fs.map(f=>f.frameId),traceAddresses:fs.map(f=>f.traceAddress),parentFrameIds:fs.map(f=>f.parentFrameId??null),
  execution:fs[0].execution,effectsCommitted:fs[0].effectsCommitted,revertedAncestor:fs[0].revertedAncestor,functionAttribution:'exact_verified_abi_selector_match',codeLink:'exact',verdict,applicability:POS.has(verdict)?'applicable_at_anchor':'not_applicable',reasonCodes:r.reasonCodes??[],claims:r.claims??defaultClaimFor(verdict),evidenceRefs:['proof1:report'],...(r.identity?{identity:r.identity}:{})};});
 const allPos=results.every(r=>POS.has(r.verdict)||r.verdict==='not_applicable_non_solidity');
 return {schemaVersion:'poa.coverage.evaluate.response.v1',previewId:p.previewId,previewInputHash:p.previewInputHash,observedAt:{chainId:p.anchor.chainId,blockNumber:p.anchor.blockNumber,blockHash:p.anchor.blockHash,statePhase:p.anchor.statePhase,reorgCheck:p.anchor.reorgCheck},
  evidenceSnapshot:{revision:'r7',publicationPointerId:'active',revocationGeneration:'1',dependencyEpochs:{'dep:root':'1'},watchFreshnessState:'fresh',checkedAtMs:now-1000,validUntilMs:now+600000,canonical:'canonical',fences:[],atomic:true,policyVersion:'poa.coverage.policy.v1',...t7.snapshot},
  summary:t7.summary??(allPos?'all_observed_frames_covered_at_stated_scope':'some_frames_with_evidence_gaps'),
  frameCounts:{observed:p.frames.length,firmAttestedFunctions:0,firmAttestedContracts:0,documentedFunctions:0,documentedContracts:0,missingOrExcluded:0,unknown:0,nonSolidity:0},
  results,warnings:[],mayHaveChangedAfterPreview:true};
}
