import {test} from 'node:test';import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {moduleScopeViolations,auditBundle,FORBIDDEN_STRINGS} from '../scripts/bundle-audit.mjs';
const path=p=>fileURLToPath(new URL(p,import.meta.url));
test('the bad-bundle fixture fails the module-scope scan',async()=>{
 const result=await auditBundle(path('./fixtures/bad-bundle.js'),{evaluate:false});
 assert.deepEqual(result.failures.map(f=>f.replace(/@[0-9]+$/,'')),['module_scope_Date','module_scope_Math.random','module_scope_setTimeout','module_scope_fetch']);
});
test('the built Snap bundle passes size, module-scope and forbidden-string checks',async()=>{
 const result=await auditBundle(path('../dist/bundle.js'),{evaluate:false});
 assert.deepEqual(result.failures,[]);assert.ok(result.bytes>0&&result.bytes<=1.5*1024*1024);
});
test('only code evaluated at module scope counts: function bodies are skipped, IIFEs and static class members are walked',()=>{
 const names=src=>moduleScopeViolations(src).map(v=>v.name);
 assert.deepEqual(names('function f(){setTimeout(()=>{},1);return Date.now();}const g=()=>fetch("x");class C{m(){return crypto;}x=Date.now();}'),[]);
 assert.deepEqual(names('(()=>{new TextEncoder();})();(function(){return setInterval;}).call(this);'),['TextEncoder','setInterval']);
 assert.deepEqual(names('class D{static at=Date.now();static{fetch("x");}}'),['Date','fetch']);
 assert.deepEqual(names('var o={fetch:1,Date:2};o.fetch;var {crypto:c=1}=o;'),[]);
 assert.deepEqual(names('var r=Math.random();var t=typeof setTimeout;'),['Math.random','setTimeout']);
});
test('test hooks, Etherscan key names and apikey strings are forbidden in a bundle',()=>{
 assert.deepEqual([...FORBIDDEN_STRINGS],['poa_testHooks','test-hooks','apikey','ETHERSCAN']);
});
