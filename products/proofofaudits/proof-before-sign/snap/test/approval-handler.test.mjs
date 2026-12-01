import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
import {developmentSignedProof,developmentTrustFor,readProofFixture} from './dev-runtime-signer.mjs';
// onTransaction for an approve(spender, max) call: the panel shows the unlimited-approval warning, the spender type from
// an unsigned contract-status lookup (EOA / contract / not checked), the contract facts and the audit-listing link.
const snapDir=fileURLToPath(new URL('..',import.meta.url));
const bundle=(await build({entryPoints:['src/index.jsx'],absWorkingDir:snapDir,plugins:[snapDependencies(snapDir)],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',
 define:{POA_ENABLE_MONITORING:'false',POA_MONITORING_URL:JSON.stringify(''),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.9.0'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(developmentTrustFor('1'))}})).outputFiles[0].text;
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
const fixture=readProofFixture('aave-v3-pool-borrow');
const spender='0x'+'5'.repeat(40),approveMax='0x095ea7b3'+spender.slice(2).padStart(64,'0')+'f'.repeat(64);
const approveProof=data=>{const p=clone(fixture.proof);p.transaction={...p.transaction,data};return p;};
const statusBody=hasCode=>({schemaVersion:'poa.contract-status/1',chainId:1,block:{number:1,hash:'0x'+'a'.repeat(64)},signed:false,cachedAt:'2026-10-28T00:00:00.000Z',contracts:[{address:spender,hasCode,proxy:{kind:'DIRECT',implementation:null,admin:null,beacon:null},latestReleasedAudit:null,matchesAuditedBuild:null,upgradedSinceAudit:{value:null,observedBlock:null},sourceVerified:{value:null,provider:null},firmReported:[]}]});
async function check({data=approveMax,status=()=>({ok:true,status:200,json:async()=>statusBody(false)})}={}){
 const proof=approveProof(data),h={fetches:[]};const module={exports:{}};let ui;
 const snap={request:async r=>{if(r.method==='snap_manageState'){if(r.params.operation==='get')return clone(h.state??null);h.state=clone(r.params.newState);return null;}
  if(r.method==='snap_createInterface'){ui=r.params.ui;return 'interface-1';}throw Error('unexpected method '+r.method);}};
 const fetch=async(url,options={})=>{h.fetches.push({url:String(url),body:options.body});
  if(String(url).endsWith('/api/proof/contract-status'))return status();
  const body=developmentSignedProof(proof,{nonce:options.headers['x-poa-nonce'],analysisId:'0f8b1a52-5c4e-4c1d-9a51-6b7f4b1f2c3d'});return {ok:true,status:200,headers:{get:()=>null},json:async()=>clone(body)};};
 vm.runInContext(bundle,vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,crypto:globalThis.crypto,fetch,snap}),{timeout:5000});
 const tx={from:proof.transaction.from,to:proof.transaction.to,data,value:'0x0'};
 h.result=await module.exports.onTransaction({transaction:tx,chainId:'eip155:1',transactionOrigin:'https://app.example.invalid'});h.text=JSON.stringify(ui??h.result.content);return h;
}
test('approve(max) to an EOA: unlimited and EOA warnings, contract facts and the audit-listing link',async()=>{
 const h=await check();
 assert.equal(h.fetches.length,2);
 const lookup=h.fetches.find(f=>f.url.endsWith('/api/proof/contract-status'));assert.deepEqual(JSON.parse(lookup.body),{chainId:1,addresses:[spender]});
 assert.doesNotMatch(h.text,/could not be authenticated|internal error/);
 assert.match(h.text,/Unlimited approval: the spender can move all of this token/);
 assert.match(h.text,/Spender is a wallet \(EOA\), not a contract/);
 assert.match(h.text,/No released audit · source verified \(Sourcify\), not audited · upgradeable ERC-1967 proxy/);
 assert.match(h.text,/"label":"Proxy","children":\{[^}]*"children":"ERC-1967 proxy · implementation 0x728a13…fe03cf"/);
 assert.match(h.text,/Request an audit listing →/);
 assert.match(h.text,/https:\/\/passport\.example\.invalid\/request-audit\?chain=1&address=0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2/);
});
test('a contract spender is named without the EOA warning; a finite approve has no unlimited warning',async()=>{
 const finite='0x095ea7b3'+spender.slice(2).padStart(64,'0')+'1'.padStart(64,'0');
 const h=await check({data:finite,status:()=>({ok:true,status:200,json:async()=>statusBody(true)})});
 assert.doesNotMatch(h.text,/Unlimited approval|Spender is a wallet/);assert.match(h.text,/· contract · unsigned lookup/);
});
test('a failed spender lookup still renders the proof panel with "Spender type not checked"',async()=>{
 for(const status of [()=>({ok:false,status:503,json:async()=>({})}),()=>{throw TypeError('Failed to fetch');}]){
  const h=await check({status});
  assert.match(h.text,/Review coverage · this exact transaction/);assert.match(h.text,/Spender type not checked/);assert.match(h.text,/Unlimited approval/);
  assert.doesNotMatch(h.text,/Spender is a wallet/);
 }
});
test('a non-approval transaction makes no contract-status request',async()=>{
 const h=await check({data:fixture.proof.transaction.data});
 assert.equal(h.fetches.length,1);assert.doesNotMatch(h.text,/Unlimited approval|Spender type/);assert.match(h.text,/Request an audit listing/);
});
