// Validates the published evidence files against their JSON Schemas, with no dependencies:
//   evidence/cases-v1.json                      against evidence/schema/poa-evidence-cases-v1.schema.json
//   the signed runtime payload of each frozen   against evidence/schema/poa-runtime-v1.schema.json
//   mainnet recording
// The validator implements the JSON Schema keywords these schemas use: type, const, enum, required, properties,
// additionalProperties, items, minItems, maxItems, minimum, minLength, pattern, anyOf and local $ref.
// `format` is an annotation here and is not asserted. Unknown keywords fail the run so nothing is silently skipped.
import {readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const json=async p=>JSON.parse(await readFile(resolve(root,p),'utf8'));
const KNOWN=new Set(['$schema','$id','$defs','title','description','type','const','enum','required','properties','additionalProperties','items','minItems','maxItems','minimum','minLength','pattern','anyOf','$ref','format']);
const typeOf=v=>v===null?'null':Array.isArray(v)?'array':Number.isInteger(v)?'integer':typeof v;
const typeMatches=(v,t)=>t==='number'?typeof v==='number':t==='integer'?Number.isInteger(v):typeOf(v)===t;

function validate(schema,value,rootSchema,path,errors){
  for(const key of Object.keys(schema))if(!KNOWN.has(key))throw Error(`unsupported schema keyword ${key} at ${path}`);
  if(schema.$ref){const name=schema.$ref.replace(/^#\/\$defs\//,'');const target=rootSchema.$defs?.[name];if(!target)throw Error('unresolved $ref '+schema.$ref);validate(target,value,rootSchema,path,errors);}
  if(schema.anyOf){const ok=schema.anyOf.some(s=>{const e=[];validate(s,value,rootSchema,path,e);return e.length===0;});if(!ok)errors.push(`${path}: matches no anyOf branch`);}
  if(schema.type){const types=[].concat(schema.type);if(!types.some(t=>typeMatches(value,t))){errors.push(`${path}: expected ${types.join('|')}, got ${typeOf(value)}`);return;}}
  if('const' in schema&&JSON.stringify(value)!==JSON.stringify(schema.const))errors.push(`${path}: expected ${JSON.stringify(schema.const)}`);
  if(schema.enum&&!schema.enum.some(e=>JSON.stringify(e)===JSON.stringify(value)))errors.push(`${path}: ${JSON.stringify(value)} not in enum`);
  if(typeof value==='string'){if(schema.pattern&&!new RegExp(schema.pattern,'u').test(value))errors.push(`${path}: does not match ${schema.pattern}`);if(schema.minLength!==undefined&&value.length<schema.minLength)errors.push(`${path}: shorter than ${schema.minLength}`);}
  if(typeof value==='number'&&schema.minimum!==undefined&&value<schema.minimum)errors.push(`${path}: below ${schema.minimum}`);
  if(Array.isArray(value)){
    if(schema.minItems!==undefined&&value.length<schema.minItems)errors.push(`${path}: fewer than ${schema.minItems} items`);
    if(schema.maxItems!==undefined&&value.length>schema.maxItems)errors.push(`${path}: more than ${schema.maxItems} items`);
    if(schema.items)value.forEach((v,i)=>validate(schema.items,v,rootSchema,`${path}[${i}]`,errors));
  }
  if(typeOf(value)==='object'){
    for(const key of schema.required??[])if(!Object.hasOwn(value,key))errors.push(`${path}: missing ${key}`);
    for(const [key,v] of Object.entries(value)){
      if(schema.properties&&Object.hasOwn(schema.properties,key))validate(schema.properties[key],v,rootSchema,`${path}.${key}`,errors);
      else if(schema.additionalProperties===false)errors.push(`${path}: unexpected property ${key}`);
      else if(typeOf(schema.additionalProperties)==='object')validate(schema.additionalProperties,v,rootSchema,`${path}.${key}`,errors);
    }
  }
}
const check=(schema,value,label)=>{const errors=[];validate(schema,value,schema,'$',errors);console.log(`${errors.length?'FAIL':'ok  '} ${label}`);for(const e of errors.slice(0,20))console.log('     '+e);return errors.length;};

let failures=0;
failures+=check(await json('evidence/schema/poa-evidence-cases-v1.schema.json'),await json('evidence/cases-v1.json'),'evidence/cases-v1.json');
const runtime=await json('evidence/schema/poa-runtime-v1.schema.json'),frozen=await json('evidence/frozen-mainnet-set-v1.json');
for(const r of frozen.recordings){
  const record=await json(r.file);
  failures+=check(runtime,JSON.parse(Buffer.from(record.body.runtimeProof.content,'base64').toString('utf8')),`signed runtime payload of ${r.id}`);
}
if(failures){console.error(`${failures} schema error(s)`);process.exit(1);}
