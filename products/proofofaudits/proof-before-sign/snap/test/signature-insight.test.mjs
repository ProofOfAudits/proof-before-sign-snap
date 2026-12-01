import {test} from 'node:test';
import assert from 'node:assert/strict';
import {signatureInsight,parsePermit} from '../src/signature-insight.mjs';
const addr=n=>'0x'+n.repeat(40);
const permit=()=>({from:addr('1'),signatureMethod:'eth_signTypedData_v4',data:{domain:{chainId:1,verifyingContract:addr('2')},primaryType:'Permit',types:{Permit:[{name:'owner',type:'address'},{name:'spender',type:'address'},{name:'value',type:'uint256'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]},message:{owner:addr('1'),spender:addr('3'),value:'1000',nonce:'0',deadline:'2000000000'}}});
const permit2=()=>({from:addr('1'),signatureMethod:'eth_signTypedData_v4',data:{domain:{chainId:'0x1',verifyingContract:addr('2')},primaryType:'PermitSingle',types:{PermitSingle:[{name:'details',type:'PermitDetails'},{name:'spender',type:'address'},{name:'sigDeadline',type:'uint256'}],PermitDetails:[{name:'token',type:'address'},{name:'amount',type:'uint160'},{name:'expiration',type:'uint48'},{name:'nonce',type:'uint48'}]},message:{details:{token:addr('4'),amount:'1000',expiration:'2000000000',nonce:'0'},spender:addr('3'),sigDeadline:'2000000000'}}});
test('ERC-2612 declarations expose raw authority without claiming execution or audit coverage',()=>{
 const insight=signatureInsight(permit());assert.equal(insight.state,'UNKNOWN');assert.match(insight.title,/ERC-2612.*unverified/);assert(insight.rows.some(r=>r.label==='Raw allowance amount'&&r.value==='1000'));assert.match(insight.warning,/nonce validity/);
});
test('Permit2 declarations never authenticate a spoofed verifying contract',()=>{
 const insight=signatureInsight(permit2());assert.equal(insight.state,'UNKNOWN');assert.match(insight.title,/Permit2 single/);assert.match(insight.warning,/not been authenticated as Permit2/);
});
test('Permit2 batch is bounded and shows every accepted token',()=>{
 const input=permit2();input.data.primaryType='PermitBatch';input.data.types.PermitBatch=input.data.types.PermitSingle.map(f=>({...f,type:f.name==='details'?'PermitDetails[]':f.type}));input.data.message.details=[input.data.message.details,{...input.data.message.details,token:addr('5')}];
 const insight=signatureInsight(input);assert.match(insight.title,/batch/);assert.equal(insight.rows.filter(r=>r.label==='Declared token').length,2);input.data.message.details=Array(9).fill(input.data.message.details[0]);assert.equal(signatureInsight(input).rows.length,0);
});
for(const [name,mutate] of Object.entries({
 'wrong schema':s=>s.data.types.Permit[2].type='string',
 'unknown primary type':s=>s.data.primaryType='PermitTransferFrom',
 'owner mismatch':s=>s.data.message.owner=addr('4'),
 'missing chain':s=>delete s.data.domain.chainId,
 'missing contract':s=>delete s.data.domain.verifyingContract,
 'negative amount':s=>s.data.message.value='-1',
 'unsafe numeric amount':s=>s.data.message.value=Number.MAX_SAFE_INTEGER+1,
 'uint overflow':s=>s.data.message.value=(1n<<256n).toString(),
 'oversized integer':s=>s.data.message.value='1'.repeat(10000),
 'malformed spender':s=>s.data.message.spender='https://evil.example',
 'legacy typed data':s=>s.signatureMethod='eth_signTypedData',
 'string payload':s=>s.data=JSON.stringify(s.data),
 'zero chain':s=>s.data.domain.chainId=0,
}))test(name+' fails to unknown without allowance declarations',()=>{const input=permit();mutate(input);const result=signatureInsight(input);assert.equal(result.state,'UNKNOWN');assert.deepEqual(result.rows,[]);});
for(const [field,bits] of [['amount',160],['expiration',48],['nonce',48]])test('Permit2 rejects '+field+' overflow',()=>{const input=permit2();input.data.message.details[field]=(1n<<BigInt(bits)).toString();assert.equal(signatureInsight(input).rows.length,0);});
test('personal and malformed messages never disclose raw payloads or produce positive coverage',()=>{
 for(const input of [undefined,null,{}, {signatureMethod:'personal_sign',data:'PRIVATE MESSAGE'}, {signatureMethod:'eth_sign',data:'SECRET'}]){const output=signatureInsight(input);assert.equal(output.state,'UNKNOWN');assert.doesNotMatch(JSON.stringify(output),/PRIVATE MESSAGE|SECRET/);}
});

// 0.8.0: the Snap exports onSignature with signature-insight {allowSignatureOrigin:false}; the parser is bundled.
test('built 0.8.0 Snap exports onSignature and requests signature insight without the signature origin',async()=>{
 const {createRequire}=await import('node:module');const {readFile}=await import('node:fs/promises');const require=createRequire(import.meta.url);
 const handlers=require('../dist/bundle.js');assert.equal(typeof handlers.onSignature,'function');assert.equal(typeof handlers.onTransaction,'function');
 const manifest=JSON.parse(await readFile(new URL('../snap.manifest.json',import.meta.url),'utf8'));assert.deepEqual(manifest.initialPermissions['endowment:signature-insight'],{allowSignatureOrigin:false});
 const inputs=Object.keys(JSON.parse(await readFile(new URL('../dist/bundle-inputs.json',import.meta.url),'utf8')).inputs);assert(inputs.includes('src/signature-insight.mjs'),inputs.join(','));assert(!inputs.some(p=>/deferred/.test(p)));
});
const siwe=()=>({from:addr('1'),signatureMethod:'personal_sign',data:'0x'+Buffer.from('example.com wants you to sign in with your Ethereum account:\n'+addr('1')+'\n\nURI: https://example.com\nVersion: 1\nChain ID: 1\nNonce: 12345678\nIssued At: 2026-10-20T00:00:00Z').toString('hex')});
test('parsePermit returns only the lookup addresses of an accepted permit, never owner, amounts, nonce or deadline',()=>{
 assert.deepEqual(parsePermit(permit()),{kind:'PERMIT',title:'Declared ERC-2612 permit (unverified)',warning:signatureInsight(permit()).warning,domain:{chainId:'1'},spender:addr('3'),verifyingContract:addr('2'),tokens:[addr('2')],unlimited:false});
 assert.deepEqual(parsePermit(permit2()),{kind:'PERMIT2_SINGLE',title:'Declared Permit2 single allowance (unverified)',warning:signatureInsight(permit2()).warning,domain:{chainId:'1'},spender:addr('3'),verifyingContract:addr('2'),tokens:[addr('4')],unlimited:false});
 const batch=permit2();batch.data.primaryType='PermitBatch';batch.data.types.PermitBatch=batch.data.types.PermitSingle.map(f=>({...f,type:f.name==='details'?'PermitDetails[]':f.type}));batch.data.message.details=[batch.data.message.details,{...batch.data.message.details,token:addr('5')}];
 assert.deepEqual(parsePermit(batch).tokens,[addr('4'),addr('5')]);assert.equal(parsePermit(batch).kind,'PERMIT2_BATCH');
 batch.data.message.details=Array(9).fill(batch.data.message.details[0]);assert.equal(parsePermit(batch),null,'more than 8 tokens is not accepted');
 for(const p of [permit(),permit2()])assert.doesNotMatch(JSON.stringify(parsePermit(p)),/2000000000|"1000"|owner/);
});
test('parsePermit is null for personal_sign, SIWE, unknown typed data and malformed input',()=>{
 const unknownTyped=permit();unknownTyped.data.primaryType='Mail';unknownTyped.data.types={Mail:[{name:'contents',type:'string'}]};unknownTyped.data.message={contents:'hello'};
 for(const input of [siwe(),{signatureMethod:'personal_sign',data:'0x1234'},unknownTyped,{signatureMethod:'eth_signTypedData_v4'},undefined,null,'Permit'])assert.equal(parsePermit(input),null);
 const other=permit();other.data.domain.chainId=137;assert.equal(parsePermit(other).domain.chainId,'137');
});
// 0.10.0 general model for onSignature. Offline; lookup fields are contract addresses only.
import {signatureModel} from '../src/signature-insight.mjs';
const typedOf=(primaryType,types,message,domain={chainId:1,verifyingContract:addr('2')})=>({from:addr('1'),signatureMethod:'eth_signTypedData_v4',data:{domain,primaryType,types,message}});
test('signatureModel keeps the permit parser for ERC-2612 and Permit2 allowances',()=>{
 const m=signatureModel(permit());assert.equal(m.kind,'PERMIT');assert.equal(m.severity,'critical');assert.equal(m.spender,addr('3'));assert.deepEqual(m.tokens,[addr('2')]);assert.equal(m.chainId,'1');assert.equal(m.lookup,true);
 assert.ok(!m.rows.some(r=>r.label==='Declared owner'));assert.equal(signatureModel(permit2()).kind,'PERMIT2_SINGLE');
});
test('DAI-style permit: holder must be the signer; allowed=true is unlimited',()=>{
 const dai=allowed=>typedOf('Permit',{Permit:[{name:'holder',type:'address'},{name:'spender',type:'address'},{name:'nonce',type:'uint256'},{name:'expiry',type:'uint256'},{name:'allowed',type:'bool'}]},{holder:addr('1'),spender:addr('3'),nonce:'1',expiry:'2',allowed});
 assert.deepEqual([signatureModel(dai(true)).kind,signatureModel(dai(true)).unlimited,signatureModel(dai(false)).unlimited],['DAI_PERMIT',true,false]);
 const wrong=dai(true);wrong.data.message.allowed='true';assert.equal(signatureModel(wrong).kind,'GENERIC');
 const other=dai(true);other.data.message.holder=addr('9');assert.equal(signatureModel(other).kind,'GENERIC');
});
test('Permit2 SignatureTransfer: exact TokenPermissions shape, at most 8 tokens, witness as the fifth field',()=>{
 const TP=[{name:'token',type:'address'},{name:'amount',type:'uint256'}];
 const t=(primary,batch,witness,permitted)=>typedOf(primary,{TokenPermissions:TP,[primary]:[{name:'permitted',type:batch?'TokenPermissions[]':'TokenPermissions'},{name:'spender',type:'address'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'},...(witness?[{name:'witness',type:'W'}]:[])]},{permitted,spender:addr('3'),nonce:'1',deadline:'2'});
 const m=signatureModel(t('PermitWitnessTransferFrom',false,true,{token:addr('4'),amount:(2n**256n-1n).toString()}));
 assert.deepEqual([m.kind,m.severity,m.unlimited,m.tokens],['PERMIT2_TRANSFER','critical',true,[addr('4')]]);
 assert.equal(signatureModel(t('PermitBatchTransferFrom',true,false,Array(9).fill({token:addr('4'),amount:'1'}))).kind,'GENERIC','9 tokens');
 assert.equal(signatureModel(t('PermitTransferFrom',false,true,{token:addr('4'),amount:'1'})).kind,'GENERIC','a witness field on the non-witness type');
});
test('SIWE, text and raw personal_sign; eth_sign; unreadable requests are null',()=>{
 assert.deepEqual([signatureModel(siwe()).kind,signatureModel(siwe()).severity],['SIWE',null]);
 assert.match(signatureModel(siwe()).notes[0],/^Domain stated in the message: example\.com \(not verified by PoA\)$/);
 assert.deepEqual([signatureModel({signatureMethod:'personal_sign',data:'0x68656c6c6f'}).kind,signatureModel({signatureMethod:'personal_sign',data:'0xc328'}).kind,signatureModel({signatureMethod:'personal_sign',data:'0x0001'}).kind],['TEXT','RAW','RAW']);
 assert.equal(signatureModel({signatureMethod:'personal_sign',data:'plain text'}).notes[0],'Message: plain text');
 assert.deepEqual([signatureModel({signatureMethod:'eth_sign',data:'0x'+'ab'.repeat(32)}).kind,signatureModel({signatureMethod:'eth_sign',data:'0x'+'ab'.repeat(32)}).severity],['RAW','critical']);
 for(const input of [undefined,null,'x',{},{signatureMethod:'eth_signTypedData',data:[]},{signatureMethod:'eth_signTypedData_v4',data:'{}'},{signatureMethod:'personal_sign',data:1}])assert.equal(signatureModel(input),null);
});
test('generic typed data: the heuristic needs an address-valued top-level field',()=>{
 assert.equal(signatureModel(typedOf('Vote',{Vote:[{name:'proposal',type:'uint256'}]},{proposal:'1'})).severity,null);
 assert.equal(signatureModel(typedOf('Vote',{Vote:[{name:'to',type:'Person'}]},{to:{wallet:addr('3')}})).severity,null,'nested objects are not a hit');
 const hit=signatureModel(typedOf('Approval',{Approval:[{name:'operator',type:'address'}]},{operator:addr('3')}));assert.equal(hit.severity,'critical');assert.match(hit.alerts[0],/operator 0x3{40}/);
 assert.equal(signatureModel(typedOf('Vote',{Vote:[]},{},{chainId:1})).lookup,false,'no verifying contract: no lookup');
});
