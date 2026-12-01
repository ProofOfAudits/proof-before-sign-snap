import {test} from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import vm from 'node:vm';
import {fileURLToPath} from 'node:url';import {snapDependencies} from '../scripts/snap-dependencies.mjs';
import {approve,multicall,safeExec,transfer} from './abi-fixtures.mjs';
import {run,recordedFor,unknownFor,releasedMatch,changedSinceAudit,fixture,FROM,POOL,EOA,spender,token,MORPHO} from './matrix-harness.mjs';
// Panel wording rule (AGENTS.md): no panel may call anything "safe". The only allowed forms are the Safe multisig
// product names "Safe (multisig)" and "Safe N-of-M". Every panel variant of both interception matrices is rendered.
const ALLOWED=[/Safe \(multisig\)/g,/Safe [0-9]+-of-[0-9]+/g];
const assertNoSafe=(text,name)=>{let s=text;for(const re of ALLOWED)s=s.replace(re,'');const m=/\bsafe\b/i.exec(s);assert.equal(m,null,name+': '+(m?s.slice(Math.max(0,m.index-80),m.index+40):''));};
const market={marketId:'0x'+'b3'.repeat(32),loanToken:'0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',collateralToken:'0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0',oracle:'0x'+'4'.repeat(40),irm:'0x'+'3'.repeat(40),lltv:'945000000000000000',configuration:'MATCH',materialDependencies:[]};
const interaction={title:'Supply 1.0 USDC',asset:market.loanToken,amount:'1.0',blockNumber:'0x1',provenance:'PINNED_MARKET_METADATA',market};
const tx=(to,data='0x',value='0x0')=>({from:FROM,to,data,value});
const fail=status=>()=>({ok:false,status,headers:{get:()=>null},json:async()=>({})});
const transactions={
 'eth-to-eoa':{tx:tx(EOA,'0x','0x1'),proof:unknownFor(['no_contract_code'])},
 'weth-deposit':{tx:tx(POOL,'0xd0e30db0','0x1')},
 create:{tx:{from:FROM,data:'0x6080',value:'0x0'}},
 approve:{tx:tx(POOL,approve(spender))},
 'nested-multicall':{tx:tx(POOL,multicall([transfer(EOA),approve(spender)]))},
 'safe-exec':{tx:tx(POOL,safeExec(token,approve(spender)))},
 'safe-delegatecall':{tx:tx(POOL,safeExec(token,approve(spender),1))},
 morpho:{tx:tx(MORPHO,'0xa99aad89'+'00'.repeat(288)),proof:recordedFor({interaction})},
 'other-chain':{tx:tx(POOL,approve(spender)),chainId:'eip155:137'},
 'unknown-chain':{tx:tx(POOL),chainId:'eip155:999999'},
 malformed:{tx:tx(POOL,'0x123')},
 '7702':{tx:{...tx(POOL),authorizationList:[]}},
 '5xx':{tx:tx(POOL),analyze:fail(503)},
 '429':{tx:tx(POOL),analyze:fail(429)},
 '4xx':{tx:tx(POOL),analyze:fail(400)},
 offline:{tx:tx(POOL),analyze:()=>{throw TypeError('Failed to fetch');}},
 'bad-json':{tx:tx(POOL),analyze:()=>({ok:true,status:200,headers:{get:()=>null},json:async()=>{throw SyntaxError('x');}})},
 deadline:{tx:tx(POOL,fixture.proof.transaction.data),proof:unknownFor(['analysis_deadline_exceeded'],{block:null})},
 'released-match':{tx:tx(POOL,fixture.proof.transaction.data),proof:body=>({...releasedMatch(fixture.proof),transaction:body})},
 changed:{tx:tx(POOL,fixture.proof.transaction.data),proof:body=>({...changedSinceAudit(fixture.proof),transaction:body})},
 paused:{tx:tx(POOL),settings:{checks:'PAUSED',pausedAll:false}},
 'paused-all':{tx:tx(POOL),settings:{checks:'ON',pausedAll:true}},
};
for(const [name,options] of Object.entries(transactions))test('no "safe" wording: transaction '+name,async()=>{
 const h=await run(options);assert.ok(h.text.length>50,name);assertNoSafe(h.text,name);
});
const addr=n=>'0x'+n.repeat(40);
const typed=(primaryType,types,message,domain={chainId:1,verifyingContract:addr('2')})=>({from:addr('1'),signatureMethod:'eth_signTypedData_v4',data:{domain,primaryType,types,message}});
const permitTypes={Permit:[{name:'owner',type:'address'},{name:'spender',type:'address'},{name:'value',type:'uint256'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]};
const permit=chainId=>typed('Permit',permitTypes,{owner:addr('1'),spender:addr('3'),value:'1',nonce:'1',deadline:'1'},{chainId,verifyingContract:addr('2')});
const OI=[{name:'itemType',type:'uint8'},{name:'token',type:'address'},{name:'identifierOrCriteria',type:'uint256'},{name:'startAmount',type:'uint256'},{name:'endAmount',type:'uint256'}];
const seaport=typed('OrderComponents',{OrderComponents:[{name:'offerer',type:'address'},{name:'offer',type:'OfferItem[]'},{name:'endTime',type:'uint256'}],OfferItem:OI},{offerer:addr('1'),offer:[{itemType:2,token:addr('b'),identifierOrCriteria:'1',startAmount:'1',endAmount:'1'}],endTime:'2'});
const signatures={
 siwe:{signature:{signatureMethod:'personal_sign',data:'0x'+Buffer.from('example.com wants you to sign in with your Ethereum account:\n'+addr('1')).toString('hex')}},
 text:{signature:{signatureMethod:'personal_sign',data:'0x68656c6c6f'}},
 raw:{signature:{signatureMethod:'personal_sign',data:'0x0001'}},
 eth_sign:{signature:{signatureMethod:'eth_sign',data:'0x'+'ab'.repeat(32)}},
 permit:{signature:permit(1)},
 'permit-other-chain':{signature:permit(137)},
 dai:{signature:typed('Permit',{Permit:[{name:'holder',type:'address'},{name:'spender',type:'address'},{name:'nonce',type:'uint256'},{name:'expiry',type:'uint256'},{name:'allowed',type:'bool'}]},{holder:addr('1'),spender:addr('3'),nonce:'1',expiry:'1',allowed:true})},
 'permit2-transfer':{signature:typed('PermitTransferFrom',{TokenPermissions:[{name:'token',type:'address'},{name:'amount',type:'uint256'}],PermitTransferFrom:[{name:'permitted',type:'TokenPermissions'},{name:'spender',type:'address'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]},{permitted:{token:addr('4'),amount:'1'},spender:addr('3'),nonce:'1',deadline:'1'})},
 seaport:{signature:seaport},
 generic:{signature:typed('Mail',{Mail:[{name:'contents',type:'string'}]},{contents:'hi'})},
 heuristic:{signature:typed('Grant',{Grant:[{name:'operator',type:'address'}]},{operator:addr('8')})},
 'generic-other-chain':{signature:typed('Mail',{Mail:[{name:'contents',type:'string'}]},{contents:'hi'},{chainId:8453})},
 'lookup-5xx':{signature:permit(1),status:()=>({ok:false,status:503,json:async()=>({})})},
 garbage:{signature:undefined},
 paused:{signature:permit(1),settings:{checks:'PAUSED',pausedAll:false}},
};
for(const [name,options] of Object.entries(signatures))test('no "safe" wording: signature '+name,async()=>{
 const h=await run(options);assert.ok(h.text.length>50,name);assertNoSafe(h.text,name);
});
// The production observation panel (poa_policy_v3 read-only path) is rendered directly: its signed proofs need the
// pinned KMS key binding, which the development signer cannot produce.
const snapDir=fileURLToPath(new URL('..',import.meta.url));
const views=(await build({stdin:{contents:"export {ObservationPanel} from './src/observation-view.jsx';export {ContractFacts} from './src/contract-facts-view.jsx';",resolveDir:snapDir,loader:'js'},absWorkingDir:snapDir,plugins:[snapDependencies(snapDir)],bundle:true,write:false,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',define:{POA_PASSPORT_URL:JSON.stringify('https://passport.example.invalid')}})).outputFiles[0].text;
const module={exports:{}};vm.runInContext(views,vm.createContext({module,exports:module.exports,console,URL}));
const {ObservationPanel,ContractFacts}=module.exports;
const body={...fixture.proof.transaction};
const observations={
 recorded:fixture.proof,
 'eth-to-eoa':unknownFor(['no_contract_code'])(body),
 deadline:unknownFor(['rpc_capacity_unavailable'],{block:null})(body),
 morpho:recordedFor({interaction})(body),
 'released-match':releasedMatch(fixture.proof),
 changed:changedSinceAudit(fixture.proof),
};
for(const [name,proof] of Object.entries(observations))test('no "safe" wording: observation panel '+name,()=>{
 const s=JSON.stringify(ObservationPanel({proof,path:'/proof/transaction/0f8b1a52-5c4e-4c1d-9a51-6b7f4b1f2c3d',expiresAt:Date.parse('2030-01-01T00:00:00Z'),approval:{kind:'APPROVE',spender,unlimited:true,via:'SAFE',delegatecall:token},spender:{state:'EOA'}}));
 assertNoSafe(s,name);
});
test('observation panel: status notices replace the facts headline; Morpho line and released-audit headline render',()=>{
 const render=proof=>JSON.stringify(ObservationPanel({proof,path:'/proof/transaction/0f8b1a52-5c4e-4c1d-9a51-6b7f4b1f2c3d',expiresAt:Date.parse('2030-01-01T00:00:00Z')}));
 const eoa=render(observations['eth-to-eoa']);assert.match(eoa,/Plain transfer to a wallet \(EOA\)/);assert.doesNotMatch(eoa,/No released audit ·|Request an audit listing|Unknown contract/);
 assert.ok(eoa.indexOf('Plain transfer to a wallet (EOA)')<eoa.indexOf('? NOT VERIFIED'),'the notice comes first');
 const busy=render(observations.deadline);assert.match(busy,/PoA busy — check did not finish/);assert.match(busy,/Close and reopen the confirmation to retry/);assert.doesNotMatch(busy,/No released audit|"label":"Audited by"/);
 assert.match(render(observations.morpho),/Morpho Blue · market 0xb3b3b3b3…b3b3b3.*94\.5%.*Market parameters are read from the chain, not audited/);
 assert.match(render(observations['released-match']),/Released audit by Synthetic Firm · live code matches the audited build/);
 assert.match(render(observations.recorded),/No released audit · source verified \(Sourcify\), not audited/);
});
test('the "Safe N-of-M" upgrade controller form is allowed and still checked',()=>{
 const s=JSON.stringify(ContractFacts({facts:{source:{established:false},proxy:{label:'ERC-1967 proxy',implementation:null,upgradeable:true},upgrade:{canUpgrade:true,controller:addr('9'),controllerKind:'CONTRACT',safeThreshold:{threshold:2,owners:3},timelockSeconds:null}}}));
 assert.match(s,/Safe 2-of-3/);assertNoSafe(s,'contract facts');
 assert.throws(()=>assertNoSafe('{"children":"This transaction is safe"}','control'),/safe/);
});
