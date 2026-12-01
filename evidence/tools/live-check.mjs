// Live check: sends the 12 frozen-set transactions (unsigned, read-only) to the production analyzer through the
// built release bundle's onTransaction and reports what the wallet panel shows. Nothing is signed or broadcast.
// Mainnet state moves on, so results can differ from the frozen recordings (for example a sender's balance changed
// and the simulation now reverts). This is a health check of the live service, not part of the frozen test set.
// Usage: build the release bundle first (see README), then
//   node evidence/tools/live-check.mjs [path/to/snap] > live-check.json
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const snapDir=resolve(process.argv[2]??resolve(root,'products/proofofaudits/proof-before-sign/snap'));
const manifest=JSON.parse(await readFile(resolve(snapDir,'snap.manifest.json'),'utf8'));
const frozen=JSON.parse(await readFile(resolve(root,'evidence/frozen-mainnet-set-v1.json'),'utf8'));
const rowValue=(screen,label)=>new RegExp('"label":"'+label.replace(/[()]/g,'\\$&')+'","children":\\{[^}]*"children":"([^"]*)"').exec(screen)?.[1];

const results=[];
for(const r of frozen.recordings){
  const record=JSON.parse(await readFile(resolve(root,r.file),'utf8')),p=record.request.payload;
  let state=null,ui;
  globalThis.snap={request:async({method,params})=>{
    if(method==='snap_manageState'){if(params.operation==='get')return state;state=params.newState;return null;}
    if(method==='snap_createInterface'){ui=params.ui;return 'live-check';}
    throw Error('unexpected '+method);}};
  // A fresh module instance per transaction, like a fresh confirmation window.
  const require=createRequire(import.meta.url),bundlePath=resolve(snapDir,'dist/bundle.js');
  delete require.cache[bundlePath];
  const bundle=require(bundlePath);
  const started=Date.now();
  const result=await bundle.onTransaction({transaction:{from:p.from,to:p.to,data:p.data,value:'0x'+BigInt(p.value).toString(16)},chainId:'eip155:1',transactionOrigin:'https://live-check.invalid'});
  const screen=JSON.stringify(ui??result?.content);
  results.push({
    id:r.id,
    ms:Date.now()-started,
    authenticated:/The server signature and this transaction match|Proof verified/.test(screen),
    rejected:/could not be authenticated/.test(screen),
    unavailable:/PoA unavailable|PoA busy/.test(screen),
    notVerified:/NOT VERIFIED/.test(screen),
    identifiedCallInstances:rowValue(screen,'Identified call instances')??null,
    frozenCallInstances:r.expectedWallet.identifiedCallInstances,
    executionAnalysis:rowValue(screen,'Execution analysis')??null,
    callEvidence:/Audit evidence by call is unavailable/.test(screen)?'UNAVAILABLE':rowValue(screen,'Calls checked')!==undefined?'SHOWN':'NOT_RENDERED',
    simulationReverted:/simulation_reverted/.test(screen),
    headings:[...screen.matchAll(/"type":"Heading","props":\{"size":"[a-z]+","children":"([^"]{1,120})"/g)].map(m=>m[1]).slice(0,4),
    reviewGaps:(/Review gaps: ([^"]{1,300})/.exec(screen)?.[1]??'').split(' · ').filter(Boolean).slice(0,6),
  });
}
console.log(JSON.stringify({checkedAt:new Date().toISOString(),snapVersion:manifest.version,manifestShasum:manifest.source.shasum,results},null,2));
