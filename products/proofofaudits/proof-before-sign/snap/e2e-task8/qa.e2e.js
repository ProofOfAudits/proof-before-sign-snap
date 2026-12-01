const {installSnap}=require('@metamask/snaps-jest');
const {readFileSync}=require('node:fs');const path=require('node:path');const {spawnSync}=require('node:child_process');
const H=require('./helpers.cjs');
let snap;
beforeAll(async()=>{await H.startServer();snap=await installSnap();});
afterAll(()=>H.stopServer());
const dir=path.join(__dirname,'..');
const screens=async()=>{const h=await H.open(snap,'critical');const out=[h.ui()];out.push(await H.click(h,'poa8:tree'));out.push(await H.click(h,'poa8:frame:0'));out.push(await H.click(h,'poa8:proofs:0'));out.push(await H.click(h,'poa8:claim:0:0'));out.push(await H.click(h,'poa8:proofs:0'));out.push(await H.click(h,'poa8:summary'));out.push(await H.click(h,'poa8:why'));out.push(await H.click(h,'poa8:summary'));out.push(await H.click(h,'poa8:evidence'));
 out.push((await snap.onTransaction(H.tx('http500'))).getInterface());return out;};
test('T8-009 installed Snap manifest permissions equal release set',()=>{const m=JSON.parse(readFileSync(path.join(dir,'snap.manifest.json'),'utf8'));const rel=JSON.parse(readFileSync(path.join(dir,'scripts/release-permissions.json'),'utf8'));
 expect(m.initialPermissions).toEqual(rel);for(const p of ['snap_getBip32Entropy','snap_getBip44Entropy','snap_getEntropy','endowment:ethereum-provider','endowment:keyring','snap_manageAccounts'])expect(m.initialPermissions[p]).toBeUndefined();});
test('T8-013 built bundle passes secret scan',()=>{const r=spawnSync(process.execPath,[path.join(dir,'scripts/secret-scan.mjs')],{cwd:dir,encoding:'utf8'});expect(r.status).toBe(0);expect(JSON.parse(r.stdout).findings).toEqual([]);});
test('T8-057 T8-075 all Task 8 screens: no sign/reject buttons, no severity field',async()=>{for(const ui of await screens()){for(const n of H.buttons(ui))expect(n).toMatch(/^poa8:/);expect(H.text(ui)).not.toMatch(/\bsafe\b|100%|safe to sign|\bSign\b|\bReject\b/i);}
 const r=await snap.onTransaction(H.tx('normal'));expect(r.response.result.severity).toBeUndefined();});
test('T8-071 T8-072 status text present on all screens',async()=>{for(const ui of await screens())expect(H.text(ui).length).toBeGreaterThan(100);});
test('T8-073 all buttons labelled and clickable',async()=>{const h=await H.open(snap,'normal');for(const n of H.buttons(h.ui()).filter(n=>n!=='poa8:retry')){await H.click(h,n);await H.click(h,'poa8:summary');}});
test('T8-074 T8-076 insight and interaction execute in snaps-jest (built bundle in SES)',async()=>{const h=await H.open(snap,'normal');expect(h.r.response.result.id).toBeDefined();await H.click(h,'poa8:tree');expect(H.text(h.ui())).toContain('All observed calls');});
test('T8-077 100-frame navigation timings recorded',async()=>{const h=await H.open(snap,'hundred');await H.click(h,'poa8:tree');const ms=[];for(let i=0;i<9;i++){const t=Date.now();await H.click(h,'poa8:next');ms.push(Date.now()-t);}
 ms.sort((a,b)=>a-b);console.log('PERF snaps-jest 100-frame page navigation ms '+JSON.stringify({samples:ms.length,p50:ms[Math.floor(ms.length*0.5)],max:ms.at(-1)}));expect(ms.length).toBe(9);});
test('T8-079 onHomePage shows privacy notice; state has no tx fields',async()=>{await snap.onTransaction(H.tx('normal'));const home=await snap.onHomePage();const s=H.text(home.getInterface());expect(s).toContain('Transaction preview and privacy');expect(s).toContain('keeps no copy of your transactions');expect(s).not.toContain('0x'+'22'.repeat(20));});
test('T8-081 onInstall dialog discloses egress',async()=>{const install=snap.onInstall();const ui=await install.getInterface();expect(H.text(ui)).toContain('unsigned fields');await ui.ok();await install;});
