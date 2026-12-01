// Test-only replay of a recorded analyzer response through the built Snap onTransaction (node:vm bundle).
// The clock is fixed one second after the response's signed issuedAt and the request nonce is the recorded one,
// so a recorded PRODUCTION response verifies offline against the production trust exactly as it did when it was
// recorded. No network request leaves the process: fetch is answered from `responses`.
import {build} from 'esbuild';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';

const snapDir=fileURLToPath(new URL('..',import.meta.url));
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
export const readJson=url=>JSON.parse(readFileSync(url,'utf8'));
export const productionTrust=readJson(new URL('../trust/production-ethereum-v2v3.json',import.meta.url));

const bundles=new Map();
// The release entry point built with the given trust (same plugin and defines as the handler tests).
export function bundleFor(trust){
  const key=JSON.stringify(trust);
  if(!bundles.has(key))bundles.set(key,build({entryPoints:['src/index.jsx'],plugins:[snapDependencies(snapDir)],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',
    define:{POA_ENABLE_MONITORING:'false',POA_MONITORING_URL:JSON.stringify(''),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.12.0'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(trust)}}).then(r=>r.outputFiles[0].text));
  return bundles.get(key);
}

export const signedContent=record=>JSON.parse(Buffer.from(record.body.runtimeProof.content,'base64').toString('utf8'));
export const okResponse=body=>()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>clone(body)});
export const statusResponse=status=>()=>({ok:false,status,headers:{get:()=>null},json:async()=>({error:'synthetic'})});
const nonceBytes=nonce=>Uint8Array.from(Buffer.from(nonce.replaceAll('-',''),'hex'));
const walletValue=value=>'0x'+BigInt(value??0).toString(16);

// record: {request:{payload,nonce},body}. Options override the nonce the Snap generates, the clock and the responses.
export async function replayRecord(record,{trust=productionTrust,responses=[okResponse(record.body)],nonce=record.request.nonce,now}={}){
  const issuedAt=Date.parse(signedContent(record).issuedAt),clock=now??issuedAt+1000;
  const queue=[nonceBytes(nonce)];
  const fixedCrypto={getRandomValues:a=>{if(queue.length&&a.length===16){a.set(queue.shift());return a;}return globalThis.crypto.getRandomValues(a);},subtle:globalThis.crypto.subtle};
  class FixedDate extends Date{constructor(...a){super(...(a.length?a:[clock]));}static now(){return clock;}}
  const h={fetches:[],store:null,ui:undefined,context:undefined};const module={exports:{}};
  const snap={request:async r=>{
    if(r.method==='snap_manageState'){if(r.params.operation==='get')return clone(h.store);h.store=clone(r.params.newState);return null;}
    if(r.method==='snap_createInterface'||r.method==='snap_updateInterface'){h.ui=r.params.ui;h.context=clone(r.params.context);return r.method==='snap_createInterface'?'interface-1':null;}
    throw Error('unexpected method '+r.method);}};
  const fetch=async(url,options={})=>{h.fetches.push({url:String(url),headers:options.headers,body:options.body});
    if(String(url).endsWith('/api/proof/contract-status'))return {ok:false,status:503,headers:{get:()=>null},json:async()=>({})};
    const analyses=h.fetches.filter(f=>f.url.endsWith('/api/proof/analyze')).length;return responses[Math.min(analyses-1,responses.length-1)]();};
  vm.runInContext(await bundleFor(trust),vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,crypto:fixedCrypto,Date:FixedDate,fetch,snap}),{timeout:5000});
  const p=record.request.payload;
  const result=await module.exports.onTransaction({transaction:{from:p.from,to:p.to,data:p.data,value:walletValue(p.value)},chainId:'eip155:'+p.chainId,transactionOrigin:'https://app.example.invalid'});
  h.screen=JSON.stringify(h.ui??result?.content);
  h.analyses=h.fetches.filter(f=>f.url.endsWith('/api/proof/analyze')).length;
  h.click=async name=>{await module.exports.onUserInput({id:'interface-1',event:{type:'ButtonClickEvent',name},context:h.context});return JSON.stringify(h.ui);};
  return h;
}

// The value shown in a Row with this label, or undefined.
export const rowValue=(screen,label)=>new RegExp('"label":"'+label.replace(/[()]/g,'\\$&')+'","children":\\{[^}]*"children":"([^"]*)"').exec(screen)?.[1];
