import {classifyComponent,reviewCoverage} from './review-coverage.mjs';
import {verdictLine} from './firm-release-wording.mjs';
// Audit summary shared by the Snap and the Explorer (FR-S3). Pure and deterministic. It reads ONLY
// signed fields of an already verified proof: components[].audit, components[].upgradedSinceAudit and
// firmReported. firmReported is informational and never feeds the verdict or any line above it.
export const AUDIT_SUMMARY_SCHEMA='poa.audit-summary/1';
const short=v=>String(v??'').slice(0,12);
const components=proof=>Array.isArray(proof?.components)?proof.components:[];
const isObject=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function auditedByLine(audit){return audit.firmName+' · '+audit.reportTitle+' · commit '+short(audit.auditedCommit)+' · '+audit.auditDate;}
export function auditSummary(proof){
 const list=components(proof),classes=list.map(classifyComponent),audited=list.map((c,i)=>({c,cls:classes[i]})).filter(x=>isObject(x.c.audit));
 // 1-2. Verdict and reason come from the shared classifier; the CHANGED badge follows any CHANGED_SINCE_REVIEW component.
 const changed=classes.includes('CHANGED_SINCE_REVIEW');
 // 3. Audited by: one line per distinct firm, in component order.
 const firms=new Map();for(const {c} of audited)if(!firms.has(c.audit.firmId))firms.set(c.audit.firmId,auditedByLine(c.audit));
 const auditedBy=[...firms.values()];
 // 4. Implementation matches audited build.
 const implementationMatch=!audited.length?'unknown':audited.some(x=>x.cls==='CHANGED_SINCE_REVIEW')?'no':audited.every(x=>x.cls==='REVIEW_COVERED')?'yes':'unknown';
 // 5. Upgraded since audit: any true wins; all false is no; otherwise unknown.
 const upgrades=list.map(c=>c.upgradedSinceAudit).filter(isObject),trues=upgrades.filter(u=>u.value===true),blocks=trues.map(u=>u.observedBlock).filter(n=>Number.isSafeInteger(n)&&n>=0);
 const upgradedSinceAudit=trues.length?(blocks.length?'yes (first observed at block '+Math.min(...blocks)+')':'yes (block not recorded)'):upgrades.length&&upgrades.every(u=>u.value===false)?'no':'unknown';
 // 6. Open findings at audit release: summed over audited components; any missing count makes it not established.
 let openFindings=null;
 if(audited.length&&audited.every(x=>isObject(x.c.audit.findingsOpen))){const sum={critical:0,high:0,medium:0,low:0};for(const {c} of audited)for(const k of Object.keys(sum))sum[k]+=c.audit.findingsOpen[k];openFindings=sum;}
 // 7. Firm auto-releases (signed proof.firmReleases). Each gets an 'Audited by' verdictLine, unless the same contract already shows a
 // component audit line above. hasReleasedAudit is true when any component is audited OR any firm release exists, so the unknown-contract
 // "No released audit" headline is suppressed whenever a firm release covers the target.
 const auditedAddresses=new Set(audited.flatMap(x=>[String(x.c.context??'').toLowerCase(),String(x.c.address??'').toLowerCase()]));
 const firmReleases=(Array.isArray(proof?.firmReleases)?proof.firmReleases:[]);
 const firmReleaseLines=firmReleases.filter(r=>!auditedAddresses.has(String(r.contractAddress??'').toLowerCase())).map(r=>({label:'Audited by',value:verdictLine(r)}));
 const hasReleasedAudit=audited.length>0||firmReleases.length>0;
 // 8. Firm-reported candidates (muted, never a verdict input).
 const firmReported=(Array.isArray(proof?.firmReported)?proof.firmReported:[]).map(f=>'Firm-reported, not verified by PoA: '+f.firmName+', commit '+short(f.auditedCommit));
 const lines=[
  ...(auditedBy.length?auditedBy.map(value=>({label:'Audited by',value})):firmReleaseLines.length?[]:[{label:'Audited by',value:'not established'}]),
  ...firmReleaseLines,
  {label:'Implementation matches audited build',value:implementationMatch},
  {label:'Upgraded since audit',value:upgradedSinceAudit},
  openFindings?{label:'Open findings at audit release',value:'C '+openFindings.critical+' / H '+openFindings.high+' / M '+openFindings.medium+' / L '+openFindings.low}:{label:'Open findings',value:'not established'},
 ];
 return {schemaVersion:AUDIT_SUMMARY_SCHEMA,changed,auditedBy,implementationMatch,upgradedSinceAudit,openFindings,firmReported,firmReleases,hasReleasedAudit,lines};
}
// Unknown-contract facts (design 3.5): no component has released review evidence (all unknown or unresolved),
// so the shared verdict is UNKNOWN, or INCOMPLETE when a step is unresolved. It is never FULLY in this case.
export const UNKNOWN_REASON_CODES=['no_released_review','routing_unresolved'];
export function unknownContractFacts(proof){
 const rc=reviewCoverage(proof),list=components(proof);
 if(!['UNKNOWN','INCOMPLETE'].includes(rc.verdict)||!rc.componentClasses.every(c=>c==='REVIEW_COVERAGE_UNKNOWN'||c==='UNRESOLVED'))return null;
 return {contracts:list.map((c,i)=>({context:String(c.context??''),address:String(c.address??''),implementation:c.address&&c.context&&String(c.address).toLowerCase()!==String(c.context).toLowerCase()?String(c.address).toLowerCase():null,
  reason:rc.componentClasses[i]==='UNRESOLVED'?'routing_unresolved':'no_released_review',sourceVerified:c.sourceStatus==='SOURCE_VERIFIED'?'yes':'unknown'})),
  reason:list.length?null:(Array.isArray(proof?.reasons)&&proof.reasons[0])||null};
}
