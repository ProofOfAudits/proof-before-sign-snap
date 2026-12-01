// Builds or checks evidence/frozen-mainnet-set-v1.json, the frozen public test set of 12 recorded production analyses.
//   node evidence/tools/frozen-set.mjs --write   regenerate the manifest from the recordings
//   node evidence/tools/frozen-set.mjs           check that every recording is unchanged and the manifest is current
// Every fact except the expected wallet result is read from the SIGNED runtime content, not the unsigned body.
// The signatures themselves are checked by the Snap in test/evidence-cases.test.mjs (production-replay cases).
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const DIR='products/proofofaudits/frontend/public/evidence/demos/analyses';
const MANIFEST=resolve(root,'evidence/frozen-mainnet-set-v1.json');
const sha256=b=>createHash('sha256').update(b).digest('hex');

async function build(){
  const files=(await readdir(resolve(root,DIR))).filter(f=>f.endsWith('.json')).sort();
  const recordings=[];
  for(const file of files){
    const bytes=await readFile(resolve(root,DIR,file)),record=JSON.parse(bytes);
    const content=JSON.parse(Buffer.from(record.body.runtimeProof.content,'base64').toString('utf8')),proof=content.proof;
    const frames=proof.traceFrames??[];
    recordings.push({
      id:record.id,
      file:DIR+'/'+file,
      publicUrl:'https://proofofaudits.com/evidence/demos/analyses/'+file,
      sha256:sha256(bytes),
      bytes:bytes.length,
      recordedAt:record.recordedAt,
      label:record.scenario?.label??null,
      request:{chainId:record.request.payload.chainId,to:record.request.payload.to,selector:record.request.payload.data.slice(0,10),value:record.request.payload.value,nonce:record.request.nonce},
      signed:{
        keyIds:record.body.runtimeProof.signatures.map(s=>s.keyid),
        policyVersion:content.policyVersion,
        issuedAt:content.issuedAt,
        expiresAt:content.expiresAt,
        block:{number:parseInt(content.analysisBlock?.number??proof.block?.number,16),hash:content.analysisBlock?.hash??proof.block?.hash},
        overallResult:content.overallResult,
        callFrames:frames.length,
        traceComplete:proof.traceComplete===true,
        maxDepth:Math.max(0,...frames.map(f=>f.depth??0)),
        callTypes:[...new Set(frames.map(f=>f.type))].sort(),
        proxyAdapters:[...new Set((proof.routingObservations??[]).map(r=>r.adapter).filter(Boolean))].sort(),
        unresolvedRouting:(proof.routingObservations??[]).filter(r=>r.status!=='RESOLVED').length,
        hasCallEvidence:Object.hasOwn(proof,'callEvidence'),
      },
      expectedWallet:{
        authenticated:true,
        verdict:'NOT VERIFIED',
        identifiedCallInstances:String(frames.length),
        executionAnalysis:proof.traceComplete===true?'COMPLETE':'INCOMPLETE',
        callEvidence:'UNAVAILABLE',
      },
    });
  }
  const totals={recordings:recordings.length,callFrames:recordings.reduce((n,r)=>n+r.signed.callFrames,0),completeTraces:recordings.filter(r=>r.signed.traceComplete).length};
  return {schema:'poa-frozen-mainnet-set-v1',version:'1.0.0',
    description:'Twelve unsigned Ethereum mainnet transactions analyzed by the production Proof of Audits service, recorded with the signed response. Frozen: the files must not change. Replay is offline at each response\'s own issue time and nonce.',
    trustFile:'products/proofofaudits/proof-before-sign/snap/trust/production-ethereum-v2v3.json',
    totals,recordings};
}

const current=await build();
const text=JSON.stringify(current,null,2)+'\n';
if(process.argv.includes('--write')){await writeFile(MANIFEST,text);console.log(`wrote ${MANIFEST}: ${current.totals.recordings} recordings, ${current.totals.callFrames} call frames`);}
else{
  const committed=await readFile(MANIFEST,'utf8');
  if(committed!==text){console.error('frozen-mainnet-set-v1.json does not match the recordings. A recording changed or the manifest is stale.');process.exit(1);}
  console.log(`frozen set unchanged: ${current.totals.recordings} recordings, ${current.totals.callFrames} call frames, ${current.totals.completeTraces} complete traces`);
}
