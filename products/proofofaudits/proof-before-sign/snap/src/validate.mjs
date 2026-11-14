import {normalizedTransaction} from '../../web/transaction-context.mjs';
import {componentAuditFields,findingsOpenFields,upgradedSinceAuditFields,upgradedSinceAuditSources,firmReportedFields,FIRM_REPORTED_LIMIT,firmReleaseFields,firmMatchStatuses,FIRM_RELEASE_LIMIT} from '../../web/runtime-contract.mjs';
// 0.8.0 optional signed fields: absent is fine; present must have the exact shape, else invalid_proof_shape.
const plain=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const exactKeys=(o,keys,optional=[])=>plain(o)&&Object.keys(o).every(k=>keys.includes(k))&&keys.every(k=>optional.includes(k)||Object.hasOwn(o,k));
const text=(v,max=200)=>typeof v==='string'&&v.length>0&&v.length<=max;
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000;
const auditShape=a=>a===null||exactKeys(a,componentAuditFields,['findingsOpen'])&&text(a.firmId)&&text(a.firmName)&&text(a.reportTitle)&&text(a.reportUri,2048)&&/^https:\/\/[^\s]+$/.test(a.reportUri)&&(a.reportSha256===null||typeof a.reportSha256==='string'&&/^[0-9a-f]{64}$/.test(a.reportSha256))&&typeof a.auditedCommit==='string'&&/^[0-9a-f]{40}$/.test(a.auditedCommit)&&typeof a.auditDate==='string'&&(/^\d{4}-\d{2}-\d{2}$/.test(a.auditDate)||a.auditDate==='Date not established')&&(a.findingsOpen===undefined||exactKeys(a.findingsOpen,findingsOpenFields)&&findingsOpenFields.every(k=>count(a.findingsOpen[k])));
const upgradeShape=u=>u===null||exactKeys(u,upgradedSinceAuditFields)&&[true,false,null].includes(u.value)&&(u.observedBlock===null||Number.isSafeInteger(u.observedBlock)&&u.observedBlock>=0)&&upgradedSinceAuditSources.includes(u.source);
const firmShape=f=>exactKeys(f,firmReportedFields)&&text(f.firmName)&&typeof f.auditedCommit==='string'&&/^[0-9a-f]{40}$/.test(f.auditedCommit)&&typeof f.contractAddress==='string'&&/^0x[0-9a-f]{40}$/.test(f.contractAddress)&&text(f.submittedAt,40)&&Number.isFinite(Date.parse(f.submittedAt));
// 0.9.1 optional signed field proof.firmReleases[] (firm auto-releases). Exact keys, a valid match status, an UPPER_SNAKE or null
// reasonCode, findingsOpen counts or null, and a releasedAt that parses. Absent is fine; a malformed entry is invalid_proof_shape.
const firmReleaseShape=r=>exactKeys(r,firmReleaseFields)&&typeof r.releaseId==='string'&&text(r.firmId)&&text(r.firmName)&&text(r.reportTitle)&&text(r.reportUri,2048)&&/^https:\/\/[^\s]+$/.test(r.reportUri)&&typeof r.auditedCommit==='string'&&/^[0-9a-f]{40}$/.test(r.auditedCommit)&&(r.verifiedCommit===null||typeof r.verifiedCommit==='string'&&/^[0-9a-f]{40}$/.test(r.verifiedCommit))&&typeof r.auditDate==='string'&&(/^\d{4}-\d{2}-\d{2}$/.test(r.auditDate)||r.auditDate==='Date not established')&&typeof r.contractAddress==='string'&&/^0x[0-9a-f]{40}$/.test(r.contractAddress)&&(r.codeAddress===null||typeof r.codeAddress==='string'&&/^0x[0-9a-f]{40}$/.test(r.codeAddress))&&firmMatchStatuses.includes(r.matchStatus)&&(r.reasonCode===null||typeof r.reasonCode==='string'&&/^[A-Z][A-Z0-9_]{0,79}$/.test(r.reasonCode))&&plain(r.upgradedSinceAudit)&&[true,false,null].includes(r.upgradedSinceAudit.value)&&(r.upgradedSinceAudit.observedBlock===null||Number.isSafeInteger(r.upgradedSinceAudit.observedBlock)&&r.upgradedSinceAudit.observedBlock>=0)&&(r.findingsOpen===null||exactKeys(r.findingsOpen,findingsOpenFields)&&findingsOpenFields.every(k=>count(r.findingsOpen[k])))&&text(r.releasedAt,40)&&Number.isFinite(Date.parse(r.releasedAt));
export function validateAuditFields(value){
  for(const c of value.components){if(c.audit!==undefined&&!auditShape(c.audit))throw Error('invalid_proof_shape');if(c.upgradedSinceAudit!==undefined&&!upgradeShape(c.upgradedSinceAudit))throw Error('invalid_proof_shape');}
  if(value.firmReported!==undefined&&(!Array.isArray(value.firmReported)||value.firmReported.length>FIRM_REPORTED_LIMIT||!value.firmReported.every(firmShape)))throw Error('invalid_proof_shape');
  if(value.firmReleases!==undefined&&(!Array.isArray(value.firmReleases)||value.firmReleases.length>FIRM_RELEASE_LIMIT||!value.firmReleases.every(firmReleaseShape)))throw Error('invalid_proof_shape');
}
// Components are deduplicated from signed trace frames, so they are bounded by
// the engine's SIGNED_TRACE_FRAME_LIMIT (src/engine.ts). Keep the two equal.
export const MAX_SIGNED_COMPONENTS=1024;
export function validateProof(value) {
  if(!value||value.schemaVersion!=='poa_transaction_evidence_v1'||!['UNKNOWN','LIVE_ANALYSIS','PARTIAL','CHANGED','VERIFIED'].includes(value.state))throw Error('invalid_proof');
  if(!Array.isArray(value.components)||value.components.length>MAX_SIGNED_COMPONENTS||value.total!==value.components.length)throw Error('invalid_components');
  const count=value.components.filter(c=>c.state==='VERIFIED').length;
  if(value.covered!==count)throw Error('invalid_coverage_count');
  if(value.state==='VERIFIED'&&value.policy?.mode==='PRODUCTION'&&!value.policy.fullAllowed)throw Error('production_policy_gate_failed');
  if(value.state==='VERIFIED'&&(!value.traceComplete||!value.total||count!==value.total))throw Error('incomplete_verified_path');
  for(const c of value.components)if(c.state==='VERIFIED'&&(!c.snapshot||!c.snapshot.reviewer||!c.snapshot.report||c.snapshot.chainId!==value.chainId||c.snapshot.deployment!==c.context||c.snapshot.runtimeHash!==c.codeHash||c.snapshot.implementation!==c.address||(c.snapshot.demo&&value.chainId!=='31337')||!c.snapshot.functions?.some(f=>f.selector===c.selector&&f.signature===c.signature&&f.coverageLevel!=='EXPLICITLY_OUT_OF_SCOPE')))throw Error('missing_verified_provenance');
  const levels=['FUNCTION_REVIEW_CONFIRMED','CONTRACT_REVIEW_CONFIRMED','COVERED_BY_REVIEWED_CODE_VERSION'];
  for(const c of value.components)if(c.state==='VERIFIED'){const mapping=c.snapshot.functions.find(f=>f.selector===c.selector&&f.signature===c.signature);const permitted=mapping.coverageLevel??'COVERED_BY_REVIEWED_CODE_VERSION',claimed=c.coverageLevel??'COVERED_BY_REVIEWED_CODE_VERSION';if(!levels.includes(claimed)||!levels.includes(permitted)||claimed!==permitted||c.currentMatch!==undefined&&c.currentMatch!=='MATCH')throw Error('review_claim_exceeds_scope');}
  for(const c of value.components)if(c.previousReview){const s=c.previousReview;if(c.state!=='CHANGED'||!s.auditor||!s.reviewer||!s.report||s.chainId!==value.chainId||s.deployment!==c.context||(s.demo&&value.chainId!=='31337')||!s.functions?.some(f=>f.selector===c.selector&&f.signature===c.signature)||(s.runtimeHash===c.codeHash&&s.implementation===c.address))throw Error('invalid_historical_review');}
  validateAuditFields(value);
  const history=value.sinceReview;
  if(history){
    if(history.schemaVersion!=='poa_since_review_v1'||!['MONITORED_SINCE','CURRENT_MATCH_ONLY','BROKEN','UNKNOWN'].includes(history.state)||history.historyComplete!==false||history.coverageBasis!=='BLOCK_END_OBSERVATIONS_ONLY'||!Array.isArray(history.relevantChanges)||history.relevantChanges.length>50||!Array.isArray(history.limitations))throw Error('invalid_continuity_summary');
    if(history.freshness==='FRESH'&&history.checkedThrough?.hash!==value.block?.hash)throw Error('continuity_block_mismatch');
    if(!value.traceComplete&&history.transactionImpact!=='IMPACT_UNKNOWN')throw Error('incomplete_continuity_impact');
    const actual=value.components.some(c=>c.currentMatch==='CHANGED')?'CHANGED':value.components.length&&value.components.every(c=>c.currentMatch==='MATCH')?'MATCH':'UNKNOWN';
    if(history.currentMatch!==actual)throw Error('continuity_current_match_mismatch');
  }
  return value;
}
export function transactionPassport(value,transaction){
  const tx=value.transaction;
  if(JSON.stringify(normalizedTransaction(tx))!==JSON.stringify(normalizedTransaction(transaction)))throw Error('wrong_transaction_execution_context');
  if(!tx||tx.chainId!==transaction.chainId||tx.from?.toLowerCase()!==transaction.from?.toLowerCase()||tx.to?.toLowerCase()!==transaction.to?.toLowerCase()||tx.data?.toLowerCase()!==transaction.data?.toLowerCase()||BigInt(tx.value)!==BigInt(transaction.value)||value.chainId!==tx.chainId||value.target?.toLowerCase()!==tx.to?.toLowerCase())throw Error('wrong_transaction_proof');
  if(!/^\/proof\/transaction\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value.passportUrl??''))throw Error('exact_transaction_passport_unavailable');
  return value.passportUrl;
}
// Native JSX Text receives literal strings, not legacy Markdown. Remove only
// invisible control/bidi overrides; punctuation must remain readable.
export function safeText(value) {return String(value??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,240);}
