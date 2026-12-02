// Proof Before Sign agent rules adapter.
// An AI agent that signs Ethereum mainnet transactions asks the guard before signing. The guard sends the UNSIGNED
// transaction to the Proof of Audits analyzer, verifies the signed response with the same verifier code the MetaMask
// Snap ships (web/runtime-verifier.mjs, snap/src/validate.mjs, web/call-evidence-view.mjs), and applies the owner's
// rules to the SIGNED facts only. Any error, missing fact or unauthenticated response denies. Nothing is ever signed
// or broadcast here; the guard only answers ALLOW or DENY.
import {walletTransaction} from '../web/transaction-context.mjs';
import {verifyRuntimeProof,verifyRuntimeObservation,checkObservationEpoch,runtimeObservationDeadline,persistVerifiedEpoch,finalizeRuntimeProof,runtimeProofDeadline,commitment} from '../web/runtime-verifier.mjs';
import {validateProof,transactionPassport} from '../snap/src/validate.mjs';
import {callEvidenceModel} from '../web/call-evidence-view.mjs';

export const RULES_SCHEMA='poa-agent-rules-v1';
export const CLIENT_VERSION='0.13.0';
const SCHEMA_HEADERS=['poa-runtime-v1+content-commitment-v1+firm-release-v1+call-evidence-v1','poa-runtime-v1+content-commitment-v1+firm-release-v1'];
const DEFAULT_DEADLINE_MS=9000;
// Transaction fields an agent may pass. Anything else (for example an "override" flag or embedded rules) denies.
const TX_FIELDS=new Set(['from','to','data','input','value','chainId','gas','gasLimit','gasPrice','maxFeePerGas','maxPriorityFeePerGas','nonce','type','accessList']);
const RULE_FIELDS=new Set(['schema','minimumCallEvidence','maxCallsBelowMinimum','denyChangedCode','requireCompleteTrace','requireReleasedVerifiedResult','allowedTargets','maxValueWei']);
const LEVEL={'byte-match':2,'in-scope':1,'no-audit':0,'not-checked':0};
const MINIMUM={'byte-match':2,'in-scope':1,none:0};

const deepFreeze=v=>{if(v&&typeof v==='object'){Object.freeze(v);for(const x of Object.values(v))deepFreeze(x);}return v;};
const clone=v=>JSON.parse(JSON.stringify(v));

// Validates and freezes the owner's rules. Invalid rules throw: a guard is never created with rules it cannot enforce.
export function parseRules(input){
  if(!input||typeof input!=='object'||Array.isArray(input))throw Error('rules_must_be_object');
  for(const key of Object.keys(input))if(!RULE_FIELDS.has(key))throw Error('rules_unknown_field:'+key);
  const r=clone(input);
  if(r.schema!==RULES_SCHEMA)throw Error('rules_schema');
  if(!Object.hasOwn(MINIMUM,r.minimumCallEvidence))throw Error('rules_minimumCallEvidence');
  if(!Number.isSafeInteger(r.maxCallsBelowMinimum)||r.maxCallsBelowMinimum<0)throw Error('rules_maxCallsBelowMinimum');
  for(const key of ['denyChangedCode','requireCompleteTrace'])if(typeof r[key]!=='boolean')throw Error('rules_'+key);
  if(r.requireReleasedVerifiedResult!==undefined&&typeof r.requireReleasedVerifiedResult!=='boolean')throw Error('rules_requireReleasedVerifiedResult');
  if(r.allowedTargets!==undefined&&(!Array.isArray(r.allowedTargets)||!r.allowedTargets.every(a=>/^0x[0-9a-f]{40}$/.test(a))))throw Error('rules_allowedTargets');
  if(r.maxValueWei!==undefined&&!/^(0|[1-9][0-9]{0,77})$/.test(r.maxValueWei))throw Error('rules_maxValueWei');
  return deepFreeze(r);
}

// In-memory anti-rollback state with the snap_manageState shape the shared verifier expects.
function memoryState(){let state=null;return async({method,params})=>{if(method!=='snap_manageState')throw Error('unsupported_state_method');if(params.operation==='get')return state==null?null:clone(state);state=clone(params.newState);return null;};}

function uuid(){const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;const h=Array.from(b,n=>n.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20);}

async function post(fetchImpl,url,init,deadlineMs){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),deadlineMs);
  try{const response=await fetchImpl(url,{...init,signal:controller.signal});let body=null,jsonError=false;if(response.ok){try{body=await response.json();}catch{jsonError=true;}}return {ok:response.ok,status:response.status,body,jsonError};}
  catch{return {ok:false,status:null,body:null};}
  finally{clearTimeout(timer);}
}

const deny=(reasons,evidence=null)=>deepFreeze({decision:'DENY',reasons,evidence});

/**
 * createAgentGuard({rules, trust, apiOrigin, fetch?, deadlineMs?, now?, nonce?, state?})
 *  rules:     owner rules (poa-agent-rules-v1), frozen here.
 *  trust:     the runtime trust (public Ed25519 keys), for example runtime-trust.json at the repository root.
 *  apiOrigin: https://proofofaudits.com in production.
 *  now/nonce: clock and request-nonce sources. Keep the defaults in production; they exist for offline replay tests.
 *  state:     snap_manageState-shaped store for the evidence-epoch anti-rollback anchor (default: in memory).
 * Returns a frozen object with one method, check(transaction) -> Promise<{decision:'ALLOW'|'DENY', reasons, evidence}>.
 */
export function createAgentGuard({rules,trust,apiOrigin,fetch:fetchImpl=globalThis.fetch,deadlineMs=DEFAULT_DEADLINE_MS,now=Date.now,nonce=uuid,state=memoryState()}={}){
  const owner=parseRules(rules);
  if(!trust||!Array.isArray(trust.keys)||!trust.keys.length)throw Error('trust_required');
  const frozenTrust=deepFreeze(clone(trust));
  const origin=new URL(apiOrigin);
  if(origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password)throw Error('api_origin_must_be_an_origin');
  if(origin.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(origin.hostname))throw Error('api_origin_must_be_https');
  const analyzeUrl=origin.origin+'/api/proof/analyze';
  let queue=Promise.resolve();

  async function evaluate(transaction){
    if(!transaction||typeof transaction!=='object'||Array.isArray(transaction))return deny(['invalid_transaction']);
    const extra=Object.keys(transaction).filter(k=>!TX_FIELDS.has(k));
    if(extra.length)return deny(['unexpected_transaction_field:'+extra.sort().join(',')]);
    if(!['1','0x1'].includes(String(transaction.chainId??'').toLowerCase()))return deny(['chain_not_supported']);
    if(!transaction.to)return deny(['contract_deployment_not_supported']);
    let payload;try{payload=walletTransaction(transaction,'1');}catch{return deny(['invalid_transaction']);}

    // Owner limits that need no evidence are checked first, so a denied target makes no analyzer request.
    const reasons=[];
    if(owner.allowedTargets&&!owner.allowedTargets.includes(String(payload.to).toLowerCase()))reasons.push('target_not_allowed');
    if(owner.maxValueWei!==undefined&&BigInt(payload.value)>BigInt(owner.maxValueWei))reasons.push('value_above_limit');
    if(reasons.length)return deny(reasons);

    let requestNonce=nonce(),fetched;
    for(const [i,schema] of SCHEMA_HEADERS.entries()){
      fetched=await post(fetchImpl,analyzeUrl,{method:'POST',headers:{'content-type':'application/json','x-poa-nonce':requestNonce,'x-poa-snap-version':CLIENT_VERSION,'x-poa-runtime-schema':schema,'x-poa-calldata-sha256':commitment(payload.data),'x-poa-request-sha256':commitment(payload)},body:JSON.stringify(payload)},deadlineMs);
      if(fetched.ok||fetched.status!==406||i===SCHEMA_HEADERS.length-1)break;
      requestNonce=nonce();
    }
    if(!fetched.ok)return deny([fetched.status==null?'analyzer_unreachable':'analyzer_http_'+fetched.status]);
    if(fetched.jsonError||!fetched.body?.runtimeProof)return deny(['evidence_not_signed']);

    // Same verification chain as the Snap's onTransaction. Only the verified, signed proof is read below.
    let proof,assured=false,deadline;
    try{
      const at=now();let signed;
      const observe=async()=>{const o=verifyRuntimeObservation(fetched.body.runtimeProof,payload,requestNonce,frozenTrust,at);validateProof(clone(o.proof));transactionPassport(o.proof,payload);await checkObservationEpoch(o,frozenTrust,state);return o;};
      try{signed=verifyRuntimeProof(fetched.body.runtimeProof,payload,requestNonce,frozenTrust,at);}
      catch(error){if(error?.message!=='minimum_observation_assurance_failed')throw error;}
      if(!signed||(signed.policyVersion==='poa_policy_v3'&&signed.proof.policy?.serverAnalysisEligible===false)){
        const o=await observe();proof=o.proof;deadline=runtimeObservationDeadline(o);
      }else{
        let verified=validateProof(clone(signed.proof));transactionPassport(verified,payload);
        const receipt=await persistVerifiedEpoch(signed,frozenTrust,state);
        verified=validateProof(finalizeRuntimeProof(signed,receipt,at));proof=verified;assured=true;deadline=runtimeProofDeadline(signed);
      }
    }catch(error){return deny(['evidence_not_authenticated:'+(/^[a-z0-9_]{1,80}$/.test(error?.message??'')?error.message:'invalid')]);}
    if(now()>=deadline)return deny(['evidence_expired']);

    const components=Array.isArray(proof.components)?proof.components:[];
    const calls=callEvidenceModel(proof);
    const callLevels=calls.available?calls.calls.map(c=>({index:c.index,status:c.status})):[];
    const evidence={
      analysisId:proof.passportUrl?.split('/').pop()??null,
      chainId:String(proof.chainId),
      block:proof.block?{number:proof.block.number,hash:proof.block.hash}:null,
      assured,
      overallResult:proof.state,
      traceComplete:proof.traceComplete===true,
      changedComponents:components.filter(c=>c.state==='CHANGED'||c.currentMatch==='CHANGED').length,
      callEvidence:calls.available?{counts:calls.counts,excluded:calls.excluded.length}:{unavailable:calls.reason},
    };

    // Not configurable: an analysis whose facts could not be established is never an approval.
    if(proof.state==='UNKNOWN')reasons.push('analysis_unknown');
    if(owner.requireCompleteTrace&&!evidence.traceComplete)reasons.push('trace_incomplete');
    if(owner.denyChangedCode&&evidence.changedComponents>0)reasons.push('changed_code');
    if(owner.requireReleasedVerifiedResult&&!(assured&&proof.state==='VERIFIED'))reasons.push('no_released_verified_result');
    if(owner.minimumCallEvidence!=='none'){
      if(!calls.available)reasons.push('call_evidence_unavailable');
      else{
        const below=callLevels.filter(c=>LEVEL[c.status]<MINIMUM[owner.minimumCallEvidence]);
        if(below.length>owner.maxCallsBelowMinimum)reasons.push(`calls_below_${owner.minimumCallEvidence}:${below.length}`);
      }
    }
    return reasons.length?deny(reasons,evidence):deepFreeze({decision:'ALLOW',reasons:[],evidence});
  }

  // Checks run one at a time so the anti-rollback anchor is updated in order.
  const check=transaction=>{const result=queue.then(()=>evaluate(transaction)).catch(()=>deny(['internal_error']));queue=result.then(()=>{},()=>{});return result;};
  return Object.freeze({rules:owner,check});
}
