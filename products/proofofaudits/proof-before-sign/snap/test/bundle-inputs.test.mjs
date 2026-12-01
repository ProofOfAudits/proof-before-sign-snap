import {test} from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {fileURLToPath} from 'node:url';
import {evalBundle} from '@metamask/snaps-utils/node';
// npm test builds first (pretest): the default build has monitoring compiled out.
test('bundled dependencies resolve from the Snap node_modules, never a sibling package',async()=>{
 const inputs=Object.keys(JSON.parse(await readFile(new URL('../dist/bundle-inputs.json',import.meta.url),'utf8')).inputs);
 assert(inputs.some(n=>n.startsWith('node_modules/@noble/curves/')),'ed25519 is bundled from snap/node_modules');
 assert.deepEqual(inputs.filter(n=>!/^(src\/|\.\.\/web\/|node_modules\/|<)/.test(n)),[]);
});
test('handler-test harness bundles resolve shared web dependencies from the Snap node_modules too',async()=>{
 const {build}=await import('esbuild');const {snapDependencies}=await import('../scripts/snap-dependencies.mjs');
 const snapDir=fileURLToPath(new URL('..',import.meta.url));
 const {metafile}=await build({entryPoints:['src/index.jsx'],plugins:[snapDependencies(snapDir,{monitoring:false})],absWorkingDir:snapDir,bundle:true,write:false,metafile:true,format:'cjs',platform:'browser',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk',define:{POA_ENABLE_MONITORING:'false',POA_MONITORING_URL:'""',POA_API_URL:'""',POA_PASSPORT_URL:'""',POA_VERSION:'""',POA_DEBUG:'false',POA_RUNTIME_TRUST:'{"keys":[],"policyVersions":[]}'}});
 const inputs=Object.keys(metafile.inputs);
 assert(inputs.some(n=>n.startsWith('node_modules/@noble/curves/')));
 assert.deepEqual(inputs.filter(n=>!/^(src\/|\.\.\/web\/|node_modules\/|<)/.test(n)),[]);
});
test('the default build compiles monitoring out: no wallet-alert paths, no snap_notify, stub modules only',async()=>{
 const code=await readFile(new URL('../dist/bundle.js',import.meta.url),'utf8');
 assert(!code.includes('/api/poa/wallet/'),'no monitoring network paths');assert(!code.includes('snap_notify'),'no notification code');
 const inputs=Object.keys(JSON.parse(await readFile(new URL('../dist/bundle-inputs.json',import.meta.url),'utf8')).inputs);
 assert(inputs.includes('src/monitoring-disabled.mjs'));assert(!inputs.some(n=>/^src\/monitoring(-home)?\.(mjs|jsx)$/.test(n)));
 const manifest=JSON.parse(await readFile(new URL('../snap.manifest.json',import.meta.url),'utf8'));assert.equal(manifest.initialPermissions.snap_notify,undefined);
});
test('a build without monitoring exports no cron handler (no endowment:cronjob) and no test hook',async()=>{
 const {exports}=await evalBundle(fileURLToPath(new URL('../dist/bundle.js',import.meta.url)));
 const manifest=JSON.parse(await readFile(new URL('../snap.manifest.json',import.meta.url),'utf8'));
 assert.equal(manifest.initialPermissions['endowment:cronjob'],undefined);
 assert.deepEqual([...exports].sort(),['onHomePage','onInstall','onSignature','onTransaction','onUpdate','onUserInput','proofPanel']);
});
