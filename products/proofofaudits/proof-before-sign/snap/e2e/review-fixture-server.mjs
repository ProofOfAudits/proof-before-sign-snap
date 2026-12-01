// Local HTTP fixture server for the snaps-jest e2e tests (default build: POA_API_URL http://localhost:4100).
// Replays the recorded real mainnet Aave V3 borrow analysis (test/fixtures/aave-v3-pool-borrow.proof.json),
// re-bound to the local development chain 31337 because the shipped development trust key only signs 31337.
// Frames, components and the execution graph are exactly as recorded. Each /analyze response is signed for the
// request's nonce with the PUBLIC development key. Not production evidence; not an installed-MetaMask test.
// Test controls (local only): POST /__variant {name} switches the served proof ('recorded' or a SYNTHETIC variant:
// 'changed', 'approve', 'multicall-approve', 'eoa', 'deadline', 'released-match', 'morpho'), POST /__offline {offline}
// drops analyze connections, POST /__fail {status} answers analyze and contract-status with that HTTP status
// (0 clears it), POST /__slow {ms} delays analyze responses (0 clears it), GET /__status-bodies returns every
// contract-status request body received.
import http from 'node:http';
import {developmentSignedProof,readProofFixture,reboundToChain,syntheticUnknown,syntheticReleasedMatch} from '../test/dev-runtime-signer.mjs';
const port=Number(process.env.POA_FIXTURE_PORT??4100);
const recorded=reboundToChain(readProofFixture('aave-v3-pool-borrow').proof,'31337');
// SYNTHETIC test-only variant: one component changed since a previous review, with signed audit attribution.
function changedVariant(){
 const proof=JSON.parse(JSON.stringify(recorded)),c=proof.components[1];proof.evidenceEpochUsed=1;
 Object.assign(c,{state:'CHANGED',currentMatch:'CHANGED',reason:'Implementation differs from the reviewed version.',
  audit:{firmId:'7d1c2f8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f',firmName:'Synthetic Firm',reportTitle:'Synthetic audit',reportUri:'https://example.invalid/report',reportSha256:null,auditedCommit:'c'.repeat(40),auditDate:'2026-01-02',findingsOpen:{critical:1,high:2,medium:0,low:3}},
  upgradedSinceAudit:{value:true,observedBlock:21000000,source:'UPGRADE_NOTICE'},
  previousReview:{id:'synthetic-previous-review',auditor:'Synthetic auditor',reviewer:'synthetic-reviewer',report:'https://example.invalid/report',chainId:'31337',deployment:c.context,implementation:'0x'+'1'.repeat(40),runtimeHash:'0x'+'a'.repeat(64),demo:true,functions:[{selector:c.selector,signature:c.signature,coverageLevel:'FUNCTION_REVIEW_CONFIRMED'}],
   protectedEvidence:{schemaVersion:'poa_protected_evidence_v1',packageSha256:'b'.repeat(64),evidenceRootSha256:'c'.repeat(64),evidenceEpoch:1,issuedAt:'2026-10-01T00:00:00.000Z',expiresAt:'2030-10-31T00:00:00.000Z',policyVersion:'poa_policy_v2',supersedesSnapshotId:null}}});
 return proof;
}
// approve(spender, max) to an EOA spender, served with the recorded proof bound to that calldata.
export const APPROVE_SPENDER='0x'+'5'.repeat(40);
const approveData='0x095ea7b3'+APPROVE_SPENDER.slice(2).padStart(64,'0')+'f'.repeat(64);
const approveVariant=()=>({...JSON.parse(JSON.stringify(recorded)),transaction:{...recorded.transaction,data:approveData}});
// approve(spender, max) nested in multicall(bytes[]) after a transfer: the Snap names the inner spender.
const word=v=>BigInt(v).toString(16).padStart(64,'0'),bytesTail=hex=>word(hex.length/2)+hex+'0'.repeat((64-hex.length%64)%64);
const innerCalls=['a9059cbb'+'7'.repeat(40).padStart(64,'0')+word(1000),approveData.slice(2)];
export const MULTICALL_APPROVE_DATA='0xac9650d8'+word(32)+word(innerCalls.length)+(()=>{let offset=innerCalls.length*32,heads='',tails='';for(const c of innerCalls){heads+=word(offset);const t=bytesTail(c);tails+=t;offset+=t.length/2;}return heads+tails;})();
const multicallApproveVariant=()=>({...JSON.parse(JSON.stringify(recorded)),transaction:{...recorded.transaction,data:MULTICALL_APPROVE_DATA}});
// SYNTHETIC: a plain ETH transfer to a wallet (EOA). The runtime signs UNKNOWN with no_contract_code and 0 components.
export const EOA_RECIPIENT='0x'+'7'.repeat(40);
const eoaVariant=()=>syntheticUnknown({chainId:'31337',from:recorded.transaction.from,to:EOA_RECIPIENT,data:'0x',value:'1000000000000000000'},['no_contract_code'],{block:recorded.block});
// SYNTHETIC: the runtime's 6.5 s deadline proof for the recorded transaction.
const deadlineVariant=()=>syntheticUnknown(recorded.transaction,['analysis_deadline_exceeded']);
// SYNTHETIC, labelled demo evidence (local chain 31337 only): one VERIFIED component with released-audit attribution.
const releasedMatchVariant=()=>syntheticReleasedMatch(recorded,{demo:true});
// SYNTHETIC Morpho Blue interaction (signed market metadata) on the recorded transaction.
const morphoVariant=()=>({...JSON.parse(JSON.stringify(recorded)),interaction:{title:'Supply 1.0 USDC',asset:'0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',amount:'1.0',blockNumber:'0x1900bbc',provenance:'PINNED_MARKET_METADATA',
 market:{marketId:'0xb323495f7e4148be5643a4ea4a8221eef163e4bccfdedc2a6f4696baacbc86cc',loanToken:'0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',collateralToken:'0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0',oracle:'0x48f7e36eb6b826b2df4b2e630b62cd25e89e40e2',irm:'0x870ac11d48b15db9a138cf899d20f13f79ba00bc',lltv:'860000000000000000',configuration:'MATCH',materialDependencies:[]}}});
const variants={recorded:()=>recorded,changed:changedVariant,approve:approveVariant,'multicall-approve':multicallApproveVariant,eoa:eoaVariant,deadline:deadlineVariant,'released-match':releasedMatchVariant,morpho:morphoVariant};
let variant='recorded',offline=false,failStatus=0,slowMs=0;const statusBodies=[];
const counts={analyze:0,status:0,other:0};
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
const readBody=req=>new Promise(resolve=>{const chunks=[];req.on('data',c=>chunks.push(c));req.on('end',()=>resolve(Buffer.concat(chunks).toString('utf8')));});
const json=(res,status,body)=>{res.writeHead(status,{'content-type':'application/json',...cors});res.end(JSON.stringify(body));};
const server=http.createServer(async(req,res)=>{
 if(req.method==='OPTIONS'){res.writeHead(204,cors);res.end();return;}
 if(req.method==='GET'&&req.url==='/__counts')return json(res,200,{analyze:counts.analyze,other:counts.other});
 if(req.method==='GET'&&req.url==='/__status-bodies')return json(res,200,statusBodies);
 if(req.method==='POST'&&req.url==='/__variant'){const body=JSON.parse(await readBody(req));if(!variants[body.name])return json(res,400,{});variant=body.name;return json(res,200,{variant});}
 if(req.method==='POST'&&req.url==='/__offline'){offline=JSON.parse(await readBody(req)).offline===true;return json(res,200,{offline});}
 if(req.method==='POST'&&req.url==='/__fail'){const status=Number(JSON.parse(await readBody(req)).status??0);failStatus=Number.isInteger(status)&&status>=400&&status<600?status:0;return json(res,200,{status:failStatus});}
 if(req.method==='POST'&&req.url==='/__slow'){const ms=Number(JSON.parse(await readBody(req)).ms??0);slowMs=Number.isInteger(ms)&&ms>0&&ms<=60000?ms:0;return json(res,200,{ms:slowMs});}
 if(req.method==='POST'&&req.url==='/api/proof/contract-status'){
  counts.status++;const raw=await readBody(req);statusBodies.push(raw);const body=JSON.parse(raw);
  if(failStatus)return json(res,failStatus,{error:'fixture_failure'});
  return json(res,200,{schemaVersion:'poa.contract-status/1',chainId:1,block:{number:21000000,hash:'0x'+'a'.repeat(64)},signed:false,cachedAt:new Date().toISOString(),contracts:body.addresses.map(address=>({address,hasCode:address.toLowerCase()!==APPROVE_SPENDER,proxy:{kind:'DIRECT',implementation:address,admin:null,beacon:null},latestReleasedAudit:null,matchesAuditedBuild:null,upgradedSinceAudit:{value:null,observedBlock:null},sourceVerified:{value:null,provider:null},firmReported:[]}))});
 }
 if(req.method!=='POST'||req.url!=='/api/proof/analyze'){counts.other++;req.resume();return json(res,503,{});}
 counts.analyze++;
 if(offline){req.socket.destroy();return;}
 if(failStatus){req.resume();return json(res,failStatus,{error:'fixture_failure'});}
 if(slowMs)await new Promise(resolve=>setTimeout(resolve,slowMs));
 try{
  const body=JSON.parse(await readBody(req)),nonce=String(req.headers['x-poa-nonce']??''),proof=variants[variant]();
  // Only the recorded transaction is answered; anything else gets no proof.
  if(String(body.to).toLowerCase()!==proof.transaction.to||String(body.data).toLowerCase()!==proof.transaction.data||body.chainId!=='31337')throw Error('unrecorded_transaction');
  // Like /api/proof/analyze, the proof is bound to the exact wallet request (incl. gas/fee/nonce fields).
  json(res,200,developmentSignedProof({...proof,transaction:body},{nonce,analysisId:crypto.randomUUID()}));
 }catch{json(res,404,{error:'not_recorded'});}
});
server.listen(port,'127.0.0.1',()=>{process.stdout.write('ready\n');});
process.on('SIGTERM',()=>server.close(()=>process.exit(0)));
