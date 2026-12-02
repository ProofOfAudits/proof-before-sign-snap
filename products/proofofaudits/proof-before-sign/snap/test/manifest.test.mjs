import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,copyFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {resolve} from 'node:path';import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {getSnapChecksum,VirtualFile} from '@metamask/snaps-utils';
// The built release manifest (npm test runs scripts/build.mjs first).
const dir=fileURLToPath(new URL('..',import.meta.url));
const read=async p=>readFile(resolve(dir,p));
const EXACT={'endowment:lifecycle-hooks':{},snap_dialog:{},'endowment:transaction-insight':{maxRequestTime:10000},'endowment:signature-insight':{allowSignatureOrigin:false},'endowment:page-home':{},'endowment:network-access':{},snap_manageState:{}};
const checksumOf=async(manifestText,bundle,icon)=>getSnapChecksum({manifest:new VirtualFile({value:manifestText,result:JSON.parse(manifestText),path:'snap.manifest.json'}),sourceCode:new VirtualFile({value:bundle,path:'dist/bundle.js'}),svgIcon:new VirtualFile({value:icon,path:'images/icon.svg'}),auxiliaryFiles:[],localizationFiles:[]});
test('release permissions are exactly the 0.8.0 set (unchanged in 0.9.0, 0.9.1, 0.10.0, 0.11.0, 0.12.0 and 0.13.0); version equals package.json',async()=>{
 const manifest=JSON.parse(await read('snap.manifest.json')),pkg=JSON.parse(await read('package.json'));
 assert.deepEqual(manifest.initialPermissions,EXACT);assert.equal(manifest.initialPermissions['endowment:transaction-insight'].allowTransactionOrigin,undefined);
 assert.deepEqual(JSON.parse(await read('scripts/release-permissions.json')),EXACT);
 assert.equal(manifest.version,'0.13.0');assert.equal(manifest.version,pkg.version);assert.equal(manifest.platformVersion,'9.3.0');
});
test('manifest shasum equals snaps-utils getSnapChecksum over the same files',async()=>{
 const manifestText=String(await read('snap.manifest.json')),manifest=JSON.parse(manifestText);
 assert.equal(await checksumOf(manifestText,await read('dist/bundle.js'),await read('images/icon.svg')),manifest.source.shasum);
});
async function copyRelease(mutate){
 const tmp=await mkdtemp(resolve(tmpdir(),'poa-manifest-check-'));
 await mkdir(resolve(tmp,'dist'));await mkdir(resolve(tmp,'images'));
 for(const p of ['package.json','dist/bundle.js','images/icon.svg'])await copyFile(resolve(dir,p),resolve(tmp,p));
 const manifest=JSON.parse(await read('snap.manifest.json'));await mutate(manifest,tmp);
 await writeFile(resolve(tmp,'snap.manifest.json'),JSON.stringify(manifest,null,2)+'\n');return tmp;
}
const check=tmp=>{const r=spawnSync(process.execPath,[resolve(dir,'scripts/check-manifest.mjs'),tmp],{encoding:'utf8',timeout:120000});return {status:r.status,summary:JSON.parse(r.stdout)};};
test('check-manifest passes the release build and fails extra permissions, a stale shasum and a test hook in the bundle',async()=>{
 const ok=check(dir);assert.equal(ok.status,0,JSON.stringify(ok.summary.errors));
 const cases=[
  [async m=>{m.initialPermissions['endowment:rpc']={dapps:true};},'release-permissions'],
  [async m=>{m.source.shasum='A'.repeat(43)+'=';},'release-shasum'],
  [async(m,tmp)=>{await writeFile(resolve(tmp,'dist/bundle.js'),String(await read('dist/bundle.js'))+'\n// poa_testHooks_endowments');},'release-bundle-content'],
 ];
 for(const [mutate,id] of cases){const tmp=await copyRelease(mutate);try{const r=check(tmp);assert.equal(r.status,1);assert.ok(r.summary.errors.some(e=>e.id===id),id+': '+JSON.stringify(r.summary.errors));}finally{await rm(tmp,{recursive:true,force:true});}}
});
