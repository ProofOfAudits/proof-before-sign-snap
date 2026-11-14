// Reason code -> user text. Unknown codes are "Not established", never a positive claim.
export const REASON_TEXT={
 no_released_review:'PoA has no released review for this contract',
 routing_unresolved:'Proxy target could not be resolved',
 timeout:'timed out after 9 s',
 network:'network error',
 internal_error:'internal error',
};
export function reasonText(code){return Object.hasOwn(REASON_TEXT,code)?REASON_TEXT[code]:'Not established';}
// Failure detail for a fetchWithDeadline result: timeout, network error or the HTTP status.
export function fetchFailureText(result,seconds=9){
 if(result?.reason==='timeout')return 'timed out after '+seconds+' s';
 if(result?.reason==='network')return 'network error';
 const match=/^http_([0-9]{3})$/.exec(String(result?.reason??''));
 if(match?.[1]==='429')return 'too many checks right now (429)';
 return match?'service returned '+match[1]:'Not established';
}
// Verifier error codes shown after "Proof failed verification". Anything else collapses to a fixed code.
export function verifierCode(error){const code=String(error?.message??'');return /^[a-z0-9_]{1,80}$/.test(code)?code:'invalid_proof';}
