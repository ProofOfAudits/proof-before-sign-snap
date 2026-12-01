import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile,mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {scan} from '../scripts/secret-scan.mjs';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
const FORBIDDEN=['snap_getBip32Entropy','snap_getBip44Entropy','snap_getBip32PublicKey','snap_getEntropy','endowment:ethereum-provider','endowment:keyring','snap_manageAccounts','endowment:rpc','endowment:cronjob'];
test('T8-009 manifest has no entropy/key/account/ethereum-provider permission; Task 8 adds none; allowTransactionOrigin not true',async()=>{
 const m=JSON.parse(await read('snap.manifest.json')),rel=JSON.parse(await read('scripts/release-permissions.json'));
 assert.deepEqual(m.initialPermissions,rel);for(const p of FORBIDDEN)assert.equal(m.initialPermissions[p],undefined,p);
 assert.notEqual(m.initialPermissions['endowment:transaction-insight'].allowTransactionOrigin,true);
 const src=(await read('src/poa/handlers.tsx')).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/.*/g,'');for(const m2 of ['eth_sendTransaction','eth_sign','personal_sign','snap_manageState','snap_getBip'])assert.ok(!src.includes(m2),m2);
});
test('T8-013 secret scan of dist/bundle.js and src/poa finds no QuickNode/Atlas/R2/bearer patterns',async()=>{
 const dir=new URL('..',import.meta.url).pathname;const f=await scan([join(dir,'dist/bundle.js'),join(dir,'snap.manifest.json'),join(dir,'src/poa')]);assert.deepEqual(f,[]);
 const tmp=await mkdtemp(join(tmpdir(),'poa-scan-'));const bad=join(tmp,'b.js');
 await writeFile(bad,'const a="https://x.quiknode.pro/abc";const b="mongodb+srv://u:p@c.mongodb.net";const c="Authorization: Bearer abcdefghijklmnop1234";const k="AKIA'+'ABCDEFGHIJKLMNOP";');
 const ids=(await scan([bad])).map(x=>x.id).sort();assert.deepEqual(ids,['aws_access_key','bearer_token','mongodb_uri','quicknode']);
 const src=await read('src/poa/transport.ts');assert.ok(!/axios|XMLHttpRequest|document\.|window\./.test(src.replace(/\/\*[\s\S]*?\*\//g,'')));
});
test('T8-009 the default release bundle carries no Task 8 code (stub swap), so release behaviour is unchanged',async()=>{
 const code=await read('dist/bundle.js');assert.ok(!code.includes('poa8:'),'no Task 8 event names in the release bundle');assert.ok(!code.includes('/v1/previews/transactions'));
 const inputs=Object.keys(JSON.parse(await read('dist/bundle-inputs.json')).inputs);assert.ok(inputs.includes('src/poa/disabled.ts'));assert.ok(!inputs.includes('src/poa/handlers.tsx'));
});
