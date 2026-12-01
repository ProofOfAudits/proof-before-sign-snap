import {test,mock} from 'node:test';import assert from 'node:assert/strict';
import {approve,transfer,multicall,safeExec,w,MAX256,MAX160} from './abi-fixtures.mjs';
import {run,recordedFor,unknownFor,releasedMatch,changedSinceAudit,fixture,FROM,POOL,EOA,spender,token,MORPHO} from './matrix-harness.mjs';
// Interception case matrix (plan.md rows 1-3, 4, 6-12, 14-22, 24-27) through the built onTransaction/onSignature
// (test/matrix-harness.mjs). Every case asserts the exact panel strings and the number of PoA requests.
const tx=(to,data='0x',value='0x0')=>({from:FROM,to,data,value});
const has=(h,...parts)=>{for(const p of parts)assert.ok(h.text.includes(p),'missing: '+p+'\n'+h.text.slice(0,400));};
const lacks=(h,...parts)=>{for(const p of parts)assert.ok(!h.text.includes(p),'unexpected: '+p);};
const verified=h=>{lacks(h,'could not be authenticated','PoA unavailable','internal error');has(h,'Review coverage · this exact transaction');};
const FACTS='No released audit · source verified (Sourcify), not audited · upgradeable ERC-1967 proxy';
test('row 1 eth-to-eoa: a signed UNKNOWN (no_contract_code, 0 components) shows the EOA notice, not the facts headline',async()=>{
 const h=await run({tx:tx(EOA,'0x','0xde0b6b3a7640000'),proof:unknownFor(['no_contract_code'])});
 assert.equal(h.fetches.length,1);verified(h);
 has(h,'Plain transfer to a wallet (EOA)','no contract runs and there is no audit to check');
 lacks(h,'No released audit','"label":"Audited by"','Request an audit listing','Unknown contract');
 assert.ok(h.text.indexOf('Plain transfer to a wallet (EOA)')<h.text.indexOf('Review coverage · this exact transaction'),'the notice comes first');
});
test('row 2 weth-deposit: ETH to a contract shows the facts headline and the audit-listing link',async()=>{
 const h=await run({tx:tx(POOL,'0xd0e30db0','0xde0b6b3a7640000')});
 assert.equal(h.fetches.length,1);verified(h);has(h,FACTS,'Request an audit listing →');lacks(h,'Plain transfer to a wallet');
});
test('row 3 create: contract creation renders the deployment notice with no fetch',async()=>{
 for(const to of [undefined,null,'']){const h=await run({tx:{from:FROM,to,data:'0x6080',value:'0x0'}});
  assert.equal(h.fetches.length,0);has(h,'Contract deployment: not checked','No PoA request was made');}
});
test('row 4 erc20-transfer: a token transfer is analyzed and never shows PoA unavailable',async()=>{
 const h=await run({tx:tx(POOL,transfer(EOA))});assert.equal(h.fetches.length,1);verified(h);has(h,FACTS);
});
for(const [row,name,data,words] of [
 ['6','increaseAllowance','0x39509351'+w(spender)+MAX256,['Unlimited approval: the spender can move all of this token']],
 ['7','setApprovalForAll','0xa22cb465'+w(spender)+w('1'),['Approval for all: the spender can move every token of this collection']],
 ['8','Permit2 approve','0x87517c45'+w(token)+w(spender)+w(MAX160)+w('ffffffffffff'),['Unlimited approval: the spender can move all of this token','Spender '+spender]],
 ['9','nested-multicall',multicall([transfer(EOA),approve(spender)]),['Found inside a multicall','Unlimited approval: the spender can move all of this token']],
 ['10','safe-exec',safeExec(token,approve(spender)),['Found inside a Safe (multisig) execTransaction','Unlimited approval: the spender can move all of this token']],
])test('row '+row+' '+name+': approval warning and an unsigned spender lookup of exactly {chainId:1,addresses:[spender]}',async()=>{
 const h=await run({tx:tx(POOL,data)});
 assert.equal(h.fetches.length,2);verified(h);has(h,...words,'Spender is a wallet (EOA), not a contract');
 assert.deepEqual(h.statusBodies,[{chainId:1,addresses:[spender]}]);
});
test('row 10 safe-delegatecall: the DELEGATECALL warning without an inner approval makes no spender lookup',async()=>{
 const h=await run({tx:tx(POOL,safeExec(token,'0x8d80ff0a'+'00'.repeat(64),1))});
 assert.equal(h.fetches.length,1);verified(h);has(h,'Safe (multisig) executes a DELEGATECALL to '+token);lacks(h,'Spender ');
});
for(const [row,name,data,signature] of [
 ['11','router','0x04e45aaf'+w(token)+w(spender)+w('bb8')+w(FROM)+w('3e8')+w('0')+w('0'),'exactInputSingle((address,address,uint24,address,uint256,uint256,uint160))'],
 ['12','universal-router','0x3593564c'+w('60')+w('a0')+w('77359400')+w('1')+'0b'+'0'.repeat(62)+w('0'),'execute(bytes,bytes[],uint256)'],
 ['15','erc4626-deposit','0x6e553f65'+w('3e8')+w(FROM),'deposit(uint256,address)'],
 ['16','bundler','0x374f435d'+w('20')+w('1')+w('20')+w(token)+w('a0')+w('0')+w('0')+w('0')+w('4')+'095ea7b3'+'0'.repeat(56),'multicall((address,bytes,uint256,bool,bytes32)[])'],
])test('row '+row+' '+name+': analyzed with the facts headline and the decoded function',async()=>{
 const h=await run({tx:tx(POOL,data),proof:recordedFor({decoded:{signature}})});
 assert.equal(h.fetches.length,1,'no approval lookup for struct-array calldata');verified(h);has(h,FACTS,signature);
});
test('row 14 morpho-supply: the Morpho market line from the signed interaction',async()=>{
 const market={marketId:'0xb323495f7e4148be5643a4ea4a8221eef163e4bccfdedc2a6f4696baacbc86cc',loanToken:'0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',collateralToken:'0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0',oracle:'0x'+'4'.repeat(40),irm:'0x'+'3'.repeat(40),lltv:'860000000000000000',configuration:'MATCH',materialDependencies:[]};
 for(const [verb,selector] of [['Supply','0xa99aad89'],['Borrow','0x50d8cd4b'],['Repay','0x20b76e81'],['Withdraw','0x5c2bea49']]){
  const h=await run({tx:tx(MORPHO,selector+'00'.repeat(32*9)),proof:recordedFor({interaction:{title:verb+' 1.0 USDC',asset:market.loanToken,amount:'1.0',blockNumber:'0x1900bbc',provenance:'PINNED_MARKET_METADATA',market}})});
  assert.equal(h.fetches.length,1);verified(h);
  has(h,'Morpho Blue · market 0xb323495f…bc86cc',verb+' 1.0 USDC','"label":"LLTV"','86%','Market parameters are read from the chain, not audited');
 }
});
test('row 17 other-chains: chain not yet covered, offline approval warnings and no fetch',async()=>{
 for(const [chainId,label] of [['137','Polygon (chainId 137)'],['8453','Base (chainId 8453)'],['42161','Arbitrum One (chainId 42161)'],['10','OP Mainnet (chainId 10)'],['56','BNB Smart Chain (chainId 56)'],['11155111','Sepolia (chainId 11155111)'],['999999','chainId 999999']]){
  const h=await run({tx:tx(POOL,approve(spender)),chainId:'eip155:'+chainId});
  assert.equal(h.fetches.length,0,chainId);has(h,'Chain not yet covered',label,'No PoA request was made','Unlimited approval: the spender can move all of this token','Spender '+spender+' · not looked up');
  lacks(h,'unsigned lookup','Ethereum mainnet only');
 }
 const malformed=await run({tx:tx(POOL),chainId:'solana:1'});assert.equal(malformed.fetches.length,0);has(malformed,'Chain not yet covered','an unrecognized network');
});
test('row 18 malformed, huge and 7702 calldata: transaction format not supported, no fetch',async()=>{
 for(const [name,t] of [['malformed',tx(POOL,'0x123')],['huge',tx(POOL,'0x'+'ab'.repeat(65537))],['7702',{...tx(POOL),authorizationList:[{address:EOA,chainId:'0x1',nonce:'0x0'}]}],['blobs',{...tx(POOL),blobs:['0x00']}]]){
  const h=await run({tx:t});assert.equal(h.fetches.length,0,name);has(h,'Not checked: Transaction format not supported','No PoA request was made');
 }
});
test('row 19 timeout: a hanging analyze shows PoA unavailable after 9 s',async()=>{
 mock.timers.enable({apis:['setTimeout']});
 try{
  const pending=run({tx:tx(POOL),analyze:()=>new Promise(()=>{})});
  for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));mock.timers.tick(9000);const h=await pending;
  has(h,'PoA unavailable — could not check','timed out after 9 s','No verdict is shown');
 }finally{mock.timers.reset();}
});
for(const [row,name,analyze,detail] of [
 ['20','5xx',()=>({ok:false,status:503,headers:{get:()=>null},json:async()=>({})}),'service returned 503'],
 ['21','429',()=>({ok:false,status:429,headers:{get:()=>null},json:async()=>({})}),'too many checks right now (429)'],
 ['22','offline',()=>{throw TypeError('Failed to fetch');},'network error'],
])test('row '+row+' '+name+': PoA unavailable — could not check, never a verdict',async()=>{
 const h=await run({tx:tx(POOL),analyze});assert.equal(h.analyses,1);has(h,'PoA unavailable — could not check',detail,'No verdict is shown');lacks(h,'Review coverage','request rejected');
});
test('other 4xx stay "Not checked: request rejected (N)"',async()=>{
 const h=await run({tx:tx(POOL),analyze:()=>({ok:false,status:400,headers:{get:()=>null},json:async()=>({})})});has(h,'Not checked: request rejected (400)');lacks(h,'PoA unavailable');
});
test('row 24 deadline: a signed UNKNOWN for a server deadline or RPC capacity shows the busy notice',async()=>{
 for(const reason of ['analysis_deadline_exceeded','rpc_capacity_unavailable','rpc_http_429']){
  const h=await run({tx:tx(POOL,fixture.proof.transaction.data),proof:unknownFor([reason],{block:null})});
  assert.equal(h.fetches.length,1);verified(h);has(h,'PoA busy — check did not finish','Close and reopen the confirmation to retry');lacks(h,'No released audit','"label":"Audited by"','Unknown contract');
 }
});
const row=(label,value)=>'"label":"'+label+'","children":{"type":"Text","props":{"children":"'+value+'"}';
test('row 25 released-match: released-audit headline and the four rows',async()=>{
 const h=await run({tx:tx(POOL,fixture.proof.transaction.data),proof:body=>({...releasedMatch(fixture.proof),transaction:body})});
 verified(h);has(h,'Released audit by Synthetic Firm · live code matches the audited build',row('Audited by','Synthetic Firm · Synthetic audit · commit cccccccccccc · 2026-01-02'),row('Implementation matches audited build','matches'),row('Upgraded since audit','no'),row('Open findings at audit release','C 0 / H 0 / M 1 / L 2'));
 lacks(h,'No released audit');
});
test('row 26 changed: CHANGED badge, not matched, upgraded block and findings at release',async()=>{
 const h=await run({tx:tx(POOL,fixture.proof.transaction.data),proof:body=>({...changedSinceAudit(fixture.proof),transaction:body})});
 verified(h);has(h,'CHANGED since the audited build','Released audit by Synthetic Firm · live code does not match the audited build',row('Implementation matches audited build','not matched'),row('Upgraded since audit','yes (first observed at block 21000000)'),row('Open findings at audit release','C 1 / H 2 / M 0 / L 3'));
});
test('row 27 paused: transaction and signature checks show the paused notice and make no fetch',async()=>{
 for(const settings of [{checks:'PAUSED',pausedAll:false},{checks:'ON',pausedAll:true}]){
  const t=await run({tx:tx(POOL,approve(spender)),settings});assert.equal(t.fetches.length,0);has(t,'Checks paused','Nothing was sent');
  const s=await run({settings,signature:{from:FROM,signatureMethod:'personal_sign',data:'0x68656c6c6f'}});assert.equal(s.fetches.length,0);has(s,'Checks paused','Nothing was sent');assert.equal(s.result.severity,undefined);
 }
});
