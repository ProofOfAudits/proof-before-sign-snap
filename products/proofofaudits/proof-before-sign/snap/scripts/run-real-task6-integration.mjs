// T8-084 opt-in runner: Task 8 against the REAL Task 6 preview HTTP route on a disposable local Anvil chain.
// Usage: node scripts/run-real-task6-integration.mjs [--no-snaps-jest]
// Env: POA_TASK8_TASK6_BACKEND (default: the _task6-int-scratch worktree's products/proofofaudits/backend, detached at
// codex/poa-task6-continuation 40e58a89, dependencies installed). Needs ~/.foundry/bin/anvil (or TASK6_ANVIL_BINARY).
// Steps: generate a random per-run dev token (memory/env only) -> start scripts/real-task6/task6-server.ts with the
// backend's tsx (Task 6 localAnvil fixture + unmodified txPreviewRoutes) -> node --test test-real-task6 -> optionally
// build the Snap with POA_TASK8_PREVIEW=1 and run snaps-jest twice (through a test-only token-adding loopback proxy,
// and direct) -> rebuild the default bundle -> stop the proxy and the server process group (server stops Anvil).
// Writes nothing in the Task 6 backend. Exit code is non-zero if any step fails.
import {spawn} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {existsSync} from 'node:fs';
import http from 'node:http';
import {homedir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const snapDir=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const backend=resolve(process.env.POA_TASK8_TASK6_BACKEND??join(snapDir,'../../../../../_task6-int-scratch/products/proofofaudits/backend'));
const snapsJest=!process.argv.includes('--no-snaps-jest');
const anvil=process.env.TASK6_ANVIL_BINARY??join(homedir(),'.foundry/bin/anvil');
const tsx=join(backend,'node_modules/.bin/tsx');
for(const [p,what] of [[join(backend,'src/txPreview/http/routes.ts'),'Task 6 backend'],[tsx,'Task 6 backend tsx'],[anvil,'anvil']])if(!existsSync(p)){console.error('missing '+what+': '+p);process.exit(2);}
const token=randomBytes(32).toString('hex');
const results=[];
let server,proxy;
function stopServer(){
 return new Promise(res=>{
  if(!server||server.exitCode!==null||server.signalCode!==null)return res();
  const t=setTimeout(()=>{try{process.kill(-server.pid,'SIGKILL');}catch{/* gone */}res();},8000);
  server.once('exit',()=>{clearTimeout(t);setTimeout(()=>{try{process.kill(-server.pid,'SIGKILL');}catch{/* group gone */}res();},500);});
  try{process.kill(-server.pid,'SIGTERM');}catch{clearTimeout(t);res();}
 });
}
async function cleanup(){if(proxy)await new Promise(r=>proxy.close(()=>r()));await stopServer();}
process.once('SIGINT',()=>void cleanup().then(()=>process.exit(130)));
function startServer(){
 return new Promise((res,rej)=>{
  server=spawn(tsx,[join(snapDir,'scripts/real-task6/task6-server.ts')],{cwd:backend,detached:true,stdio:['ignore','pipe','inherit'],env:{...process.env,T8_TASK6_BACKEND:backend,T8_TASK6_DEV_TOKEN:token,TASK6_ANVIL_BINARY:anvil}});
  const t=setTimeout(()=>rej(Error('Task 6 server start timeout')),90000);
  let buf='';
  server.stdout.on('data',d=>{buf+=d;const m=/T8_TASK6_READY (http:\/\/127\.0\.0\.1:\d+)/.exec(buf);if(m){clearTimeout(t);res(m[1]);}});
  server.once('exit',c=>{clearTimeout(t);rej(Error('Task 6 server exited '+c));});
 });
}
// Test-only loopback proxy for the built Snap: forwards to the real Task 6 server and adds the dev bearer token on
// /v1/ routes. Lives only in this runner process; the token is never in src/, dist/ or on disk.
function startProxy(target){
 return new Promise(res=>{
  proxy=http.createServer((req,resp)=>{
   const headers={...req.headers};delete headers.host;
   if(req.url.startsWith('/v1/'))headers.authorization='Bearer '+token;
   const up=http.request(target+req.url,{method:req.method,headers},u=>{resp.writeHead(u.statusCode,u.headers);u.pipe(resp);});
   up.on('error',()=>{resp.writeHead(502);resp.end();});req.pipe(up);
  });
  proxy.listen(0,'127.0.0.1',()=>res('http://127.0.0.1:'+proxy.address().port));
 });
}
// Async spawn: the proxy above runs in this process and must keep serving while a child step runs.
const sh=(name,cmd,args,env={})=>new Promise(res=>{const c=spawn(cmd,args,{cwd:snapDir,stdio:'inherit',env:{...process.env,...env}});
 c.once('error',()=>{results.push({name,status:-1});res(false);});c.once('exit',s=>{results.push({name,status:s});res(s===0);});});
let code=0;
try{
 const url=await startServer();
 console.log('Real Task 6 route at '+url+' (backend '+backend+')');
 const env={POA_TASK8_REAL_TASK6_URL:url,POA_TASK8_REAL_TASK6_TOKEN:token};
 await sh('node --test test-real-task6',process.execPath,['--test','--test-reporter=spec','test-real-task6/real-task6.test.mjs'],env);
 if(snapsJest){
  const jest=join(snapDir,'node_modules/.bin/jest');
  const p=await startProxy(url);
  if(await sh('build (preview -> proxy)',process.execPath,['scripts/build.mjs'],{POA_TASK8_PREVIEW:'1',POA_PREVIEW_URL:p}))
   await sh('snaps-jest proxy',jest,['--config','jest.real-task6.config.cjs'],{POA_T8_REAL_MODE:'proxy',POA_TASK8_REAL_TASK6_URL:url});
  if(await sh('build (preview -> direct)',process.execPath,['scripts/build.mjs'],{POA_TASK8_PREVIEW:'1',POA_PREVIEW_URL:url}))
   await sh('snaps-jest direct',jest,['--config','jest.real-task6.config.cjs'],{POA_T8_REAL_MODE:'direct',POA_TASK8_REAL_TASK6_URL:url});
 }
}catch(e){console.error(String(e&&e.message||e));code=1;}
finally{
 if(snapsJest)await sh('restore default build',process.execPath,['scripts/build.mjs']);
 await cleanup();
}
console.log('T8-084 real Task 6 integration steps: '+JSON.stringify(results));
if(code||results.some(r=>r.status!==0))process.exitCode=1;
