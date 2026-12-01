// @metamask/snaps-jest simulated wallet against the local default build (POA_API_URL http://localhost:4100).
// A local server counts POA requests and answers 503, so no verdict can be shown. Not an installed MetaMask test.
const http=require('node:http');
const {installSnap}=require('@metamask/snaps-jest');
let server;const counts={analyze:0,config:0,other:0};
beforeAll(async()=>{
  server=http.createServer((req,res)=>{
    if(req.method==='POST'&&req.url==='/api/proof/analyze')counts.analyze++;else if(req.method==='GET'&&req.url==='/api/proof/config')counts.config++;else counts.other++;
    req.resume();res.writeHead(503,{'content-type':'application/json','access-control-allow-origin':'*','access-control-allow-headers':'*'});res.end('{}');
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(4100,'127.0.0.1',resolve);});
});
afterAll(()=>new Promise(resolve=>server.close(resolve)));
const tx={chainId:'eip155:1',from:'0x0000000000000000000000000000000000000001',to:'0x000000000000000000000000000000000000dead',value:'0x0',data:'0x'};
const text=ui=>JSON.stringify(ui.content);
// 0.10.0: a paused check renders the "Checks paused" notice (no request) instead of returning null.
const pausedNotice=async run=>{const s=text((await run()).getInterface());expect(s).toContain('Checks paused');expect(s).toContain('Nothing was sent');};

test('home page pause and resume control whether POA sends a transaction request',async()=>{
  const {onTransaction,onHomePage}=await installSnap();
  const checked=await onTransaction(tx);
  expect(counts.analyze).toBe(1);
  expect(text(checked.getInterface())).toContain('PoA unavailable — could not check');expect(text(checked.getInterface())).toContain('No verdict is shown');

  const home=await onHomePage();
  let screen=home.getInterface();
  expect(text(screen)).toContain('Transaction checks: ON');
  expect(text(screen)).toContain('Change alerts: unavailable in this build');
  await screen.clickElement('poa-settings-checks');
  screen=home.getInterface();
  expect(text(screen)).toContain('Transaction checks: PAUSED');
  expect(text(screen)).toContain('not contacted while paused');

  const configBefore=counts.config;
  await pausedNotice(()=>onTransaction(tx));
  expect(counts.analyze).toBe(1);
  const pausedHome=await onHomePage();
  expect(text(pausedHome.getInterface())).toContain('Runtime: not contacted while paused');
  expect(counts.config).toBe(configBefore);

  screen=pausedHome.getInterface();
  await screen.clickElement('poa-settings-checks');
  expect(text(pausedHome.getInterface())).toContain('Transaction checks: ON');
  await onTransaction(tx);
  expect(counts.analyze).toBe(2);
});

test('pause all stops requests until Resume POA; other networks make no request',async()=>{
  const {onTransaction,onHomePage}=await installSnap();
  const before={...counts};
  const other=await onTransaction({...tx,chainId:'eip155:137'});
  expect(text(other.getInterface())).toContain('Chain not yet covered');expect(text(other.getInterface())).toContain('Polygon (chainId 137)');
  expect(counts.analyze).toBe(before.analyze);

  const home=await onHomePage();
  await home.getInterface().clickElement('poa-settings-pause-all');
  expect(text(home.getInterface())).toContain('POA is paused. No POA requests are made.');
  await pausedNotice(()=>onTransaction(tx));
  const configBefore=counts.config;
  const pausedHome=await onHomePage();
  expect(text(pausedHome.getInterface())).toContain('Runtime: not contacted while paused');
  expect(counts.config).toBe(configBefore);
  expect(counts.analyze).toBe(before.analyze);

  await home.getInterface().clickElement('poa-settings-resume');
  expect(text(home.getInterface())).toContain('Transaction checks: ON');
  await onTransaction(tx);
  expect(counts.analyze).toBe(before.analyze+1);
  expect(counts.other).toBe(0);
});
