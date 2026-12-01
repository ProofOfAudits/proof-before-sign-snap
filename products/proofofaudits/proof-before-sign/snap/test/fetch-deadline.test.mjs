import {test,mock} from 'node:test';import assert from 'node:assert/strict';
import {fetchWithDeadline,failureKind} from '../src/fetch-deadline.mjs';
const response=(status,body={})=>({ok:status>=200&&status<300,status,json:async()=>body});
async function withFetch(impl,run){const original=globalThis.fetch;globalThis.fetch=impl;try{return await run();}finally{globalThis.fetch=original;}}
test('times out at the deadline with fake timers and aborts the request',async()=>{
 mock.timers.enable({apis:['setTimeout']});
 try{
  let signal;const pending=withFetch((_url,init)=>{signal=init.signal;return new Promise(()=>{});},()=>{const p=fetchWithDeadline('https://poa.invalid/x',{method:'POST'},9000);mock.timers.tick(8999);return Promise.race([p,Promise.resolve('pending')]).then(first=>{assert.equal(first,'pending');mock.timers.tick(1);return p;});});
  assert.deepEqual(await pending,{ok:false,reason:'timeout'});assert.equal(signal.aborted,true);
 }finally{mock.timers.reset();}
});
test('network failures, thrown fetch and HTTP statuses resolve to reasons; it never throws',async()=>{
 assert.deepEqual(await withFetch(async()=>{throw TypeError('Failed to fetch');},()=>fetchWithDeadline('u',{},1000)),{ok:false,reason:'network'});
 assert.deepEqual(await withFetch(()=>{throw Error('sync');},()=>fetchWithDeadline('u',{},1000)),{ok:false,reason:'network'});
 assert.deepEqual(await withFetch(async()=>undefined,()=>fetchWithDeadline('u',{},1000)),{ok:false,reason:'network'});
 for(const status of [400,404,429,500,503]){const r=await withFetch(async()=>response(status),()=>fetchWithDeadline('u',{},1000));assert.deepEqual(r,{ok:false,reason:'http_'+status,status});assert.equal(failureKind(r),status<500?'rejected':'unavailable');}
 const ok=await withFetch(async()=>response(200,{a:1}),()=>fetchWithDeadline('u',{},1000,{json:true}));assert.equal(ok.ok,true);assert.deepEqual(ok.body,{a:1});assert.equal(failureKind(ok),null);
 const bad=await withFetch(async()=>({ok:true,status:200,json:async()=>{throw SyntaxError('bad json');}}),()=>fetchWithDeadline('u',{},1000,{json:true}));assert.deepEqual({ok:bad.ok,jsonError:bad.jsonError,body:bad.body},{ok:true,jsonError:true,body:undefined});
});
test('works when AbortController is not provided by the environment',async()=>{
 const original=globalThis.AbortController;globalThis.AbortController=undefined;
 try{
  let init;const r=await withFetch(async(_u,i)=>{init=i;return response(200);},()=>fetchWithDeadline('u',{method:'POST'},1000));
  assert.equal(r.ok,true);assert.equal(init.signal,undefined);
  mock.timers.enable({apis:['setTimeout']});
  try{const p=withFetch(()=>new Promise(()=>{}),()=>{const q=fetchWithDeadline('u',{},500);mock.timers.tick(500);return q;});assert.deepEqual(await p,{ok:false,reason:'timeout'});}finally{mock.timers.reset();}
 }finally{globalThis.AbortController=original;}
});
