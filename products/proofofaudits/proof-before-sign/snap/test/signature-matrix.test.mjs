import {test,mock} from 'node:test';import assert from 'node:assert/strict';
import {run,statusBody} from './matrix-harness.mjs';
// Signature interception matrix (plan.md rows 28-40) through the built onSignature: severity, panel strings and the
// exact unsigned contract-status request bodies ({chainId:1,addresses} only; never owner, amount, nonce or signature).
const addr=n=>'0x'+n.repeat(40);
const FROM=addr('1'),SPENDER=addr('3'),PERMIT2='0x000000000022d473030f116ddee9f6b43ac78ba3',DAI='0x6b175474e89094c44da98b954eedeac495271d0f',SEAPORT='0x0000000000000068f116a894984e2ddb1bd4cdf8';
const hex=text=>'0x'+Buffer.from(text,'utf8').toString('hex');
const typed=(primaryType,types,message,domain={chainId:1,verifyingContract:addr('2')})=>({from:FROM,signatureMethod:'eth_signTypedData_v4',data:{domain,primaryType,types:{EIP712Domain:[{name:'chainId',type:'uint256'},{name:'verifyingContract',type:'address'}],...types},message}});
const permit=(chainId=1)=>typed('Permit',{Permit:[{name:'owner',type:'address'},{name:'spender',type:'address'},{name:'value',type:'uint256'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]},{owner:FROM,spender:SPENDER,value:(2n**256n-1n).toString(),nonce:'77',deadline:'2000000001'},{chainId,verifyingContract:addr('2')});
const daiPermit=(allowed=true)=>typed('Permit',{Permit:[{name:'holder',type:'address'},{name:'spender',type:'address'},{name:'nonce',type:'uint256'},{name:'expiry',type:'uint256'},{name:'allowed',type:'bool'}]},{holder:FROM,spender:SPENDER,nonce:'5',expiry:'2000000009',allowed},{chainId:1,verifyingContract:DAI});
const TP=[{name:'token',type:'address'},{name:'amount',type:'uint256'}];
const permit2Transfer=(primaryType,batch,witness)=>typed(primaryType,{TokenPermissions:TP,[primaryType]:[{name:'permitted',type:batch?'TokenPermissions[]':'TokenPermissions'},{name:'spender',type:'address'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'},...(witness?[{name:'witness',type:'ExampleWitness'}]:[])],...(witness?{ExampleWitness:[{name:'user',type:'address'}]}:{})},
 {permitted:batch?[{token:addr('4'),amount:'1000'},{token:addr('6'),amount:'2000'}]:{token:addr('4'),amount:'1000'},spender:SPENDER,nonce:'9',deadline:'2000000003',...(witness?{witness:{user:FROM}}:{})},{chainId:1,verifyingContract:PERMIT2});
const OI=[{name:'itemType',type:'uint8'},{name:'token',type:'address'},{name:'identifierOrCriteria',type:'uint256'},{name:'startAmount',type:'uint256'},{name:'endAmount',type:'uint256'}];
const CI=[...OI,{name:'recipient',type:'address'}];
const OC=[{name:'offerer',type:'address'},{name:'zone',type:'address'},{name:'offer',type:'OfferItem[]'},{name:'consideration',type:'ConsiderationItem[]'},{name:'orderType',type:'uint8'},{name:'startTime',type:'uint256'},{name:'endTime',type:'uint256'},{name:'zoneHash',type:'bytes32'},{name:'salt',type:'uint256'},{name:'conduitKey',type:'bytes32'},{name:'counter',type:'uint256'}];
const seaport=(offer=[{itemType:2,token:addr('b'),identifierOrCriteria:'1234',startAmount:'1',endAmount:'1'},{itemType:1,token:addr('4'),identifierOrCriteria:'0',startAmount:'500',endAmount:'500'}])=>typed('OrderComponents',{OrderComponents:OC,OfferItem:OI,ConsiderationItem:CI},
 {offerer:FROM,zone:addr('0'),offer,consideration:[{itemType:0,token:addr('0'),identifierOrCriteria:'0',startAmount:'1',endAmount:'1',recipient:FROM}],orderType:0,startTime:'1',endTime:'2000000000',zoneHash:'0x'+'0'.repeat(64),salt:'1',conduitKey:'0x'+'0'.repeat(64),counter:'0'},{chainId:1,verifyingContract:SEAPORT});
const mail=(domain={chainId:1,verifyingContract:addr('2')})=>typed('Mail',{Person:[{name:'name',type:'string'},{name:'wallet',type:'address'}],Mail:[{name:'from',type:'Person'},{name:'to',type:'Person'},{name:'contents',type:'string'}]},{from:{name:'Cow',wallet:FROM},to:{name:'Bob',wallet:addr('9')},contents:'Hello, Bob!'},domain);
const has=(h,...parts)=>{for(const p of parts)assert.ok(h.text.includes(p),'missing: '+p+'\n'+h.text.slice(0,600));};
const lacks=(h,...parts)=>{for(const p of parts)assert.ok(!h.text.includes(p),'unexpected: '+p);};
const sign=signature=>run({signature});
// Every body is exactly {chainId:1,addresses:[...]} and carries no owner, amount, nonce, deadline or signature.
const bodies=(h,expected)=>{assert.deepEqual(h.statusBodies,expected);for(const f of h.fetches){assert.deepEqual(Object.keys(JSON.parse(f.body)),['chainId','addresses']);assert.doesNotMatch(f.body,/owner|holder|nonce|deadline|expiry|amount|value|signature|1000|2000000/i);}};
test('row 28 siwe: sign-in request, no severity, domain named as stated, no request',async()=>{
 const h=await sign({from:FROM,signatureMethod:'personal_sign',data:hex('example.com wants you to sign in with your Ethereum account:\n'+FROM+'\n\nURI: https://example.com\nVersion: 1\nChain ID: 1\nNonce: 12345678\nIssued At: 2026-10-20T00:00:00Z')});
 assert.equal(h.result.severity,undefined);assert.equal(h.fetches.length,0);
 has(h,'Sign-in request (SIWE)','Domain stated in the message: example.com (not verified by PoA)','No PoA request was made');
});
test('row 29 text: personal message, no severity, first 120 characters only',async()=>{
 const message='Please sign to accept the terms of service. '+'x'.repeat(200)+' TAIL';
 const h=await sign({from:FROM,signatureMethod:'personal_sign',data:hex(message)});
 assert.equal(h.result.severity,undefined);assert.equal(h.fetches.length,0);
 has(h,'Personal message signature','Message: '+message.slice(0,120)+'…');lacks(h,'TAIL');
});
test('row 30 raw and eth_sign: raw data signature is critical and never shown as text',async()=>{
 for(const signature of [{from:FROM,signatureMethod:'personal_sign',data:'0x00ff1027'},{from:FROM,signatureMethod:'personal_sign',data:'0x'+'19'.repeat(32)},{from:FROM,signatureMethod:'eth_sign',data:'0x'+'ab'.repeat(32)}]){
  const h=await sign(signature);assert.equal(h.result.severity,'critical',signature.signatureMethod);assert.equal(h.fetches.length,0);has(h,'Raw data signature: cannot be read');
 }
});
test('row 31 permit to an EOA: critical status lookup with both warnings',async()=>{
 const h=await sign(permit());assert.equal(h.result.severity,'critical');bodies(h,[{chainId:1,addresses:[SPENDER,addr('2')]}]);
 has(h,'Status lookup, not a transaction proof','Unlimited approval: the spender can move all of this token','Spender is a wallet (EOA), not a contract');
});
test('row 32 dai: DAI-style permit is critical, unlimited when allowed=true, lookup of spender and token',async()=>{
 const h=await sign(daiPermit(true));assert.equal(h.result.severity,'critical');bodies(h,[{chainId:1,addresses:[SPENDER,DAI]}]);
 has(h,'Declared DAI-style permit (unverified)','Unlimited approval: the spender can move all of this token');
 const revoke=await sign(daiPermit(false));assert.equal(revoke.result.severity,'critical');has(revoke,'Declared DAI-style permit (unverified)');lacks(revoke,'Unlimited approval');
 const other=daiPermit(true);other.data.message.holder=addr('4');const h2=await sign(other);has(h2,'Typed-data signature: meaning not checked');lacks(h2,'DAI-style');
});
test('row 34 permit2 transfer: PermitTransferFrom, batch and witness variants are critical with a batched lookup',async()=>{
 for(const [primary,batch,witness] of [['PermitTransferFrom',false,false],['PermitBatchTransferFrom',true,false],['PermitWitnessTransferFrom',false,true],['PermitBatchWitnessTransferFrom',true,true]]){
  const h=await sign(permit2Transfer(primary,batch,witness));assert.equal(h.result.severity,'critical',primary);
  has(h,'Declared Permit2 transfer signature (unverified)');bodies(h,[{chainId:1,addresses:[SPENDER,PERMIT2,addr('4'),...(batch?[addr('6')]:[])]}]);
 }
});
test('row 35 seaport: marketplace order is critical; lookup of Seaport and the offered tokens',async()=>{
 const h=await sign(seaport());assert.equal(h.result.severity,'critical');
 has(h,'Declared Seaport marketplace order (unverified)','Anyone can fill this order','Offer: ERC-721 '+addr('b')+' · id 1234 · amount 1','Offer: ERC-20 '+addr('4')+' · amount 500','Order ends (Unix seconds): 2000000000');
 bodies(h,[{chainId:1,addresses:[SEAPORT,addr('b'),addr('4')]}]);
 const nine=await sign(seaport(Array.from({length:9},(_,i)=>({itemType:1,token:addr(String(i+1)),identifierOrCriteria:'0',startAmount:'1',endAmount:'1'}))));
 has(nine,'Typed-data signature: meaning not checked');assert.equal(nine.result.severity,undefined,'more than 8 offer items is not decoded as an order');
});
test('row 36 generic: typed data without asset fields has no severity and looks up only the verifying contract',async()=>{
 const h=await sign(mail());assert.equal(h.result.severity,undefined);
 has(h,'Typed-data signature: meaning not checked','Primary type Mail');bodies(h,[{chainId:1,addresses:[addr('2')]}]);
 const noContract=await sign(mail({chainId:1}));assert.equal(noContract.fetches.length,0);has(noContract,'Primary type Mail','No PoA request was made');
});
test('row 37 heuristic: typed data naming a spender or operator is critical',async()=>{
 for(const field of ['spender','operator','approved','delegatee','to']){
  const s=typed('Grant',{Grant:[{name:field,type:'address'},{name:'value',type:'uint256'}]},{[field]:addr('8'),value:'1'});
  const h=await sign(s);assert.equal(h.result.severity,'critical',field);has(h,'This message names a spender or operator ('+field+' '+addr('8')+')');
 }
});
test('row 38 other-chain: no lookup; a permit stays critical with offline rows',async()=>{
 const h=await sign(permit(137));assert.equal(h.result.severity,'critical');assert.equal(h.fetches.length,0);
 has(h,'Chain not yet covered','Chain 137 not yet covered: no status lookup was made','Polygon (chainId 137)','Declared ERC-2612 permit (unverified)','Unlimited approval: the spender can move all of this token','"label":"Declared spender"');
 const g=await sign(mail({chainId:8453,verifyingContract:addr('2')}));assert.equal(g.result.severity,undefined);assert.equal(g.fetches.length,0);has(g,'Chain 8453 not yet covered: no status lookup was made','Base (chainId 8453)');
});
test('row 39 lookup timeout, 5xx and offline: PoA unavailable — could not check',async()=>{
 for(const [status,detail] of [[()=>({ok:false,status:503,json:async()=>({})}),'service returned 503'],[()=>{throw TypeError('Failed to fetch');},'network error'],[()=>({ok:false,status:429,json:async()=>({})}),'too many checks right now (429)']]){
  const h=await run({signature:seaport(),status});assert.equal(h.result.severity,'critical');has(h,'PoA unavailable — could not check',detail);lacks(h,'Not checked: PoA unavailable');
 }
 mock.timers.enable({apis:['setTimeout']});
 try{const pending=run({signature:permit(),status:()=>new Promise(()=>{})});for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));mock.timers.tick(8000);const h=await pending;has(h,'PoA unavailable — could not check','timed out after 8 s');}finally{mock.timers.reset();}
});
test('row 40 garbage: malformed, legacy v1 and undefined requests render "Not checked: internal error", never null or a throw',async()=>{
 const throwing={get signatureMethod(){throw Error('boom');}};
 for(const signature of [undefined,null,{},'Permit',42,throwing,{signatureMethod:'eth_signTypedData',data:[{type:'string',name:'x',value:'y'}]},{signatureMethod:'eth_signTypedData_v4',data:'{"domain":{}}'},{signatureMethod:'eth_signTypedData_v4',data:{domain:{}}},{signatureMethod:'personal_sign',data:42},{signatureMethod:'eth_sign'},{signatureMethod:'unknown_method',data:'0x'}]){
  const h=await sign(signature);assert.ok(h.result&&typeof h.result==='object',String(signature));has(h,'Not checked: internal error');assert.equal(h.fetches.length,0);
 }
});
test('a lookup whose answer names every address renders the shared released-audit rows',async()=>{
 const status=body=>({ok:true,status:200,json:async()=>({...statusBody(body.addresses,true),contracts:statusBody(body.addresses,true).contracts.map(c=>({...c,latestReleasedAudit:{firmId:'f',firmName:'Example Firm',reportTitle:'Example audit',auditedCommit:'c'.repeat(40),auditDate:'2026-01-02',findingsOpen:{critical:0,high:1,medium:2,low:3}},matchesAuditedBuild:true,upgradedSinceAudit:{value:false,observedBlock:null}}))})});
 const h=await run({signature:seaport(),status});
 has(h,'"label":"Audited by","children":{"type":"Text","props":{"children":"Example Firm · Example audit · commit cccccccccccc · 2026-01-02"}','"label":"Implementation matches audited build","children":{"type":"Text","props":{"children":"matches"}','"label":"Open findings at audit release","children":{"type":"Text","props":{"children":"C 0 / H 1 / M 2 / L 3"}');
});
test('row 33 permit2 allowance: PermitSingle and PermitBatch keep their titles, critical, batched lookup',async()=>{
 const PD=[{name:'token',type:'address'},{name:'amount',type:'uint160'},{name:'expiration',type:'uint48'},{name:'nonce',type:'uint48'}];
 const single=typed('PermitSingle',{PermitDetails:PD,PermitSingle:[{name:'details',type:'PermitDetails'},{name:'spender',type:'address'},{name:'sigDeadline',type:'uint256'}]},{details:{token:addr('4'),amount:((1n<<160n)-1n).toString(),expiration:'2000000002',nonce:'6'},spender:SPENDER,sigDeadline:'2000000003'},{chainId:1,verifyingContract:PERMIT2});
 const h=await sign(single);assert.equal(h.result.severity,'critical');has(h,'Declared Permit2 single allowance (unverified)','Unlimited approval: the spender can move all of this token');bodies(h,[{chainId:1,addresses:[SPENDER,PERMIT2,addr('4')]}]);
 const batch=typed('PermitBatch',{PermitDetails:PD,PermitBatch:[{name:'details',type:'PermitDetails[]'},{name:'spender',type:'address'},{name:'sigDeadline',type:'uint256'}]},{details:[{token:addr('4'),amount:'5',expiration:'2000000002',nonce:'6'},{token:addr('6'),amount:'5',expiration:'2000000002',nonce:'6'}],spender:SPENDER,sigDeadline:'2000000003'},{chainId:1,verifyingContract:PERMIT2});
 const b=await sign(batch);assert.equal(b.result.severity,'critical');has(b,'Declared Permit2 batch allowance (unverified)');bodies(b,[{chainId:1,addresses:[SPENDER,PERMIT2,addr('4'),addr('6')]}]);
});
