import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
const snapDir=fileURLToPath(new URL('..',import.meta.url));
// Handler-level replay of a recorded, production-signed Ethereum mainnet response (docs/release/0.6.1/evidence).
// The built onTransaction verifies it with the pinned production v2 trust; the clock and request nonce are
// fixed to the recorded values so the real signature and binding checks run unchanged. No network is used.
const trust=JSON.parse(readFileSync(new URL('../trust/production-ethereum-v2.json',import.meta.url),'utf8'));
const record=JSON.parse(readFileSync(new URL('../../docs/release/0.6.1/evidence/mainnet-usdc-transfer.json',import.meta.url),'utf8'));
const bundle=(await build({entryPoints:['src/index.jsx'],plugins:[snapDependencies(snapDir)],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',define:{POA_ENABLE_MONITORING:'false',POA_MONITORING_URL:JSON.stringify(''),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.6.1'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(trust)}})).outputFiles[0].text;
const clone=v=>v==null?v:JSON.parse(JSON.stringify(v));
async function replay({now=Date.parse(record.verification.signer.issuedAt)+1000,body=record.response.body}={}){
 const nonceBytes=Uint8Array.from(Buffer.from(record.request.headers['x-poa-nonce'].replaceAll('-',''),'hex'));let nonceUsed=false;
 const fixedCrypto={getRandomValues:a=>{if(!nonceUsed&&a.length===16){nonceUsed=true;a.set(nonceBytes);return a;}return globalThis.crypto.getRandomValues(a);},subtle:globalThis.crypto.subtle};
 class FixedDate extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
 const h={fetches:[],store:{value:null},ui:undefined};const module={exports:{}};
 const snap={request:async r=>{if(r.method==='snap_manageState'){if(r.params.operation==='get')return clone(h.store.value);h.store.value=clone(r.params.newState);return null;}
  if(r.method==='snap_createInterface'){h.ui=r.params.ui;return 'interface-1';}throw Error('unexpected method '+r.method);}};
 const fetch=async(url,options={})=>{h.fetches.push({url:String(url),method:options.method??'GET',headers:options.headers,body:options.body});return {ok:true,status:200,headers:{get:()=>null},json:async()=>clone(body)};};
 const context=vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,crypto:fixedCrypto,Date:FixedDate,fetch,snap});
 vm.runInContext(bundle,context,{timeout:5000});
 const tx={from:'0x000000000000000000000000000000000000dEaD',to:'0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',data:record.request.body.data,value:'0x0'};
 const result=await module.exports.onTransaction({transaction:tx,chainId:'eip155:1',transactionOrigin:'https://app.example.invalid'});
 return {...h,result,screen:JSON.stringify(h.ui??result)};
}
test('recorded production mainnet UNKNOWN proof (zero components) verifies and shows Components: Not established, never 0 unknown',async()=>{
 assert.equal(record.outcome,'PASS');assert.equal(record.verification.counts.total,0,'fixture is the zero-component production shape');assert.equal(record.verification.state,'UNKNOWN');
 const h=await replay();
 assert.equal(h.fetches.length,1);assert.equal(h.fetches[0].headers['x-poa-snap-version'],'0.6.1');assert.equal(h.fetches[0].headers['x-poa-nonce'],record.request.headers['x-poa-nonce']);assert.equal(h.fetches[0].body,JSON.stringify(record.request.body),'same bound request as the recorded POST');
 assert.ok(h.store.value?.runtimeEpochs?.[trust.trustDomain],'verified epoch persisted: the production signature was accepted');
 assert.doesNotMatch(h.screen,/could not be authenticated/);
 assert.match(h.screen,/"label":"Chain"[^\]]*Ethereum mainnet \(chainId 1\)/);
 assert.match(h.screen,/"label":"Contract"[^\]]*0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48/);
 assert.match(h.screen,/"label":"Components","children":\{[^}]*"children":"Not established"/);
 assert.doesNotMatch(h.screen,/0 reviewed|0 unknown/);
 assert.doesNotMatch(h.screen,/Current review coverage confirmed/);
});
test('the same recorded proof is rejected after expiry and when tampered, with no counts shown',async()=>{
 const expired=await replay({now:Date.parse(record.verification.signer.expiresAt)+1000});
 assert.doesNotMatch(expired.screen,/"label":"Components"/);assert.equal(expired.store.value?.runtimeEpochs,undefined);
 const env=record.response.body.runtimeProof,tamperedBody={...record.response.body,runtimeProof:{...env,payload:Buffer.from(Buffer.from(env.payload,'base64').toString().replace('"UNKNOWN"','"VERIFIED"')).toString('base64')}};
 const tampered=await replay({body:tamperedBody});
 assert.match(tampered.screen,/POA proof could not be authenticated/);assert.doesNotMatch(tampered.screen,/"label":"Components"/);
});
