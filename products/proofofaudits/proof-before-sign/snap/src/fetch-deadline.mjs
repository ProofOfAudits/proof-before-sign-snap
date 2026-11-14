// Hard deadline for every POA request made from MetaMask. Never throws and never leaves a promise pending
// past `ms`. Uses AbortController only when the execution environment provides it; the setTimeout race is
// always armed. Globals are read inside the function, never at module scope (bundle audit).
export function fetchWithDeadline(url,init,ms,{json=false}={}){
 return new Promise(resolve=>{
  let settled=false,timer;
  const controller=typeof AbortController==='function'?new AbortController():null;
  const finish=value=>{if(settled)return;settled=true;if(timer!==undefined)clearTimeout(timer);resolve(value);};
  try{timer=setTimeout(()=>{try{controller?.abort();}catch{/* best effort */}finish({ok:false,reason:'timeout'});},ms);}catch{finish({ok:false,reason:'network'});return;}
  let pending;
  try{pending=fetch(url,controller?{...init,signal:controller.signal}:init);}catch{finish({ok:false,reason:'network'});return;}
  Promise.resolve(pending).then(async response=>{
   if(!response||typeof response.status!=='number')return finish({ok:false,reason:'network'});
   if(!response.ok)return finish({ok:false,reason:'http_'+response.status,status:response.status});
   if(!json)return finish({ok:true,response});
   // The body is read inside the same deadline; a malformed body is a proof failure, not a network error.
   try{finish({ok:true,response,body:await response.json()});}catch{finish({ok:true,response,body:undefined,jsonError:true});}
  },()=>finish({ok:false,reason:'network'}));
 });
}
// The HTTP status class of a failed fetch (4xx rejected request vs. unavailable service).
export function failureKind(result){if(result?.ok)return null;const status=result?.status;return Number.isInteger(status)&&status>=400&&status<500?'rejected':'unavailable';}
