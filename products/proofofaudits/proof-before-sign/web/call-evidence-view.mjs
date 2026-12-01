// Per-call audit evidence (proof.callEvidence, poa-call-evidence-v1) shared by the Snap panels.
// Pure and deterministic. Callers pass a proof whose signature was already verified; this module checks the
// field's exact shape and binds every call to the signed trace frames. Anything missing or malformed gives
// {available:false}: every call is then Not checked and the verdict is unchanged. Nothing here is a release:
// "Byte-for-byte match" and "In audit scope" are public-report evidence with 0 of 2 human reviewers.
import {frameSelector} from './review-coverage.mjs';
export const CALL_EVIDENCE_SCHEMA='poa-call-evidence-v1';
export const CALL_EVIDENCE_METHOD='poa-call-evidence-rules-v1';
export const CALL_EVIDENCE_FIELDS=['schemaVersion','method','status','reason','dataSha256','traceComplete','release','counts','reviewers','calls','excluded'];
export const CALL_EVIDENCE_CALL_FIELDS=['index','depth','callType','address','context','contractName','functionLabel','functionShort','selector','success','protocolName','sourcePath','status','firms','note','sources','sourcesOmitted'];
export const CALL_EVIDENCE_SOURCE_FIELDS=['kind','firm','title','dateLabel','url','documentSha256','reviewedCommit','reviewedVersion','file','basis','page','quote','quoteSha256','locator','runtimeHash'];
export const CALL_EVIDENCE_COUNT_FIELDS=['total','byteMatch','inScope','noAudit','notChecked'];
export const CALL_EVIDENCE_RELEASE_FIELDS=['released','approvals','required'];
export const CALL_EVIDENCE_EXCLUDED_FIELDS=['index','address','reason'];
export const CALL_EVIDENCE_STATUSES=['byte-match','in-scope','no-audit','not-checked'];
export const CALL_EVIDENCE_REASONS=['evidence_data_unavailable','trace_unavailable','size_limit','evaluation_failed'];
export const CALL_EVIDENCE_LIMITS={calls:1024,sourcesPerCall:8,quote:2000,note:1000,url:2048,text:512,bytes:262144};
export const STATUS_LABELS={'byte-match':'Byte-for-byte match','in-scope':'In audit scope','no-audit':'No audit found','not-checked':'Not checked'};
// Weak credits (rule R5, the website's evidencePanel.ts WEAK_LABEL): optional `weak` on a scope source and on an in-scope
// call whose credits are all weak. Absent on every other source and call, so proofs without weak credits are unchanged.
export const WEAK_LABELS={'earlier-version':'an earlier version was reviewed','commit-not-public':'reviewed commit not public',inferred:'inferred'};
const weakOk=v=>Object.hasOwn(WEAK_LABELS,v);
const keysWithWeak=(o,keys)=>exactKeys(o,keys)||(plain(o)&&Object.hasOwn(o,'weak')&&weakOk(o.weak)&&exactKeys(o,[...keys,'weak']));
const COUNT_KEY={'byte-match':'byteMatch','in-scope':'inScope','no-audit':'noAudit','not-checked':'notChecked'};
const L=CALL_EVIDENCE_LIMITS;
const plain=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const exactKeys=(o,keys)=>plain(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const str=(v,max=L.text,min=0)=>typeof v==='string'&&v.length>=min&&v.length<=max;
const strOrNull=(v,max=L.text)=>v===null||str(v,max);
const int=v=>Number.isSafeInteger(v)&&v>=0;
const sha=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const addr=v=>typeof v==='string'&&/^0x[0-9a-f]{40}$/.test(v);
const https=v=>str(v,L.url,9)&&/^https:\/\/[^\s]+$/.test(v);
const lower=v=>String(v??'').toLowerCase();
const unique=list=>[...new Set(list)];
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
function sourceShape(s){
 if(!keysWithWeak(s,CALL_EVIDENCE_SOURCE_FIELDS)||(Object.hasOwn(s,'weak')&&s.kind!=='scope')||!['byte-match','scope'].includes(s.kind)||!str(s.firm,L.text,1)||!str(s.title,L.text,1)||!strOrNull(s.dateLabel)||!https(s.url)||!sha(s.documentSha256)||!strOrNull(s.reviewedCommit)||!strOrNull(s.reviewedVersion)||!strOrNull(s.runtimeHash))return false;
 if(s.kind==='byte-match')return ['file','basis','page','quote','quoteSha256','locator'].every(k=>s[k]===null);
 return str(s.file,L.text,1)&&strOrNull(s.basis)&&(s.page===null||int(s.page))&&strOrNull(s.quote,L.quote)&&(s.quoteSha256===null||sha(s.quoteSha256))&&strOrNull(s.locator);
}
function callShape(c){
 if(!keysWithWeak(c,CALL_EVIDENCE_CALL_FIELDS)||(Object.hasOwn(c,'weak')&&(c.status!=='in-scope'||!c.sources.every(s=>Object.hasOwn(s,'weak'))))||!int(c.index)||!int(c.depth)||!str(c.callType,L.text,1)||!addr(c.address)||!addr(c.context)||!str(c.contractName)||!str(c.functionLabel)||!str(c.functionShort)||typeof c.selector!=='string'||!/^0x([0-9a-f]{8})?$/.test(c.selector)||typeof c.success!=='boolean'||!strOrNull(c.protocolName)||!strOrNull(c.sourcePath)||!CALL_EVIDENCE_STATUSES.includes(c.status)||!str(c.note,L.note)||!int(c.sourcesOmitted))return false;
 if(!Array.isArray(c.sources)||c.sources.length>L.sourcesPerCall||!c.sources.every(sourceShape)||!Array.isArray(c.firms)||c.firms.length>64||!c.firms.every(f=>str(f,L.text,1))||unique(c.firms).length!==c.firms.length)return false;
 if(c.status==='byte-match'&&(!c.sources.length||c.sources[0].kind!=='byte-match'))return false;
 if(c.status==='in-scope'&&(!c.sources.length||c.sources.some(s=>s.kind!=='scope')))return false;
 if((c.status==='no-audit'||c.status==='not-checked')&&(c.sources.length||c.sourcesOmitted||c.firms.length))return false;
 // firms = unique source firms in order. With omitted sources, the listed sources give a prefix of that list.
 const seen=unique(c.sources.map(s=>s.firm));
 return c.sourcesOmitted?same(seen,c.firms.slice(0,seen.length)):same(seen,c.firms);
}
const RELEASE_OK=r=>exactKeys(r,CALL_EVIDENCE_RELEASE_FIELDS)&&r.released===false&&r.approvals===0&&r.required===2;
function byteLength(v){try{return new TextEncoder().encode(JSON.stringify(v)).length;}catch{return Infinity;}}
// Returns {available:true,counts,reviewers,calls,excluded,traceComplete} or {available:false,reason}.
export function callEvidenceModel(proof){
 const e=proof?.callEvidence;
 if(e===undefined)return {available:false,reason:'missing'};
 const invalid={available:false,reason:'invalid'};
 if(!exactKeys(e,CALL_EVIDENCE_FIELDS)||e.schemaVersion!==CALL_EVIDENCE_SCHEMA||e.method!==CALL_EVIDENCE_METHOD||!['AVAILABLE','UNAVAILABLE'].includes(e.status)||!(e.dataSha256===null||sha(e.dataSha256))||typeof e.traceComplete!=='boolean'||!RELEASE_OK(e.release)||!Array.isArray(e.reviewers)||!Array.isArray(e.calls)||!Array.isArray(e.excluded)||byteLength(e)>L.bytes)return invalid;
 if(e.status==='UNAVAILABLE')return CALL_EVIDENCE_REASONS.includes(e.reason)&&e.counts===null&&!e.reviewers.length&&!e.calls.length&&!e.excluded.length?{available:false,reason:e.reason}:invalid;
 if(e.reason!==null||!exactKeys(e.counts,CALL_EVIDENCE_COUNT_FIELDS)||!CALL_EVIDENCE_COUNT_FIELDS.every(k=>int(e.counts[k]))||e.calls.length>L.calls||!e.calls.every(callShape))return invalid;
 if(!e.excluded.every(x=>exactKeys(x,CALL_EVIDENCE_EXCLUDED_FIELDS)&&int(x.index)&&addr(x.address)&&['precompile','no code'].includes(x.reason)))return invalid;
 for(let i=1;i<e.calls.length;i++)if(e.calls[i].index<=e.calls[i-1].index)return invalid;
 const counts={total:e.calls.length,byteMatch:0,inScope:0,noAudit:0,notChecked:0};for(const c of e.calls)counts[COUNT_KEY[c.status]]++;
 if(!CALL_EVIDENCE_COUNT_FIELDS.every(k=>e.counts[k]===counts[k]))return invalid;
 if(!e.reviewers.every(r=>str(r,L.text,1))||!same(unique(e.calls.flatMap(c=>c.firms)),e.reviewers))return invalid;
 // Binding to the signed trace: every frame is either a call or excluded, once, at the same index and identity.
 const frames=proof.traceFrames;if(!Array.isArray(frames)||e.calls.length+e.excluded.length!==frames.length)return invalid;
 const byIndex=new Map();for(const [i,f] of frames.entries()){const at=f?.index??i;if(!int(at)||byIndex.has(at))return invalid;byIndex.set(at,f);}
 const used=new Set();
 for(const c of e.calls){const f=byIndex.get(c.index);if(!f||used.has(c.index)||lower(f.address)!==c.address||lower(f.context)!==c.context||frameSelector(f)!==c.selector)return invalid;used.add(c.index);}
 for(const x of e.excluded){const f=byIndex.get(x.index);if(!f||used.has(x.index)||lower(f.address)!==x.address)return invalid;used.add(x.index);}
 return {available:true,counts,reviewers:[...e.reviewers],calls:e.calls,excluded:e.excluded,traceComplete:e.traceComplete};
}
// Compact, bounded summary for stored interface contexts: no per-call data.
export function callEvidenceSummary(model){
 if(!model?.available)return {available:false,reason:model?.reason??'missing'};
 return {available:true,counts:{...model.counts},reviewers:[...model.reviewers],excludedCount:Array.isArray(model.excluded)?model.excluded.length:model.excludedCount??0,traceComplete:model.traceComplete};
}
const quote=q=>q.length<=180?q:q.slice(0,180)+'…';
// How each source ties the file to the report (SourceBasis in src/call-evidence.ts), in the website's terms
// (frontend copy/evidencePanel.ts BASIS_LABEL). An unknown signed value is shown as written.
export const BASIS_TEXT={'scope-list':'file named in the report\'s scope list','scope-quote':'file name in the report\'s cited scope text',finding:'named in a finding','finding-change-review':'named in a finding of a change review','contract-named':'contract named in the report, not its file','library-same-version':'library file named in its publisher\'s audit of the same version','scope-imports':'imported by a contract the report scopes with all its imports','renamed-file':'file named in the report under its earlier name'};
const basisText=b=>b===null?'not recorded':Object.hasOwn(BASIS_TEXT,b)?BASIS_TEXT[b]:b;
// One row per call in execution order; the title indent is the call depth (waterfall). tone is never 'success'.
export function callEvidenceRows(model){
 if(!model?.available||!Array.isArray(model.calls))return [];
 return model.calls.map(c=>{
  const lines=[STATUS_LABELS[c.status]+(c.weak?' · '+WEAK_LABELS[c.weak]:'')+' · '+(c.firms.join(', ')||'No firm'),'Depth '+c.depth+' · '+c.callType+(c.success?'':' · reverted'),'Code '+c.address+(c.context!==c.address?' · storage '+c.context:''),c.note];
  for(const s of c.sources){
   lines.push(s.firm+', '+s.title+(s.dateLabel?', '+s.dateLabel:''),'Report: '+s.url,'Document SHA-256: '+s.documentSha256);
   // Per source, so a firm reads as naming this call's file under this basis and version, not as reviewing the transaction.
   if(s.kind==='scope')lines.push('Basis: '+basisText(s.basis)+(s.weak?' · '+WEAK_LABELS[s.weak]:''));
   // The report's version note; else the signed reviewed commit; "not recorded" only when neither is recorded.
   lines.push('Reviewed: '+(s.reviewedVersion??(s.reviewedCommit?'commit '+s.reviewedCommit.slice(0,12):'not recorded')));
   if(s.kind==='scope'){lines.push('File: '+s.file+(s.page?' · page '+s.page:''));if(s.quote)lines.push('Quote: “'+quote(s.quote)+'”');}
   else lines.push('Commit '+(s.reviewedCommit??'not established')+' · runtime '+(s.runtimeHash??'not established'));
  }
  if(c.sourcesOmitted>0)lines.push('+'+c.sourcesOmitted+' more sources in the Passport');
  return {title:'↳ '.repeat(Math.min(c.depth,6))+'Call '+(c.index+1)+' · '+c.contractName+' · '+c.functionShort,lines:lines.filter(l=>l!==''),tone:c.status==='no-audit'||c.status==='not-checked'?'warning':'default'};
 });
}
const UNAVAILABLE_TEXT={
 missing:'This response carries no per-call audit evidence.',
 invalid:'The per-call audit evidence in this response failed its checks, so it is not shown.',
 evidence_data_unavailable:'The analyzer could not load its audit evidence data.',
 trace_unavailable:'The execution trace for this transaction is not available, so calls could not be matched to reports.',
 size_limit:'The per-call audit evidence was too large to include in this response.',
 evaluation_failed:'The analyzer could not evaluate audit evidence for these calls.',
};
export function unavailableText(reason){return UNAVAILABLE_TEXT[reason]??UNAVAILABLE_TEXT.invalid;}
