// Loads the Task 8 modules exactly as the Snap bundles them: esbuild bundles src/poa/index.ts (same JSX
// import source, @noble from this Snap's node_modules) to a temp ESM file, which is imported once per process.
import {build} from 'esbuild';
import {mkdtemp,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const snapDir=fileURLToPath(new URL('..',import.meta.url));
let loaded;
export function loadPoa(){
 return loaded??=(async()=>{
  const r=await build({entryPoints:['src/poa/index.ts'],absWorkingDir:snapDir,bundle:true,write:false,format:'esm',platform:'browser',target:'es2022',jsx:'automatic',jsxImportSource:'@metamask/snaps-sdk'});
  const dir=await mkdtemp(join(tmpdir(),'poa-task8-'));const file=join(dir,'poa.mjs');
  await writeFile(file,r.outputFiles[0].text);
  return import(pathToFileURL(file).href);
 })();
}
// A Task8Config for tests (local build semantics unless overridden).
export async function testConfig(over={}){
 const {DEFAULTS}=await loadPoa();
 return {enabled:true,previewUrl:'http://127.0.0.1:1',proofLinkHosts:[],local:false,snapVersion:'0.10.0',...DEFAULTS,mockProofMetadata:[],...over};
}
// JSX tree helpers. Elements are plain {type,props} objects.
export function walk(node,visit){
 if(node==null||typeof node==='boolean')return;
 if(Array.isArray(node)){for(const n of node)walk(n,visit);return;}
 if(typeof node==='string'){visit({type:'#text',text:node});return;}
 if(typeof node==='object'&&node.type){visit(node);walk(node.props?.children,visit);}
}
export function textOf(node){const out=[];walk(node,n=>{if(n.type==='#text')out.push(n.text);else if(n.type==='Row')out.push(n.props.label);else if(n.type==='Copyable')out.push(n.props.value);else if(n.type==='Banner')out.push(n.props.title);});return out.join(' | ');}
export function elements(node,type){const out=[];walk(node,n=>{if(n.type===type)out.push(n);});return out;}
export const buttonNames=node=>elements(node,'Button').map(b=>b.props.name);
export function buttonLabels(node){return elements(node,'Button').map(b=>textOf(b.props.children));}
