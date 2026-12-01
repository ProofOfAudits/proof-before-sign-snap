// @metamask/snaps-jest lifecycle e2e (FR-S12, design 3.6) for the locally built 0.12.0 Snap with test hooks
// (npm run test:e2e builds with POA_SNAP_TEST_HOOKS=1, then rebuilds the release bundle). Official simulated
// execution environment, network served by e2e/review-fixture-server.mjs. Not an installed-MetaMask acceptance.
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
const text=ui=>JSON.stringify(ui.content);
const recorded={from:'0xf325666f330817319dacaaaa4d4e1e1aa705f20c',to:'0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2',value:'0x0',
  data:'0xa415bcad000000000000000000000000a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48000000000000000000000000000000000000000000000000000000012a05f20000000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000000000000000000000000000f325666f330817319dacaaaa4d4e1e1aa705f20c'};
const addr=n=>'0x'+n.repeat(40);
const permit=(chainId=1)=>({from:addr('1'),signatureMethod:'eth_signTypedData_v4',data:{domain:{chainId,verifyingContract:addr('2')},primaryType:'Permit',types:{EIP712Domain:[{name:'chainId',type:'uint256'},{name:'verifyingContract',type:'address'}],Permit:[{name:'owner',type:'address'},{name:'spender',type:'address'},{name:'value',type:'uint256'},{name:'nonce',type:'uint256'},{name:'deadline',type:'uint256'}]},message:{owner:addr('1'),spender:addr('3'),value:'1000',nonce:'0',deadline:'2000000000'}}});
test('install, onInstall and onUpdate dialogs, and the home page load in the official environment',async()=>{
  const snap=await installSnap();
  const install=snap.onInstall(),installUi=await install.getInterface();
  expect(text(installUi)).toContain('Proof Before Sign is ready.');await installUi.ok();await install;
  const update=snap.onUpdate(),updateUi=await update.getInterface();
  expect(text(updateUi)).toContain('Proof Before Sign updated.');expect(text(updateUi)).toContain('Version 0.12.0');expect(text(updateUi)).toContain('Unlimited approvals');await updateUi.ok();await update;
  const home=await snap.onHomePage();expect(text(home.getInterface())).toContain('Proof Before Sign');expect(text(home.getInterface())).toContain('0.12.0');
});
test('the Snap execution environment provides AbortController and timers (test-only hook)',async()=>{
  const {request}=await installSnap();
  const response=await request({method:'poa_testHooks_endowments'});
  expect(response.response).toEqual({result:{abortController:true,setTimeout:true,fetch:true}});
});
test('onTransaction: the recorded proof shows the verdict and the audit summary; UNKNOWN is never FULLY',async()=>{
  await call('POST','/__variant',{name:'recorded'});
  const {onTransaction}=await installSnap();
  const s=text((await onTransaction({chainId:'eip155:31337',...recorded})).getInterface());
  expect(s).not.toContain('could not be authenticated');expect(s).toContain('Review coverage · this exact transaction');
  expect(s.indexOf('"label":"Audited by"')).toBeGreaterThan(s.indexOf('Review coverage · this exact transaction'));
  // 0.10.0 released-audit rendering: without a released audit there is one row.
  expect(s).toMatch(/"label":"Audited by","children":\{[^}]*"children":"No released audit"/);
  expect(s).not.toContain('"label":"Open findings');expect(s).not.toContain('"label":"Implementation matches audited build"');
  expect(s).toContain('Unknown contract');expect(s).toContain('Source verified ≠ audited');
  expect(s).not.toContain('FULLY REVIEW-COVERED');
});
test('onTransaction: a changed component shows the CHANGED badge, upgraded since audit and open findings at release',async()=>{
  await call('POST','/__variant',{name:'changed'});
  try{
    const {onTransaction}=await installSnap();
    const s=text((await onTransaction({chainId:'eip155:31337',...recorded})).getInterface());
    expect(s).not.toContain('could not be authenticated');expect(s).toContain('CHANGED since the audited build');
    expect(s).toContain('Synthetic Firm · Synthetic audit · commit cccccccccccc · 2026-01-02');
    expect(s).toMatch(/"label":"Implementation matches audited build","children":\{[^}]*"children":"not matched"/);
    expect(s).toContain('yes (first observed at block 21000000)');
    expect(s).toMatch(/"label":"Open findings at audit release","children":\{[^}]*"children":"C 1 \/ H 2 \/ M 0 \/ L 3"/);
    expect(s).not.toContain('FULLY REVIEW-COVERED');
  }finally{await call('POST','/__variant',{name:'recorded'});}
});
test('offline: the analysis connection fails and the Snap shows "PoA unavailable — could not check" without a verdict',async()=>{
  await call('POST','/__offline',{offline:true});
  try{
    const {onTransaction}=await installSnap();
    const s=text((await onTransaction({chainId:'eip155:31337',...recorded})).getInterface());
    expect(s).toContain('PoA unavailable — could not check');expect(s).toContain('network error');expect(s).not.toContain('Review coverage · this exact transaction');
  }finally{await call('POST','/__offline',{offline:false});}
});
test('onSignature: a Permit shows the status lookup and sends exactly {chainId:1,addresses}',async()=>{
  const {onSignature}=await installSnap();
  const before=(await call('GET','/__status-bodies')).length;
  const s=text((await onSignature(permit())).getInterface());
  expect(s).toContain('Status lookup, not a transaction proof');expect(s).toContain('(source verified ≠ audited)');
  const bodies=await call('GET','/__status-bodies');expect(bodies.length).toBe(before+1);
  expect(JSON.parse(bodies.at(-1))).toEqual({chainId:1,addresses:[addr('3'),addr('2')]});
  expect(bodies.at(-1)).not.toMatch(/owner|nonce|deadline|value|signature/i);
});
test('onSignature shows a panel without a request for personal_sign, non-mainnet domains and while paused',async()=>{
  const before=(await call('GET','/__status-bodies')).length,analyses=(await counts()).analyze;
  const {onSignature}=await installSnap();
  expect(text((await onSignature({signatureMethod:'personal_sign',data:'0x68656c6c6f'})).getInterface())).toContain('Personal message signature');
  expect(text((await onSignature(permit(137))).getInterface())).toContain('Chain 137 not yet covered: no status lookup was made');
  const paused=await installSnap({options:{state:{settings:{schemaVersion:'poa.settings.v1',checks:'PAUSED',alerts:'OFF',pausedAll:false}}}});
  expect(text((await paused.onSignature(permit())).getInterface())).toContain('Checks paused');
  expect(text((await paused.onTransaction({chainId:'eip155:31337',...recorded})).getInterface())).toContain('Checks paused');
  expect((await call('GET','/__status-bodies')).length).toBe(before);expect((await counts()).analyze).toBe(analyses);
});
