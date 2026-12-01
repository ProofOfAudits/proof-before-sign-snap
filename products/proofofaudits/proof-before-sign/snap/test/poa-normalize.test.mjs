import {test} from 'node:test';import assert from 'node:assert/strict';
import {loadPoa} from './poa-load.mjs';
import {A} from './poa-mock-fixtures.mjs';
const norm=async(tx,chainId='eip155:1',local=false)=>(await loadPoa()).normalizeSnapTx(tx,chainId,{local,snapVersion:'0.10.0'});
test('T8-001 forwards from,to,data,value exactly with sorted presence mask',async()=>{
 const tx={from:A.user,to:A.proxy,data:'0xA9059CBB',value:'0x1'};const n=await norm(tx);
 assert.equal(n.ok,true);assert.deepEqual(n.wire.tx,tx);assert.deepEqual(n.expected.txFieldPresence,['data','from','to','value']);
 assert.equal(n.expected.tx.data,'0xa9059cbb');assert.equal(n.expected.tx.valueWei,'1');assert.equal(n.wire.schemaVersion,'poa.tx-preview.request.v1');assert.equal(n.wire.requestedDepth,'base');
});
test('T8-002 eip155:8453 gives numeric "8453"',async()=>{const n=await norm({from:A.user,to:A.proxy},'eip155:8453');assert.equal(n.expected.chainId.numeric,'8453');assert.equal(n.wire.chainId,'eip155:8453');assert.equal(n.chain.name,'Base');assert.doesNotMatch(JSON.stringify([n.wire,n.expected]),/0x2105/);});
test('T8-003 solana chainId is CHAIN_UNSUPPORTED',async()=>{
 for(const c of ['solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp','eip155:0x1','eip155:01','eip155:137',1,null])assert.equal((await norm({from:A.user,to:A.proxy},c)).code,'CHAIN_UNSUPPORTED',String(c));
 assert.equal((await norm({from:A.user,to:A.proxy},'eip155:31337')).code,'CHAIN_UNSUPPORTED');assert.equal((await norm({from:A.user,to:A.proxy},'eip155:31337',true)).ok,true);
});
test('T8-004 value above 2^53 preserved as decimal BigInt string',async()=>{
 const big=(2n**200n+7n);const n=await norm({from:A.user,to:A.proxy,value:'0x'+big.toString(16)});
 assert.equal(n.expected.tx.valueWei,big.toString(10));assert.equal(n.wire.tx.value,'0x'+big.toString(16));
 assert.equal((await norm({from:A.user,to:A.proxy,value:9007199254740993})).code,'TX_MALFORMED','JS number rejected');
 assert.equal((await norm({from:A.user,to:A.proxy,value:'0x1'+'0'.repeat(64)})).code,'TX_MALFORMED','>= 2^256 rejected');
});
test('T8-005 invalid from hex and bad EIP-55 checksum rejected',async()=>{
 for(const from of ['0x123','0xZZ'+'1'.repeat(38),'11'.repeat(20),'0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD'])assert.equal((await norm({from,to:A.proxy})).code,'TX_MALFORMED',from);
 assert.equal((await norm({from:'0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed',to:A.proxy})).ok,true,'valid EIP-55 accepted');
 assert.equal((await norm({to:A.proxy})).code,'TX_FIELD_MISSING');
});
test('T8-006 absent gas and nonce stay absent; no fabricated values',async()=>{
 const n=await norm({from:A.user,to:A.proxy,data:'0x'});for(const k of ['gas','gasLimit','nonce','maxFeePerGas','gasPrice'])assert.equal(Object.hasOwn(n.wire.tx,k),false,k);
 for(const k of ['gasLimit','nonce','maxFeePerGasWei','gasPriceWei'])assert.equal(Object.hasOwn(n.expected.tx,k),false,k);
 assert.deepEqual(n.expected.txFieldPresence,['data','from','to']);
 const g=await norm({from:A.user,to:A.proxy,gas:'0x5208',nonce:'0x0'});assert.equal(g.expected.tx.gasLimit,'21000');assert.equal(g.expected.tx.nonce,'0');
});
test('T8-007 authorizationList preserved; [] and absent distinct',async()=>{
 const auth=[{chainId:'0x1',address:A.impl,nonce:'0x0',yParity:'0x1',r:'0x'+'1'.repeat(64),s:'0x'+'2'.repeat(64)}];
 const n=await norm({from:A.user,to:A.proxy,type:'0x4',authorizationList:auth});assert.deepEqual(n.wire.tx.authorizationList,auth);assert.deepEqual(n.expected.tx.authorizationList,auth);assert.ok(n.expected.txFieldPresence.includes('authorizationList'));
 const empty=await norm({from:A.user,to:A.proxy,authorizationList:[]});assert.deepEqual(empty.expected.tx.authorizationList,[]);
 const none=await norm({from:A.user,to:A.proxy});assert.equal(Object.hasOwn(none.expected.tx,'authorizationList'),false);
 assert.notEqual((await loadPoa()).previewInputHash(empty.expected),(await loadPoa()).previewInputHash(none.expected));
});
test('T8-008 request never carries client.requestOrigin',async()=>{const n=await norm({from:A.user,to:A.proxy,origin:'https://dapp.example',transactionOrigin:'https://dapp.example'});assert.doesNotMatch(JSON.stringify(n.wire),/dapp\.example|requestOrigin/);assert.deepEqual(n.wire.client,{snapVersion:'0.10.0'});});
test('T8-080 UserOperation shape: explicit limitation',async()=>{const n=await norm({sender:A.user,callData:'0x',entryPoint:A.impl,nonce:'0x0'});assert.equal(n.code,'ERC4337_USEROP_NOT_RAW_TX');});
test('T8-084 drift 40e58a89: sender+callData without entryPoint is a UserOperation, never previewed as its outer fields',async()=>{
 for(const tx of [{sender:A.user,callData:'0x12345678',nonce:'0x0'},{sender:A.user,callData:'0x',from:A.user,to:A.proxy,data:'0x12345678'}]){
  const n=await norm(tx);assert.equal(n.ok,false,JSON.stringify(tx));assert.equal(n.code,'ERC4337_USEROP_NOT_RAW_TX');}
 assert.equal((await norm({from:A.user,to:A.proxy,sender:A.user})).ok,true,'sender alone is not a UserOperation (Task 6 rule)');
});
test('T8-080 contract creation and data/input mismatch are explicit, never silently accepted',async()=>{
 assert.equal((await norm({from:A.user,data:'0x6080'})).code,'CONTRACT_CREATION_UNSUPPORTED');
 assert.equal((await norm({from:A.user,to:A.proxy,data:'0x12',input:'0x13'})).code,'TX_MALFORMED');
 assert.equal((await norm({from:A.user,to:A.proxy,type:'0x3'})).code,'TX_UNSUPPORTED_TYPE');
});
