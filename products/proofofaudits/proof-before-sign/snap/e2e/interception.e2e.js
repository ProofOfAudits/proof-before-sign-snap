// @metamask/snaps-jest simulated wallet against the local default build (POA_API_URL http://localhost:4100): the
// local column of the interception case matrix (plan.md). e2e/review-fixture-server.mjs serves SYNTHETIC, labelled
// variants of the recorded mainnet Aave borrow re-bound to chain 31337 and signed with the PUBLIC development key.
// Not an installed-MetaMask acceptance. Contract creation (row 3) and eth_sign (row 30) cannot be sent through
// snaps-simulation 4.x (it always injects a `to` address and accepts only personal_sign/eth_signTypedData*); both
// are covered by the built-bundle unit tests (test/interception-matrix.test.mjs, test/signature-matrix.test.mjs).
const {spawn}=require('node:child_process');
const path=require('node:path');
const http=require('node:http');
const {installSnap}=require('@metamask/snaps-jest');
jest.setTimeout(120000);
let server;
beforeAll(async()=>{
  server=spawn(process.execPath,[path.join(__dirname,'review-fixture-server.mjs')],{stdio:['ignore','pipe','inherit']});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.once('exit',code=>reject(Error('fixture server exited '+code)));server.stdout.on('data',d=>{if(String(d).includes('ready'))resolve();});});
});
afterAll(()=>new Promise(resolve=>{if(!server||server.exitCode!==null)return resolve();server.removeAllListeners('exit');server.once('exit',()=>resolve());server.kill('SIGTERM');}));
const call=(method,url,body)=>new Promise((resolve,reject)=>{const req=http.request('http://127.0.0.1:4100'+url,{method,headers:{'content-type':'application/json'}},res=>{let data='';res.on('data',d=>data+=d);res.on('end',()=>resolve(JSON.parse(data||'null')));});req.on('error',reject);req.end(body?JSON.stringify(body):undefined);});
const counts=()=>call('GET','/__counts');
const statusBodies=()=>call('GET','/__status-bodies');
const text=ui=>JSON.stringify(ui.content);
// Panel text for verification.md: the visible strings in render order.
const visible=ui=>{const out=[];const walk=n=>{if(n==null||typeof n==='boolean')return;if(typeof n==='string'||typeof n==='number'){out.push(String(n));return;}if(Array.isArray(n)){n.forEach(walk);return;}if(n.props){if(n.props.label)out.push(n.props.label+':');walk(n.props.children);}};walk(ui.content);return out.join(' | ');};
const record=(name,ui)=>{process.stdout.write('PANEL '+name+' :: '+visible(ui).slice(0,1500)+'\n');};
const recorded={from:'0xf325666f330817319dacaaaa4d4e1e1aa705f20c',to:'0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2',value:'0x0',
  data:'0xa415bcad000000000000000000000000a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48000000000000000000000000000000000000000000000000000000012a05f20000000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000000000000000000000000000f325666f330817319dacaaaa4d4e1e1aa705f20c'};
const local={chainId:'eip155:31337',...recorded};
const SPENDER='0x'+'5'.repeat(40);
const word=v=>BigInt(v).toString(16).padStart(64,'0');
const approveData='0x095ea7b3'+SPENDER.slice(2).padStart(64,'0')+'f'.repeat(64);
// Same calldata as MULTICALL_APPROVE_DATA in review-fixture-server.mjs: transfer, then approve(spender,max).
const multicallApprove=(()=>{const calls=['a9059cbb'+'7'.repeat(40).padStart(64,'0')+word(1000),approveData.slice(2)],tail=h=>word(h.length/2)+h+'0'.repeat((64-h.length%64)%64);let offset=calls.length*32,heads='',tails='';for(const c of calls){heads+=word(offset);const t=tail(c);tails+=t;offset+=t.length/2;}return '0xac9650d8'+word(32)+word(calls.length)+heads+tails;})();
const withVariant=async(name,run)=>{await call('POST','/__variant',{name});try{return await run();}finally{await call('POST','/__variant',{name:'recorded'});}};
const addr=n=>'0x'+n.repeat(40);
const typed=(primaryType,types,message,domain={chainId:1,verifyingContract:addr('2')})=>({from:addr('1'),signatureMethod:'eth_signTypedData_v4',data:{domain,primaryType,types:{EIP712Domain:[{name:'chainId',type:'uint256'},{name:'verifyingContract',type:'address'}],...types},message}});
const permit=(chainId=1)=>typed('Permit',{Permit:[{name:'owner',type:'address'},{name:'spender',type:'address'},{name:'value',type:'uint256'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]},{owner:addr('1'),spender:addr('3'),value:(2n**256n-1n).toString(),nonce:'1',deadline:'2000000001'},{chainId,verifyingContract:addr('2')});
const hex=s=>'0x'+Buffer.from(s,'utf8').toString('hex');
const severity=response=>response.response?.result?.severity;

test('row 1 eoa: a plain ETH transfer to a wallet shows the EOA notice, not a facts headline',async()=>withVariant('eoa',async()=>{
  const {onTransaction}=await installSnap();const before=(await counts()).analyze;
  const ui=(await onTransaction({chainId:'eip155:31337',from:recorded.from,to:addr('7'),value:'0xde0b6b3a7640000',data:'0x'})).getInterface();const s=text(ui);record('eoa',ui);
  expect((await counts()).analyze).toBe(before+1);
  expect(s).toContain('Plain transfer to a wallet (EOA)');expect(s).toContain('no contract runs and there is no audit to check');
  expect(s).not.toContain('could not be authenticated');expect(s).not.toContain('No released audit ·');expect(s).not.toContain('Request an audit listing');
}));
test('row 9 multicall-approve: an approve nested in multicall(bytes[]) is found and the inner spender is looked up',async()=>withVariant('multicall-approve',async()=>{
  const {onTransaction}=await installSnap();
  const ui=(await onTransaction({...local,data:multicallApprove})).getInterface();const s=text(ui);record('multicall-approve',ui);
  expect(s).not.toContain('could not be authenticated');
  expect(s).toContain('Found inside a multicall');expect(s).toContain('Unlimited approval: the spender can move all of this token');expect(s).toContain('Spender is a wallet (EOA), not a contract');
  expect(JSON.parse((await statusBodies()).at(-1))).toEqual({chainId:1,addresses:[SPENDER]});
}));
test('row 17 other-chain: chain not yet covered with offline approval warnings and no request',async()=>{
  const {onTransaction}=await installSnap();const before=await counts(),bodies=(await statusBodies()).length;
  const ui=(await onTransaction({...local,chainId:'eip155:137',data:approveData})).getInterface();const s=text(ui);record('other-chain',ui);
  expect(s).toContain('Chain not yet covered');expect(s).toContain('Polygon (chainId 137)');expect(s).toContain('No PoA request was made');
  expect(s).toContain('Unlimited approval: the spender can move all of this token');expect(s).toContain('not looked up');
  expect(await counts()).toEqual(before);expect((await statusBodies()).length).toBe(bodies);
});
test('row 18 huge-calldata: more than 131 072 hex characters is not checked and makes no request',async()=>{
  const {onTransaction}=await installSnap();const before=await counts();
  const ui=(await onTransaction({...local,data:'0x'+'ab'.repeat(65537)})).getInterface();const s=text(ui);record('huge-calldata',ui);
  expect(s).toContain('Not checked: Transaction format not supported');expect(s).toContain('No PoA request was made');
  expect(await counts()).toEqual(before);
});
test('row 19 slow: an analyze response slower than 9 s shows PoA unavailable — timed out',async()=>{
  await call('POST','/__slow',{ms:10000});
  try{
    const {onTransaction}=await installSnap();
    const ui=(await onTransaction(local)).getInterface();const s=text(ui);record('slow',ui);
    expect(s).toContain('PoA unavailable — could not check');expect(s).toContain('timed out after 9 s');expect(s).not.toContain('Review coverage');
  }finally{await call('POST','/__slow',{ms:0});}
});
for(const [row,status,detail] of [['20',503,'service returned 503'],['21',429,'too many checks right now (429)']])test('row '+row+' fail:'+status+': PoA unavailable — could not check',async()=>{
  await call('POST','/__fail',{status});
  try{
    const {onTransaction}=await installSnap();
    const ui=(await onTransaction(local)).getInterface();const s=text(ui);record('fail:'+status,ui);
    expect(s).toContain('PoA unavailable — could not check');expect(s).toContain(detail);expect(s).not.toContain('Review coverage');
  }finally{await call('POST','/__fail',{status:0});}
});
test('row 24 deadline: a signed server deadline shows the busy notice',async()=>withVariant('deadline',async()=>{
  const {onTransaction}=await installSnap();
  const ui=(await onTransaction(local)).getInterface();const s=text(ui);record('deadline',ui);
  expect(s).not.toContain('could not be authenticated');
  expect(s).toContain('PoA busy — check did not finish');expect(s).toContain('Close and reopen the confirmation to retry');expect(s).not.toContain('No released audit');expect(s).not.toContain('"label":"Audited by"');
}));
test('row 25 released-match: released-audit headline and the four rows (synthetic demo evidence)',async()=>withVariant('released-match',async()=>{
  const {onTransaction}=await installSnap();
  const ui=(await onTransaction(local)).getInterface();const s=text(ui);record('released-match',ui);
  expect(s).not.toContain('could not be authenticated');
  expect(s).toContain('Released audit by Synthetic Firm · live code matches the audited build');
  expect(s).toMatch(/"label":"Audited by","children":\{[^}]*"children":"Synthetic Firm · Synthetic audit · commit cccccccccccc · 2026-01-02"/);
  expect(s).toMatch(/"label":"Implementation matches audited build","children":\{[^}]*"children":"matches"/);
  expect(s).toMatch(/"label":"Upgraded since audit","children":\{[^}]*"children":"no"/);
  expect(s).toMatch(/"label":"Open findings at audit release","children":\{[^}]*"children":"C 0 \/ H 0 \/ M 1 \/ L 2"/);
  expect(s).toContain('Synthetic demo evidence · local test only');
}));
test('row 26 changed: CHANGED badge, not matched, upgrade block and findings at release',async()=>withVariant('changed',async()=>{
  const {onTransaction}=await installSnap();
  const ui=(await onTransaction(local)).getInterface();const s=text(ui);record('changed',ui);
  expect(s).toContain('CHANGED since the audited build');expect(s).toContain('Released audit by Synthetic Firm · live code does not match the audited build');
  expect(s).toMatch(/"label":"Implementation matches audited build","children":\{[^}]*"children":"not matched"/);
  expect(s).toContain('yes (first observed at block 21000000)');expect(s).toContain('C 1 / H 2 / M 0 / L 3');
}));
test('row 14 morpho: the Morpho market line from the signed interaction',async()=>withVariant('morpho',async()=>{
  const {onTransaction}=await installSnap();
  const ui=(await onTransaction(local)).getInterface();const s=text(ui);record('morpho',ui);
  expect(s).not.toContain('could not be authenticated');
  expect(s).toContain('Morpho Blue · market 0xb323495f…bc86cc');expect(s).toContain('"label":"LLTV"');expect(s).toContain('86%');expect(s).toContain('Market parameters are read from the chain, not audited');
}));
test('row 28 siwe: sign-in request without severity and without a request',async()=>{
  const {onSignature}=await installSnap();const before=(await statusBodies()).length;
  const response=await onSignature({from:addr('1'),signatureMethod:'personal_sign',data:hex('example.com wants you to sign in with your Ethereum account:\n'+addr('1')+'\n\nURI: https://example.com\nVersion: 1\nChain ID: 1\nNonce: 12345678\nIssued At: 2026-10-20T00:00:00Z')});
  const ui=response.getInterface(),s=text(ui);record('siwe',ui);
  expect(severity(response)).toBeUndefined();
  expect(s).toContain('Sign-in request (SIWE)');expect(s).toContain('Domain stated in the message: example.com (not verified by PoA)');
  expect((await statusBodies()).length).toBe(before);
});
test('row 29 text: personal message shows its first characters without severity',async()=>{
  const {onSignature}=await installSnap();
  const response=await onSignature({from:addr('1'),signatureMethod:'personal_sign',data:hex('Welcome to the DevCon booth. Sign to check in.')});
  const ui=response.getInterface(),s=text(ui);record('text',ui);
  expect(severity(response)).toBeUndefined();expect(s).toContain('Personal message signature');expect(s).toContain('Message: Welcome to the DevCon booth. Sign to check in.');
});
test('row 30 raw: raw-bytes personal_sign is critical and cannot be read',async()=>{
  const {onSignature}=await installSnap();
  const response=await onSignature({from:addr('1'),signatureMethod:'personal_sign',data:'0x'+'19'.repeat(32)});
  const ui=response.getInterface(),s=text(ui);record('raw',ui);
  expect(severity(response)).toBe('critical');expect(s).toContain('Raw data signature: cannot be read');
});
test('row 36 generic-typed: no severity; lookup of the verifying contract only',async()=>{
  const {onSignature}=await installSnap();const before=(await statusBodies()).length;
  const response=await onSignature(typed('Mail',{Mail:[{name:'contents',type:'string'}]},{contents:'Hello, Bob!'}));
  const ui=response.getInterface(),s=text(ui);record('generic-typed',ui);
  expect(severity(response)).toBeUndefined();expect(s).toContain('Typed-data signature: meaning not checked');expect(s).toContain('Primary type Mail');
  const bodies=await statusBodies();expect(bodies.length).toBe(before+1);expect(JSON.parse(bodies.at(-1))).toEqual({chainId:1,addresses:[addr('2')]});
});
test('row 37 heuristic: typed data naming an operator is critical',async()=>{
  const {onSignature}=await installSnap();
  const response=await onSignature(typed('Grant',{Grant:[{name:'operator',type:'address'},{name:'approved',type:'bool'}]},{operator:addr('8'),approved:true}));
  const ui=response.getInterface(),s=text(ui);record('heuristic',ui);
  expect(severity(response)).toBe('critical');expect(s).toContain('This message names a spender or operator (operator '+addr('8')+')');
});
test('row 38 other-chain signature: a Permit on chain 137 stays critical with no lookup',async()=>{
  const {onSignature}=await installSnap();const before=(await statusBodies()).length;
  const response=await onSignature(permit(137));const ui=response.getInterface(),s=text(ui);record('signature other-chain',ui);
  expect(severity(response)).toBe('critical');expect(s).toContain('Chain not yet covered');expect(s).toContain('Chain 137 not yet covered: no status lookup was made');
  expect(s).toContain('Unlimited approval: the spender can move all of this token');expect((await statusBodies()).length).toBe(before);
});
test('row 39 signature fail:503: the lookup failure shows PoA unavailable — could not check',async()=>{
  await call('POST','/__fail',{status:503});
  try{
    const {onSignature}=await installSnap();
    const response=await onSignature(permit());const ui=response.getInterface(),s=text(ui);record('signature fail:503',ui);
    expect(severity(response)).toBe('critical');expect(s).toContain('PoA unavailable — could not check');expect(s).toContain('service returned 503');
  }finally{await call('POST','/__fail',{status:0});}
});
test('row 27 paused: transaction and signature show the paused notice and nothing is sent',async()=>{
  const before=await counts(),bodies=(await statusBodies()).length;
  for(const settings of [{checks:'PAUSED',pausedAll:false},{checks:'ON',pausedAll:true}]){
    const snap=await installSnap({options:{state:{settings:{schemaVersion:'poa.settings.v1',alerts:'OFF',...settings}}}});
    const t=(await snap.onTransaction(local)).getInterface();record('paused transaction '+JSON.stringify(settings),t);
    expect(text(t)).toContain('Checks paused');expect(text(t)).toContain('Nothing was sent');
    const response=await snap.onSignature(permit());expect(severity(response)).toBeUndefined();expect(text(response.getInterface())).toContain('Checks paused');
  }
  expect(await counts()).toEqual(before);expect((await statusBodies()).length).toBe(bodies);
});
