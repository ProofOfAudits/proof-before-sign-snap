// Shared helpers for the Task 8 built-Snap suite (@metamask/snaps-jest simulated wallet, not real MetaMask).
const {spawn}=require('node:child_process');
const path=require('node:path');
const http=require('node:http');
const {code}=require('./scenarios.cjs');
let server;
async function startServer(){
 server=spawn(process.execPath,[path.join(__dirname,'preview-server.mjs')],{stdio:['ignore','pipe','inherit']});
 await new Promise((resolve,reject)=>{server.once('error',reject);server.once('exit',c=>reject(Error('preview server exited '+c)));server.stdout.on('data',d=>{if(String(d).includes('ready'))resolve();});});
}
function stopServer(){return new Promise(resolve=>{if(!server||server.exitCode!==null)return resolve();server.removeAllListeners('exit');server.once('exit',()=>resolve());server.kill('SIGTERM');});}
const call=(method,url,body)=>new Promise((resolve,reject)=>{const req=http.request('http://127.0.0.1:4101'+url,{method,headers:{'content-type':'application/json'}},res=>{let d='';res.on('data',x=>d+=x);res.on('end',()=>resolve(JSON.parse(d||'null')));});req.on('error',reject);req.end(body?JSON.stringify(body):undefined);});
const requests=()=>call('GET','/__requests');
const override=(data,scenario)=>call('POST','/__override',{data,scenario});
const text=ui=>JSON.stringify(ui.content);
// Collect Button names and Link hrefs from an interface tree.
function collect(node,type,prop,out=[]){if(!node||typeof node!=='object')return out;if(Array.isArray(node)){for(const n of node)collect(n,type,prop,out);return out;}if(node.type===type)out.push(node.props?.[prop]);collect(node.props?.children,type,prop,out);return out;}
const buttons=ui=>collect(ui.content,'Button','name');
const links=ui=>collect(ui.content,'Link','href');
const copyables=ui=>collect(ui.content,'Copyable','value');
const tx=(scenario,over={})=>({from:'0x'+'11'.repeat(20),to:'0x'+'22'.repeat(20),data:code(scenario),...over});
async function open(snap,scenario,over){const r=await snap.onTransaction(tx(scenario,over));return {r,ui:()=>r.getInterface()};}
async function click(handle,name){await handle.ui().clickElement(name);return handle.ui();}
module.exports={startServer,stopServer,requests,override,text,buttons,links,copyables,tx,open,click,code};
