// MOCK Task 6 preview server for the built-Snap suite (local only, port 4101). Not the real Task 6 service.
// POST /v1/previews/transactions: selects a scenario by tx data (e2e-task8/scenarios.cjs) and answers a MOCK
// PreviewResponseV1 built by test/poa-mock-fixtures.mjs for the exact request it received.
// Controls: GET /__requests returns every preview request {headers, body}; POST /__override {data, scenario}
// swaps the scenario served for one data value (used by the Retry test).
import http from 'node:http';
import {createRequire} from 'node:module';
import {loadPoa} from '../test/poa-load.mjs';
import * as h from '../test/poa-mock-fixtures.mjs';
const {S,byData}=createRequire(import.meta.url)('./scenarios.cjs');
const port=Number(process.env.POA_TASK8_PREVIEW_PORT??4101);
const poa=await loadPoa();
const requests=[];const overrides=new Map();
const cors={'access-control-allow-origin':'*','access-control-allow-headers':'content-type,accept','content-type':'application/json'};
const server=http.createServer((req,res)=>{let raw='';req.on('data',d=>raw+=d);req.on('end',async()=>{
 if(req.method==='OPTIONS'){res.writeHead(204,cors);return res.end();}
 if(req.url==='/__requests'){res.writeHead(200,cors);return res.end(JSON.stringify(requests));}
 if(req.url==='/__override'){const o=JSON.parse(raw);overrides.set(o.data,o.scenario);res.writeHead(200,cors);return res.end('{}');}
 if(req.method!=='POST'||req.url!=='/v1/previews/transactions'){res.writeHead(404,cors);return res.end('{}');}
 let body;try{body=JSON.parse(raw);}catch{res.writeHead(400,cors);return res.end('{}');}
 requests.push({headers:req.headers,body});
 const data=String(body?.tx?.data??body?.tx?.input??'');const name=overrides.get(data)??byData(data)??'normal';const spec=(S[name]??S.normal)(h);
 if(spec.kind==='hang')return;// never answers; the Snap must time out
 if(spec.kind==='500'){res.writeHead(500,cors);return res.end('{}');}
 if(spec.kind==='big'){res.writeHead(200,cors);return res.end('"'+'x'.repeat(3*1024*1024)+'"');}
 const n=poa.normalizeSnapTx(body.tx,body.chainId,{local:true});
 if(!n.ok){res.writeHead(422,cors);return res.end(JSON.stringify({code:n.code}));}
 const expected=spec.otherTx?poa.normalizeSnapTx({...body.tx,data:'0xdeadbeef'},body.chainId,{local:true}).expected:n.expected;
 if(spec.delayMs)await new Promise(r=>setTimeout(r,spec.delayMs));
 res.writeHead(200,cors);res.end(JSON.stringify(h.buildPreview(expected,spec,Date.now())));
});});
server.listen(port,'127.0.0.1',()=>console.log('ready'));
