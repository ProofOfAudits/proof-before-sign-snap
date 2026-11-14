// Firm auto-release wording (design §2.10), shared by the runtime, the Snap and the frontend. Pure and
// deterministic. This module is the only place the firm-release match phrases exist. Every verdict line
// contains exactly one MATCH_PHRASES entry; unknown statuses and reason codes fall back to "verification
// could not run" instead of a stronger claim.
export const MATCH_PHRASES=Object.freeze(['live code matches audited commit','live code matches fix commit','live code does NOT match audited commit','code match not checked','live code match not established right now','at release']);
export const REASON_TEXT=Object.freeze({
 NO_VERIFIED_SOURCE:'no verified source published for this contract',
 REPOSITORY_HOST_UNSUPPORTED:'repository is not on GitHub',
 COMMIT_NOT_FOUND:'audited commit not found in the repository',
 SOURCE_PATH_UNRESOLVED:'deployed source files could not be located in the audited commit',
 COMPILER_NOT_AVAILABLE:'compiler version not available to PoA',
 COMPILE_FAILED:'audited commit could not be compiled',
 LIBRARY_BINDING_UNAVAILABLE:'linked library deployment not established',
 TRACE_UNAVAILABLE:'deployment trace unavailable',
 RPC_UNAVAILABLE:'chain data unavailable',
 SOURCE_PROVIDER_UNAVAILABLE:'source provider unavailable',
 VERIFY_TIMEOUT:'verification timed out',
 UNSUPPORTED_PROXY:'proxy pattern not supported',
 NO_CONTRACT_CODE:'no contract code at this address',
 LIVE_CODE_CHANGED_DURING_VERIFY:'contract changed during verification',
 NO_ABI_FUNCTIONS:'no callable functions in the build',
 VERIFY_FAILED:'verification could not run',
 BUILD_DIFFERS_FROM_LIVE:'deployed bytecode differs from the audited build',
 SOURCE_DIFFERS_FROM_COMMIT:'deployed source differs from the audited commit',
 DEPENDENCY_DIFFERS_FROM_COMMIT:'a dependency differs from the audited commit',
 DEPENDENCIES_OUTSIDE_REPOSITORY:'library files outside the repository not compared',
});
export const MATCH_STATUSES=Object.freeze(['MATCHES','UPGRADED_SINCE_AUDIT','NOT_MATCHED','NOT_CHECKED','LIVE_UNKNOWN','MATCHED_AT_RELEASE']);
const short=v=>String(v??'').slice(0,12);
const count=v=>Number.isSafeInteger(v)&&v>=0;
export function reasonText(code){return typeof code==='string'&&Object.hasOwn(REASON_TEXT,code)?REASON_TEXT[code]:REASON_TEXT.VERIFY_FAILED;}
export function findingsText(f){
 if(!f||typeof f!=='object'||!count(f.critical)||!count(f.high)||!count(f.medium)||!count(f.low))return 'open findings not established';
 return 'open findings C '+f.critical+' / H '+f.high+' / M '+f.medium+' / L '+f.low;
}
export function kindLabel(kind){
 if(kind==='FIRM_AUTO')return 'Auto-released: approved audit firm + automated checks (no PoA human review)';
 if(kind==='REVIEWED')return 'Released after independent PoA review';
 return 'Release kind not established';
}
// M5: a match whose rebuild used library files that are not in the repository says so.
function dependencies(item){
 const r=item?.matchReason;if(!r||r.code!=='DEPENDENCIES_OUTSIDE_REPOSITORY'||!Number.isSafeInteger(r.count)||r.count<1)return '';
 return ' ('+r.count+(r.count===1?' library file':' library files')+' outside the repository not compared)';
}
export function verdictLine(item){
 const firm=String(item?.firmName??'').trim()||'firm not established',audited=short(item?.auditedCommit),verified=item?.verifiedCommit?String(item.verifiedCommit):null,findings=findingsText(item?.findingsOpen);
 const fix=verified!==null&&verified!==String(item?.auditedCommit??''),dep=dependencies(item);
 switch(item?.matchStatus){
  case 'MATCHES':return fix
   ?'Audited by '+firm+' · commit '+audited+' · live code matches fix commit '+short(verified)+' (fixes attested by '+firm+')'+dep+' · '+findings
   :'Audited by '+firm+' · commit '+audited+' · live code matches audited commit'+dep+' · '+findings;
  case 'MATCHED_AT_RELEASE':{
   const block=Number.isSafeInteger(item?.releaseBlock)&&item.releaseBlock>=0?' (block '+item.releaseBlock+')':'';
   return 'Audited by '+firm+' · commit '+audited+' · code matched '+(fix?'fix commit '+short(verified):'audited commit')+' at release'+block+dep+' · '+findings;
  }
  case 'UPGRADED_SINCE_AUDIT':return 'Audited by '+firm+' · audited at commit '+audited+' · upgraded since audit: live code does NOT match audited commit · '+findings;
  case 'NOT_MATCHED':return 'Audited by '+firm+' · audited at commit '+audited+' · live code does NOT match audited commit · '+findings;
  case 'LIVE_UNKNOWN':return 'Audited by '+firm+' · commit '+audited+' · live code match not established right now · '+findings;
  case 'NOT_CHECKED':return 'Audited by '+firm+' (firm-attested) · commit '+audited+' · code match not checked ('+reasonText(item?.reasonCode)+') · '+findings;
  default:return 'Audited by '+firm+' (firm-attested) · commit '+audited+' · code match not checked ('+REASON_TEXT.VERIFY_FAILED+') · '+findings;
 }
}
