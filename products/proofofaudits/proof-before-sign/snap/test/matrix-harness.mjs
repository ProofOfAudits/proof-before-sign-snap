import {build} from 'esbuild';import vm from 'node:vm';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
import {developmentSignedProof,developmentTrustFor,readProofFixture,syntheticUnknown,syntheticReleasedMatch,SYNTHETIC_AUDIT,SYNTHETIC_PROTECTED_EVIDENCE} from './dev-runtime-signer.mjs';
// Test-only harness for the interception matrices: the built Snap entry point in node:vm with a stubbed fetch and
// snap.request. Proofs are SYNTHETIC variants of the recorded mainnet Aave borrow (or minimal signed UNKNOWN proofs),
// signed per request with the PUBLIC development key re-scoped to chain 1 in the test bundle only.
const snapDir=fileURLToPath(new URL('..',import.meta.url));
let bundlePromise;
const bundle=()=>bundlePromise??=build({entryPoints:['src/index.jsx'],absWorkingDir:snapDir,plugins:[snapDependencies(snapDir)],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',
 define:{POA_ENABLE_MONITORING:'false',POA_MONITORING_URL:JSON.stringify(''),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.10.0'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(developmentTrustFor('1'))}}).then(r=>r.outputFiles[0].text);
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
export const fixture=readProofFixture('aave-v3-pool-borrow');
export const FROM=fixture.proof.transaction.from,POOL=fixture.proof.transaction.to,EOA='0x'+'7'.repeat(40),spender='0x'+'5'.repeat(40),token='0x'+'cd'.repeat(20);
export const MORPHO='0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb';
const ANALYSIS_ID='0f8b1a52-5c4e-4c1d-9a51-6b7f4b1f2c3d';
// Recorded proof bound to the request body (the runtime binds the proof to the exact wallet request).
export const recordedFor=(extra={})=>body=>({...clone(fixture.proof),...clone(extra),target:body.to,transaction:body});
// Minimal signed UNKNOWN proof as the runtime returns it for an EOA transfer or a server deadline.
export const unknownFor=(reasons,{block=fixture.proof.block}={})=>body=>syntheticUnknown(body,reasons,{block});
export const statusBody=(addresses,hasCode=false)=>({schemaVersion:'poa.contract-status/1',chainId:1,block:{number:1,hash:'0x'+'a'.repeat(64)},signed:false,cachedAt:'2026-10-28T00:00:00.000Z',contracts:addresses.map(address=>({address,hasCode,proxy:{kind:'DIRECT',implementation:null,admin:null,beacon:null},latestReleasedAudit:null,matchesAuditedBuild:null,upgradedSinceAudit:{value:null,observedBlock:null},sourceVerified:{value:null,provider:null},firmReported:[]}))});
// One fresh module load per case. proof(body) builds the signed proof; analyze(options) overrides the analyze response.
// With a `signature` key (even undefined) onSignature runs; otherwise onTransaction.
export async function run(options={}){
 const {tx,chainId='eip155:1',proof=recordedFor(),analyze,status,settings,hasCode=false,signature}=options;
 const h={fetches:[],state:settings?{settings:{schemaVersion:'poa.settings.v1',alerts:'OFF',...settings}}:null};const module={exports:{}};let ui;
 const snap={request:async r=>{if(r.method==='snap_manageState'){if(r.params.operation==='get')return clone(h.state);h.state=clone(r.params.newState);return null;}
  if(r.method==='snap_createInterface'){ui=r.params.ui;return 'interface-1';}throw Error('unexpected method '+r.method);}};
 const fetch=async(url,options={})=>{h.fetches.push({url:String(url),body:options.body});
  if(String(url).endsWith('/api/proof/contract-status'))return status?status(JSON.parse(options.body)):{ok:true,status:200,json:async()=>statusBody(JSON.parse(options.body).addresses,hasCode)};
  if(analyze)return analyze(options);
  const signed=developmentSignedProof(proof(JSON.parse(options.body)),{nonce:options.headers['x-poa-nonce'],analysisId:ANALYSIS_ID});
  return {ok:true,status:200,headers:{get:()=>null},json:async()=>clone(signed)};};
 vm.runInContext(await bundle(),vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,crypto:globalThis.crypto,fetch,snap}),{timeout:5000});
 h.result=Object.hasOwn(options,'signature')?await module.exports.onSignature({signature}):await module.exports.onTransaction({transaction:tx,chainId,transactionOrigin:'https://app.example.invalid'});
 h.text=JSON.stringify(ui??h.result?.content);h.analyses=h.fetches.filter(f=>f.url.endsWith('/api/proof/analyze')).length;h.statusBodies=h.fetches.filter(f=>f.url.endsWith('/api/proof/contract-status')).map(f=>JSON.parse(f.body));
 return h;
}
export const audit=SYNTHETIC_AUDIT,protectedEvidence=SYNTHETIC_PROTECTED_EVIDENCE;
export const releasedMatch=proof=>syntheticReleasedMatch(proof);
export function changedSinceAudit(proof){
 const p=clone(proof),c=p.components[1];p.evidenceEpochUsed=1;
 Object.assign(c,{state:'CHANGED',currentMatch:'CHANGED',reason:'Implementation differs from the reviewed version.',audit:audit({critical:1,high:2,medium:0,low:3}),upgradedSinceAudit:{value:true,observedBlock:21000000,source:'UPGRADE_NOTICE'},
  previousReview:{id:'synthetic-previous-review',auditor:'Synthetic auditor',reviewer:'synthetic-reviewer',report:'https://example.invalid/report',chainId:p.chainId,deployment:c.context,implementation:'0x'+'1'.repeat(40),runtimeHash:'0x'+'a'.repeat(64),functions:[{selector:c.selector,signature:c.signature,coverageLevel:'FUNCTION_REVIEW_CONFIRMED'}],protectedEvidence}});
 return p;
}
