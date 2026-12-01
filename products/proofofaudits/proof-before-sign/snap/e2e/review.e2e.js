// @metamask/snaps-jest simulated wallet against the local default build (POA_API_URL http://localhost:4100).
// A local fixture server replays the recorded real mainnet Aave V3 borrow (33 frames), re-bound to the local
// development chain 31337 and signed per request with the public development key (see review-fixture-server.mjs).
// The built Snap verifies it with its shipped development trust. Not an installed MetaMask acceptance.
const {spawn}=require('node:child_process');
const path=require('node:path');
const {installSnap}=require('@metamask/snaps-jest');
jest.setTimeout(120000);
let server;
beforeAll(async()=>{
  server=spawn(process.execPath,[path.join(__dirname,'review-fixture-server.mjs')],{stdio:['ignore','pipe','inherit']});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.once('exit',code=>reject(Error('fixture server exited '+code)));server.stdout.on('data',d=>{if(String(d).includes('ready'))resolve();});});
});
afterAll(()=>new Promise(resolve=>{if(!server||server.exitCode!==null)return resolve();server.removeAllListeners('exit');server.once('exit',()=>resolve());server.kill('SIGTERM');}));
const http=require('node:http');
const counts=()=>new Promise((resolve,reject)=>{http.get('http://127.0.0.1:4100/__counts',res=>{let body='';res.on('data',d=>body+=d);res.on('end',()=>resolve(JSON.parse(body)));}).on('error',reject);});
const recorded={from:'0xf325666f330817319dacaaaa4d4e1e1aa705f20c',to:'0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2',value:'0x0',
  data:'0xa415bcad000000000000000000000000a0b86991c6218b36c1d19d4a2e9eb0ce3606eb48000000000000000000000000000000000000000000000000000000012a05f20000000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000000000000000000000000000f325666f330817319dacaaaa4d4e1e1aa705f20c'};
const text=ui=>JSON.stringify(ui.content);
const frameNumbers=screen=>[...screen.matchAll(/"#([0-9]+) · /g)].map(m=>Number(m[1]));

test('verdict-first review of the recorded mainnet Aave borrow; Calls pages reach all 33 frames',async()=>{
  const {onTransaction}=await installSnap();
  const response=await onTransaction({chainId:'eip155:31337',...recorded});
  let screen=response.getInterface(),s=text(screen);
  expect(s).not.toContain('could not be authenticated');
  const verdict=s.indexOf('Review coverage · this exact transaction');
  expect(verdict).toBeGreaterThan(0);
  expect(s.indexOf('"UNKNOWN"')).toBeGreaterThan(verdict);
  expect(s.indexOf('"label":"Observed call frames"')).toBeGreaterThan(s.indexOf('"UNKNOWN"'));
  expect(s.indexOf('Checked block 26217404')).toBeGreaterThan(s.indexOf('"label":"Observed call frames"'));
  expect(s.indexOf('"label":"Execution coverage"')).toBeGreaterThan(s.indexOf('Checked block 26217404'));
  expect(s).toMatch(/"label":"Observed call frames","children":\{[^}]*"children":"33"/);
  expect(s).toMatch(/"label":"Coverage unknown","children":\{[^}]*"children":"32"/);
  expect(s).not.toContain('/explorer/analysis/');// localhost build: no Explorer link
  expect(s).not.toContain('FULLY REVIEW-COVERED');
  // 0.10.0 released-audit rendering: without released audit evidence there is one row, "No released audit".
  expect(s).toMatch(/"label":"Audited by","children":\{[^}]*"children":"No released audit"/);
  expect(s).not.toContain('"label":"Implementation matches audited build"');expect(s).not.toContain('"label":"Upgraded since audit"');

  await screen.clickElement('poa-review-calls');
  screen=response.getInterface();s=text(screen);
  expect(s).toContain('Observed calls · page 1 of 7');
  const seen=frameNumbers(s);
  for(let page=2;page<=7;page++){
    await screen.clickElement('poa-review-next');
    screen=response.getInterface();s=text(screen);
    expect(s).toContain('Observed calls · page '+page+' of 7');
    seen.push(...frameNumbers(s));
  }
  expect(seen).toEqual(Array.from({length:33},(_,i)=>i+1));
  expect(s).not.toContain('"name":"poa-review-next"');
  expect(s).toContain('Review coverage · this exact transaction');

  await screen.clickElement('poa-review-evidence');
  screen=response.getInterface();s=text(screen);
  expect(s).toContain('Per-call audit evidence · page 1 of 7');
  expect(s).toContain('Approved review evidence: not established');
  await screen.clickElement('poa-review-activity');
  screen=response.getInterface();expect(text(screen)).toContain('NOT INDEXED');
  await screen.clickElement('poa-review-unresolved');
  screen=response.getInterface();expect(text(screen)).toContain('No unresolved call paths in this proof.');
  await screen.clickElement('poa-review-history');
  screen=response.getInterface();expect(text(screen)).toContain('No change history is established');
  // The existing path view remains reachable below the review panel.
  await screen.clickElement('poa-toggle-path');
  screen=response.getInterface();expect(text(screen)).toContain('Hide path and evidence');expect(text(screen)).toContain('Review coverage · this exact transaction');
  expect(await counts()).toEqual({analyze:1,other:0});// navigation made no further requests
});

test('other networks: chain not yet covered, no request',async()=>{
  const {onTransaction}=await installSnap();
  const before=await counts();
  const other=await onTransaction({chainId:'eip155:137',...recorded});
  expect(text(other.getInterface())).toContain('Chain not yet covered');expect(text(other.getInterface())).toContain('Polygon (chainId 137)');expect(text(other.getInterface())).toContain('No PoA request was made');
  expect(await counts()).toEqual(before);
});
const call=(method,url,body)=>new Promise((resolve,reject)=>{const req=http.request('http://127.0.0.1:4100'+url,{method,headers:{'content-type':'application/json'}},res=>{let data='';res.on('data',d=>data+=d);res.on('end',()=>resolve(JSON.parse(data||'null')));});req.on('error',reject);req.end(body?JSON.stringify(body):undefined);});
test('approve(max) to an EOA: unlimited and EOA warnings, contract facts and the audit-listing link',async()=>{
  const spender='0x'+'5'.repeat(40);
  await call('POST','/__variant',{name:'approve'});
  try{
    const {onTransaction}=await installSnap();
    const response=await onTransaction({chainId:'eip155:31337',...recorded,data:'0x095ea7b3'+spender.slice(2).padStart(64,'0')+'f'.repeat(64)});
    const s=text(response.getInterface());
    expect(s).not.toContain('could not be authenticated');
    expect(s).toContain('Unlimited approval: the spender can move all of this token');
    expect(s).toContain('Spender is a wallet (EOA), not a contract');
    expect(s).toContain('No released audit · source verified (Sourcify), not audited · upgradeable ERC-1967 proxy');
    expect(s).toContain('Request an audit listing →');
    const bodies=await call('GET','/__status-bodies');
    expect(JSON.parse(bodies.at(-1))).toEqual({chainId:1,addresses:[spender]});
  }finally{await call('POST','/__variant',{name:'recorded'});}
});
