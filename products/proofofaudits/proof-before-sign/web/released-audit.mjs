import {auditSummary,auditedByLine} from './audit-summary.mjs';
// One released-audit rendering for the Snap transaction panel (from auditSummary() of a verified proof) and the
// signature panel (from an UNSIGNED contract-status entry). Pure and defensive: any malformed field renders
// "not checked", never a positive claim. auditSummary() data fields stay unchanged (the Explorer API uses them).
// Field -> row -> words contract: .agents/tasks/poa-snap-final/released-audit-rendering.md.
export const AUDITED_BY='Audited by',MATCH_LABEL='Implementation matches audited build',UPGRADE_LABEL='Upgraded since audit',FINDINGS_LABEL='Open findings at audit release';
export const NO_RELEASED_AUDIT='No released audit',NOT_CHECKED='not checked',NOT_REPORTED='not reported';
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const nonEmpty=v=>typeof v==='string'&&v.length>0&&v.length<=200;
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000;
const block=v=>Number.isSafeInteger(v)&&v>=0;
const FINDING_KEYS=['critical','high','medium','low'];
export function findingsWords(f){return plain(f)&&FINDING_KEYS.every(k=>count(f[k]))?'C '+f.critical+' / H '+f.high+' / M '+f.medium+' / L '+f.low:NOT_REPORTED;}
const MATCH={yes:'matches',no:'not matched'};
export function matchWords(value){return Object.hasOwn(MATCH,value)?MATCH[value]:NOT_CHECKED;}
const UPGRADE=/^(yes \(first observed at block [0-9]{1,16}\)|yes \(block not recorded\)|no)$/;
function upgradeWords(u){
 if(!plain(u))return NOT_CHECKED;
 if(u.value===true)return block(u.observedBlock)?'yes (first observed at block '+u.observedBlock+')':'yes (block not recorded)';
 return u.value===false?'no':NOT_CHECKED;
}
const auditShape=a=>plain(a)&&nonEmpty(a.firmName)&&nonEmpty(a.reportTitle)&&nonEmpty(a.auditedCommit)&&nonEmpty(a.auditDate);
// Rows for a verified proof, from auditSummary(proof). No released audit: one row.
export function releasedAuditRows(summary){
 if(!plain(summary)||!Array.isArray(summary.auditedBy))return [{label:AUDITED_BY,value:NOT_CHECKED}];
 const firms=summary.auditedBy.filter(nonEmpty);
 if(!firms.length)return [{label:AUDITED_BY,value:NO_RELEASED_AUDIT}];
 return [...firms.map(value=>({label:AUDITED_BY,value})),
  {label:MATCH_LABEL,value:matchWords(summary.implementationMatch)},
  {label:UPGRADE_LABEL,value:typeof summary.upgradedSinceAudit==='string'&&UPGRADE.test(summary.upgradedSinceAudit)?summary.upgradedSinceAudit:NOT_CHECKED},
  {label:FINDINGS_LABEL,value:findingsWords(summary.openFindings)}];
}
// Rows for one unsigned /api/proof/contract-status entry (latestReleasedAudit, matchesAuditedBuild, upgradedSinceAudit).
export function statusAuditRows(entry){
 if(!plain(entry))return [{label:AUDITED_BY,value:NOT_CHECKED}];
 const a=entry.latestReleasedAudit;
 if(a===null||a===undefined)return [{label:AUDITED_BY,value:NO_RELEASED_AUDIT}];
 if(!auditShape(a))return [{label:AUDITED_BY,value:NOT_CHECKED}];
 return [{label:AUDITED_BY,value:auditedByLine(a)},
  {label:MATCH_LABEL,value:entry.matchesAuditedBuild===true?'matches':entry.matchesAuditedBuild===false?'not matched':NOT_CHECKED},
  {label:UPGRADE_LABEL,value:upgradeWords(entry.upgradedSinceAudit)},
  {label:FINDINGS_LABEL,value:findingsWords(a.findingsOpen)}];
}
// Headline for a verified proof with at least one released audit; null otherwise.
export function releasedAuditHeadline(proof){
 const list=Array.isArray(proof?.components)?proof.components:[];
 const firms=[...new Set(list.map(c=>c?.audit).filter(auditShape).map(a=>a.firmName))];
 if(!firms.length)return null;
 let match=NOT_CHECKED;try{match=matchWords(auditSummary(proof).implementationMatch);}catch{/* malformed: not checked */}
 return 'Released audit by '+firms.join(', ')+' · '+(match==='matches'?'live code matches the audited build':match==='not matched'?'live code does not match the audited build':'match not checked');
}
