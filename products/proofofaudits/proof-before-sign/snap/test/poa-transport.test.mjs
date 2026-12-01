import {test,after} from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';
import {loadPoa} from './poa-load.mjs';
import {baseTx} from './poa-mock-fixtures.mjs';
// Real node:http server on an ephemeral port. Mode is chosen per request path prefix via a shared variable.
let mode='ok';const seen=[];
const server=http.createServer((req,res)=>{let body='';req.on('data',d=>body+=d);req.on('end',()=>{
 seen.push({method:req.method,url:req.url,headers:req.headers,body});
 const cors={'access-control-allow-origin':'null','content-type':'application/json'};
 if(mode==='hang')return;// never answers
 if(mode==='500'){res.writeHead(500,cors);return res.end('{}');}
 if(mode==='401'){res.writeHead(401,{'content-type':'application/json','cache-control':'no-store'});return res.end(JSON.stringify({error:{code:'AUTH_UNAUTHORIZED'}}));}
 if(mode==='big'){res.writeHead(200,cors);return res.end('"'+'x'.repeat(3*1024*1024)+'"');}
 if(mode==='badjson'){res.writeHead(200,cors);return res.end('{not json');}
 res.writeHead(200,cors);res.end(JSON.stringify({echo:true}));});});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
after(()=>{server.closeAllConnections();server.close();});
const wire=async()=>(await loadPoa()).normalizeSnapTx(baseTx(),'eip155:1',{local:false}).wire;
const send=async(over={})=>(await loadPoa()).requestPreview(await wire(),{previewUrl:url,deadlineMs:5000,maxBytes:2_097_152,...over});
test('T8-010 hanging server aborted within the 5 s budget, kind timeout',async()=>{
 mode='hang';const poa=await loadPoa(),w=await wire();const t=performance.now();const r=await poa.requestPreview(w,{previewUrl:url,deadlineMs:5000,maxBytes:2_097_152});const ms=performance.now()-t;
 assert.equal(r.kind,'timeout');assert.ok(ms>=4900&&ms<6500,'elapsed '+ms);
 const short=await send({deadlineMs:200});assert.equal(short.kind,'timeout');
});
test('T8-011 HTTP 500 maps to kind http; no retry made',async()=>{mode='500';const before=seen.length;const r=await send();assert.equal(r.kind,'http');assert.equal(r.status,500);assert.equal(seen.length-before,1);});
test('T8-012 request has no Authorization/cookie and credentials omit; server CORS null answer accepted',async()=>{
 mode='ok';const calls=[];const r=await send();assert.equal(r.kind,'ok');assert.deepEqual(r.body,{echo:true});
 const last=seen.at(-1);assert.equal(last.method,'POST');assert.equal(last.url,'/v1/previews/transactions');
 for(const h of ['authorization','cookie','x-api-key','apikey'])assert.equal(last.headers[h],undefined,h);
 assert.equal(last.headers['content-type'],'application/json');assert.deepEqual(JSON.parse(last.body).tx,baseTx());
 const spy=await send({fetchImpl:async(u,init)=>{calls.push(init);return {ok:true,status:200,headers:{get:()=>null},text:async()=>'{}'};}});
 assert.equal(spy.kind,'ok');assert.equal(calls[0].credentials,'omit');assert.deepEqual(Object.keys(calls[0].headers).sort(),['accept','content-type']);
});
test('T8-010 oversize and malformed bodies are bounded failures, never parsed as previews',async()=>{
 mode='big';assert.equal((await send()).kind,'too_large');mode='badjson';assert.equal((await send()).kind,'bad_json');
 const net=await send({previewUrl:'http://127.0.0.1:1'});assert.equal(net.kind,'network');
});
test('T8-084 Task 6 40e58a89 401 envelope {error:{code}} maps to kind http 401; the body is never read as a preview',async()=>{mode='401';const r=await send();assert.deepEqual(Object.keys(r).sort(),['elapsedMs','kind','status']);assert.equal(r.kind,'http');assert.equal(r.status,401);});
