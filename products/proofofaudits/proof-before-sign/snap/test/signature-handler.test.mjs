import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
import {developmentTrustFor} from './dev-runtime-signer.mjs';
// Built onSignature handler with a stubbed fetch and snap.request. Permit/Permit2 only; exact request body.
const snapDir=fileURLToPath(new URL('..',import.meta.url));
const bundle=(await build({entryPoints:['src/index.jsx'],absWorkingDir:snapDir,plugins:[snapDependencies(snapDir)],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',
 define:{POA_ENABLE_MONITORING:'false',POA_MONITORING_URL:JSON.stringify(''),POA_API_URL:JSON.stringify('https://runtime.example.invalid'),POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid'),POA_VERSION:JSON.stringify('0.8.0'),POA_DEBUG:'false',POA_RUNTIME_TRUST:JSON.stringify(developmentTrustFor('1'))}})).outputFiles[0].text;
const addr=n=>'0x'+n.repeat(40);
const permit=(chainId=1)=>({from:addr('1'),signatureMethod:'eth_signTypedData_v4',data:{domain:{chainId,verifyingContract:addr('2')},primaryType:'Permit',types:{Permit:[{name:'owner',type:'address'},{name:'spender',type:'address'},{name:'value',type:'uint256'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]},message:{owner:addr('1'),spender:addr('3'),value:'123456789',nonce:'77',deadline:'2000000001'}}});
const permit2=()=>({from:addr('1'),signatureMethod:'eth_signTypedData_v4',data:{domain:{chainId:'0x1',verifyingContract:addr('2')},primaryType:'PermitBatch',types:{PermitBatch:[{name:'details',type:'PermitDetails[]'},{name:'spender',type:'address'},{name:'sigDeadline',type:'uint256'}],PermitDetails:[{name:'token',type:'address'},{name:'amount',type:'uint160'},{name:'expiration',type:'uint48'},{name:'nonce',type:'uint48'}]},message:{details:[{token:addr('4'),amount:'5',expiration:'2000000002',nonce:'6'},{token:addr('2'),amount:'5',expiration:'2000000002',nonce:'6'}],spender:addr('3'),sigDeadline:'2000000003'}}});
const statusBody=addresses=>({schemaVersion:'poa.contract-status/1',chainId:1,block:{number:21000000,hash:'0x'+'a'.repeat(64)},signed:false,cachedAt:'2026-10-26T00:00:00.000Z',contracts:addresses.map((address,i)=>i===0?{address,hasCode:true,proxy:{kind:'ERC1967',implementation:addr('9'),admin:null,beacon:null},latestReleasedAudit:{firmId:'f',firmName:'Example Firm',reportTitle:'Example audit',auditedCommit:'c'.repeat(40),auditDate:'2026-01-02'},matchesAuditedBuild:false,upgradedSinceAudit:{value:true,observedBlock:20999999},sourceVerified:{value:true,provider:'SOURCIFY'},firmReported:[]}:{address,hasCode:i!==2,proxy:{kind:'DIRECT',implementation:address,admin:null,beacon:null},latestReleasedAudit:null,matchesAuditedBuild:null,upgradedSinceAudit:{value:null,observedBlock:null},sourceVerified:{value:null,provider:null},firmReported:[]})});
function load({settings,respond}={}){
 const h={fetches:[],state:settings?{settings:{schemaVersion:'poa.settings.v1',alerts:'OFF',...settings}}:null};const module={exports:{}};
 const snap={request:async r=>{if(r.method==='snap_manageState'){if(r.params.operation==='get')return h.state;h.state=r.params.newState;return null;}throw Error('unexpected method '+r.method);}};
 const fetch=async(url,options={})=>{h.fetches.push({url:String(url),method:options.method,headers:options.headers,body:options.body});return respond?respond(JSON.parse(options.body)):{ok:true,status:200,json:async()=>statusBody(JSON.parse(options.body).addresses)};};
 vm.runInContext(bundle,vm.createContext({module,exports:module.exports,console,URL,TextEncoder,TextDecoder,setTimeout,clearTimeout,AbortController,crypto:globalThis.crypto,fetch,snap}),{timeout:5000});
 h.sign=signature=>module.exports.onSignature({signature,signatureOrigin:undefined});return h;
}
test('ERC-2612 permit posts exactly {chainId:1,addresses} and renders a critical status lookup',async()=>{
 const h=load(),result=await h.sign(permit());
 assert.equal(h.fetches.length,1);assert.equal(h.fetches[0].url,'https://runtime.example.invalid/api/proof/contract-status');assert.equal(h.fetches[0].method,'POST');
 assert.deepEqual(JSON.parse(h.fetches[0].body),{chainId:1,addresses:[addr('3'),addr('2')]});
 assert.doesNotMatch(h.fetches[0].body,/owner|nonce|deadline|value|123456789|2000000001|signature/i);assert.deepEqual(Object.keys(h.fetches[0].headers),['content-type']);
 assert.equal(result.severity,'critical');const s=JSON.stringify(result.content);
 assert.match(s,/Status lookup, not a transaction proof/);assert.match(s,/spender · 0x3{40}/);assert.match(s,/token · verifying contract · 0x2{40}/);
 assert.match(s,/Example Firm · Example audit · commit cccccccccccc · 2026-01-02/);assert.match(s,/"label":"Implementation matches audited build","children":\{[^}]*"children":"not matched"/);
 assert.match(s,/"label":"Open findings at audit release","children":\{[^}]*"children":"not reported"/);
 assert.match(s,/yes \(first observed at block 20999999\)/);assert.match(s,/yes \(source verified ≠ audited\)/);assert.match(s,/unknown \(source verified ≠ audited\)/);
});
// AC31 (unit): a firm auto-release surfaces through the single released-audit rendering (statusAuditRows), reading the
// contract-status legacy fields that the backend's fillFromFirm() populates from the newest firm release (latestReleasedAudit,
// matchesAuditedBuild, upgradedSinceAudit). A MATCHES release renders "matches"; a NOT_CHECKED release renders "not checked".
// This keeps ONE consistent Snap/firm released-audit rendering (snap 0.10.0) across the transaction and signature panels.
const firmLatest=over=>({firmId:'f1',firmName:'ChainSecurity',reportTitle:'Aave V4 audit',auditedCommit:'cdacec509e4f848bff1a5556f503afa83eee3b79',auditDate:'2026-03-23',findingsOpen:{critical:0,high:0,medium:0,low:0},...over});
// fillFromFirm(): MATCHES -> matchesAuditedBuild true; NOT_MATCHED/UPGRADED_SINCE_AUDIT -> false; NOT_CHECKED/LIVE_UNKNOWN -> null.
const firmStatusBody=(addresses,{latest,matches,upgraded})=>({schemaVersion:'poa.contract-status/1',chainId:1,block:{number:21000000,hash:'0x'+'a'.repeat(64)},signed:false,cachedAt:'2026-10-26T00:00:00.000Z',contracts:addresses.map((address,i)=>({address,hasCode:true,proxy:{kind:'ERC1967',implementation:addr('9'),admin:null,beacon:null},latestReleasedAudit:i===0?latest:null,matchesAuditedBuild:i===0?matches:null,upgradedSinceAudit:i===0?upgraded:{value:null,observedBlock:null},sourceVerified:{value:null,provider:null},firmReported:[]}))});
test('a firm auto-release renders through the single released-audit rendering (AC31)',async()=>{
 const matches=await load({respond:body=>({ok:true,status:200,json:async()=>firmStatusBody(body.addresses,{latest:firmLatest(),matches:true,upgraded:{value:false,observedBlock:null}})})}).sign(permit());
 const s=JSON.stringify(matches.content);
 assert.match(s,/"label":"Audited by","children":\{[^}]*"children":"ChainSecurity · Aave V4 audit · commit cdacec509e4f · 2026-03-23"/);
 assert.match(s,/"label":"Implementation matches audited build","children":\{[^}]*"children":"matches"/);
 assert.doesNotMatch(s,/Human/);
 const notChecked=await load({respond:body=>({ok:true,status:200,json:async()=>firmStatusBody(body.addresses,{latest:firmLatest({findingsOpen:null}),matches:null,upgraded:{value:null,observedBlock:null}})})}).sign(permit());
 const n=JSON.stringify(notChecked.content);
 assert.match(n,/"label":"Audited by","children":\{[^}]*"children":"ChainSecurity · Aave V4 audit · commit cdacec509e4f · 2026-03-23"/);
 assert.match(n,/"label":"Implementation matches audited build","children":\{[^}]*"children":"not checked"/);
});
test('Permit2 batch posts deduplicated spender, verifying contract and tokens only',async()=>{
 const h=load();const result=await h.sign(permit2());
 assert.deepEqual(JSON.parse(h.fetches[0].body),{chainId:1,addresses:[addr('3'),addr('2'),addr('4')]});
 assert.match(JSON.stringify(result.content),/No contract code at this address/);
});
// 0.10.0: every signature gets a panel (never null). SIWE, text and other typed data have no severity.
test('personal_sign, SIWE, other typed data, non-mainnet domains and paused checks render a panel, never null',async()=>{
 const siwe={from:addr('1'),signatureMethod:'personal_sign',data:'0x'+Buffer.from('example.com wants you to sign in with your Ethereum account:\n'+addr('1')+'\n\nChain ID: 1').toString('hex')};
 const mail=permit();mail.data.primaryType='Mail';mail.data.types={Mail:[{name:'contents',type:'string'}]};mail.data.message={contents:'hello'};
 for(const [signature,severity,fetches,words] of [[siwe,undefined,0,/Sign-in request \(SIWE\)/],[{from:addr('1'),signatureMethod:'personal_sign',data:'0x68656c6c6f'},undefined,0,/Personal message signature.*Message: hello/],[mail,undefined,1,/Typed-data signature: meaning not checked/],[permit(137),'critical',0,/Chain 137 not yet covered: no status lookup was made/],[permit(31337),'critical',0,/Chain 31337 not yet covered/],[undefined,'critical',0,/Not checked: internal error/]]){
  const h=load(),result=await h.sign(signature);assert.ok(result,String(signature));assert.equal(result.severity,severity);assert.equal(h.fetches.length,fetches);assert.match(JSON.stringify(result.content),words);
  for(const f of h.fetches)assert.deepEqual(JSON.parse(f.body),{chainId:1,addresses:[addr('2')]});
 }
 for(const settings of [{checks:'PAUSED',pausedAll:false},{checks:'ON',pausedAll:true}]){const h=load({settings}),result=await h.sign(permit());assert.equal(result.severity,undefined);assert.match(JSON.stringify(result.content),/Checks paused.*Nothing was sent/);assert.equal(h.fetches.length,0);}
});
test('lookup failures still show a critical "PoA unavailable — could not check" panel',async()=>{
 for(const [respond,detail] of [[()=>({ok:false,status:503,json:async()=>({})}),/service returned 503/],[()=>{throw TypeError('Failed to fetch');},/network error/],[()=>({ok:true,status:200,json:async()=>({schemaVersion:'other'})}),/invalid response/]]){
  const result=await load({respond}).sign(permit());assert.equal(result.severity,'critical');const s=JSON.stringify(result.content);
  assert.match(s,/PoA unavailable — could not check/);assert.match(s,detail);assert.doesNotMatch(s,/Example Firm/);
 }
});
// 0.9.0: at most 5 addresses per request (a cold 10-address batch is two parallel requests), facts and warnings.
const batch8=()=>{const p=permit2();p.data.message.details=['4','5','6','7','8','9','a','b'].map(n=>({token:addr(n),amount:'5',expiration:'2000000002',nonce:'6'}));return p;};
test('a Permit2 batch with 8 tokens (10 addresses) sends 2 requests of at most 5 addresses and renders every row',async()=>{
 const h=load();const result=await h.sign(batch8());
 assert.equal(h.fetches.length,2);const bodies=h.fetches.map(f=>JSON.parse(f.body).addresses);
 assert.ok(bodies.every(b=>b.length<=5));assert.deepEqual(bodies.flat(),[addr('3'),addr('2'),...['4','5','6','7','8','9','a','b'].map(addr)]);
 const s=JSON.stringify(result.content);for(const n of ['3','2','4','b'])assert.match(s,new RegExp('0x'+n+'{40}'));
 assert.doesNotMatch(s,/PoA unavailable/);
});
test('one failed batch marks only its own addresses; the other batch still renders',async()=>{
 let calls=0;const h=load({respond:body=>{calls++;if(body.addresses.includes(addr('3')))return {ok:false,status:503,json:async()=>({})};return {ok:true,status:200,json:async()=>statusBody(body.addresses)};}});
 const s=JSON.stringify((await h.sign(batch8())).content);assert.equal(calls,2);
 assert.match(s,/PoA unavailable — could not check · service returned 503/);assert.match(s,/Example Firm/,'the second batch rendered its audit');
 assert.doesNotMatch(s,/"children":"PoA unavailable — could not check"/,'no whole-panel failure');
});
test('unlimited Permit to a wallet spender: both warnings, proxy row and the audit-listing link',async()=>{
 const p=permit();p.data.message.value=(2n**256n-1n).toString();
 const h=load({respond:body=>({ok:true,status:200,json:async()=>({...statusBody(body.addresses),contracts:statusBody(body.addresses).contracts.map(c=>c.address===addr('3')?{...c,hasCode:false}:{...c,latestReleasedAudit:null,sourceVerified:{value:true,provider:'SOURCIFY'},proxy:{kind:'ERC1967',implementation:addr('9'),admin:addr('8'),beacon:null}})})})});
 const s=JSON.stringify((await h.sign(p)).content);
 assert.match(s,/Unlimited approval: the spender can move all of this token/);assert.match(s,/Spender is a wallet \(EOA\), not a contract/);
 assert.match(s,/"label":"Proxy","children":\{[^}]*"children":"ERC-1967 proxy · implementation 0x9{40}"/);assert.match(s,/"label":"Upgrade admin","children":\{[^}]*"children":"0x8{40}"/);
 assert.match(s,/Source verified \(Sourcify\), not audited/);
 assert.match(s,/Request an audit listing →/);assert.match(s,/request-audit\?chain=1&address=0x2{40}/);
});
