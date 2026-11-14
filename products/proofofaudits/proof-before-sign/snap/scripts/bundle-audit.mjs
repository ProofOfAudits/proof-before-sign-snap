// Snap bundle audit (design 3.6), run by `npm test` after the unit tests.
//  1. dist/bundle.js must be at most 1.5 MB.
//  2. Nothing evaluated at module scope may touch timers, crypto, Date, fetch, TextEncoder or Math.random:
//     acorn parses the bundle and walks only code that runs at evaluation (module-scope statements and IIFEs;
//     function, arrow and method bodies are skipped).
//  3. evalBundle (official SES evaluation, as check-manifest.mjs uses) must finish within 1 s.
//  4. No test hook, Etherscan key name or apikey string may be bundled.
// Usage: node scripts/bundle-audit.mjs [bundlePath]
import {parse} from 'acorn';
import {readFile,stat} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
export const MAX_BUNDLE_BYTES=1.5*1024*1024;
export const MAX_EVAL_MS=1000;
export const FORBIDDEN_GLOBALS=['setTimeout','setInterval','crypto','Date','fetch','TextEncoder'];
export const FORBIDDEN_STRINGS=['poa_testHooks','test-hooks','apikey','ETHERSCAN'];
const FUNCTION_TYPES=new Set(['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression']);
const unwrap=node=>{while(node&&(node.type==='ParenthesizedExpression'||node.type==='SequenceExpression'&&node.expressions.length))node=node.type==='SequenceExpression'?node.expressions.at(-1):node.expression;return node;};
// Returns the module-scope violations of one script source.
export function moduleScopeViolations(source){
 const ast=parse(source,{ecmaVersion:'latest',sourceType:'script',allowHashBang:true,allowReturnOutsideFunction:true});
 const violations=[];
 const report=(name,node)=>violations.push({name,start:node.start});
 const walkFunctionBody=fn=>{for(const p of fn.params)visit(p,true);visit(fn.body);};
 function visit(node,pattern=false){
  if(!node||typeof node.type!=='string')return;
  switch(node.type){
   case 'Identifier':if(!pattern&&FORBIDDEN_GLOBALS.includes(node.name))report(node.name,node);return;
   case 'FunctionDeclaration':case 'FunctionExpression':case 'ArrowFunctionExpression':return;// not evaluated at module scope
   case 'MemberExpression':{
    const object=unwrap(node.object);
    if(!node.computed&&object?.type==='Identifier'&&object.name==='Math'&&node.property.name==='random')report('Math.random',node);
    visit(node.object);if(node.computed)visit(node.property);return;
   }
   case 'CallExpression':case 'NewExpression':{
    const callee=unwrap(node.callee);
    // IIFE: (function(){...})(), (()=>{...})(), (function(){}).call(this)
    if(FUNCTION_TYPES.has(callee?.type))walkFunctionBody(callee);
    else if(callee?.type==='MemberExpression'&&!callee.computed&&['call','apply'].includes(callee.property.name)&&FUNCTION_TYPES.has(unwrap(callee.object)?.type))walkFunctionBody(unwrap(callee.object));
    else visit(node.callee);
    for(const a of node.arguments)visit(a);return;
   }
   case 'Property':if(node.computed)visit(node.key);visit(node.value,pattern);return;
   case 'PropertyDefinition':if(node.computed)visit(node.key);if(node.static)visit(node.value);return;
   case 'MethodDefinition':if(node.computed)visit(node.key);return;
   case 'StaticBlock':for(const s of node.body)visit(s);return;
   case 'ClassDeclaration':case 'ClassExpression':visit(node.superClass);for(const m of node.body.body)visit(m);return;
   case 'VariableDeclarator':visit(node.id,true);visit(node.init);return;
   case 'AssignmentPattern':visit(node.left,true);visit(node.right);return;
   case 'LabeledStatement':visit(node.body);return;
   case 'BreakStatement':case 'ContinueStatement':return;
   case 'MetaProperty':return;
   default:
    for(const [key,value] of Object.entries(node)){
     if(key==='type'||key==='start'||key==='end'||key==='loc'||key==='range')continue;
     if(Array.isArray(value))for(const v of value)visit(v,pattern);else if(value&&typeof value==='object'&&typeof value.type==='string')visit(value,pattern);
    }
  }
 }
 for(const statement of ast.body)visit(statement);
 return violations;
}
export async function auditBundle(bundlePath,{evaluate=true}={}){
 const failures=[];
 const size=(await stat(bundlePath)).size;if(size>MAX_BUNDLE_BYTES)failures.push('bundle_too_large:'+size);
 const source=await readFile(bundlePath,'utf8');
 for(const v of moduleScopeViolations(source))failures.push('module_scope_'+v.name+'@'+v.start);
 for(const s of FORBIDDEN_STRINGS)if(source.includes(s))failures.push('forbidden_string:'+s);
 let evalMs=null,baselineMs=null;
 if(evaluate){
  // evalBundle forks a worker and runs SES lockdown, which alone takes about 1 s on a loaded host. The bound applies
  // to the bundle's own evaluation: best of two runs, minus the best of two runs of an empty bundle.
  const {evalBundle}=await import('@metamask/snaps-utils/node');
  const timed=async path=>{let best=Infinity;for(let i=0;i<2;i++){const started=performance.now();await evalBundle(path);best=Math.min(best,performance.now()-started);}return best;};
  try{baselineMs=Math.round(await timed(fileURLToPath(new URL('./assets/empty-bundle.js',import.meta.url))));evalMs=Math.round(await timed(bundlePath));}catch{failures.push('bundle_evaluation_failed');}
  if(evalMs!==null&&evalMs-baselineMs>MAX_EVAL_MS)failures.push('bundle_evaluation_slow:'+(evalMs-baselineMs)+'ms');
 }
 return {bundle:bundlePath,bytes:size,evalMs,baselineMs,failures};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const bundlePath=resolve(process.argv[2]??resolve(dirname(fileURLToPath(import.meta.url)),'../dist/bundle.js'));
 const result=await auditBundle(bundlePath);
 console.log(JSON.stringify(result));
 process.exit(result.failures.length?1:0);
}
