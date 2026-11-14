// Task 8 secret scan (decision D-17). No gitleaks/trufflehog is installed, so this scans the built bundle, the
// Task 8 source and the manifest for credential patterns. Public Ed25519 trust keys from trust/*.json and
// development-trust.json are ignored by exact match. Usage: node scripts/secret-scan.mjs [file|dir ...]
import {readFile,readdir,stat} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const snapDir=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export const PATTERNS=[
 ['quicknode',/quiknode\.pro|quicknode\.com\/[A-Za-z0-9]/i],
 ['mongodb_uri',/mongodb(\+srv)?:\/\/[^\s"'`]+/i],
 ['aws_access_key',/AKIA[0-9A-Z]{16}/],
 ['r2_endpoint',/[a-f0-9]{32}\.r2\.cloudflarestorage\.com/i],
 ['bearer_token',/Bearer\s+[A-Za-z0-9._~+/-]{16,}/],
 ['private_key_pem',/-----BEGIN [A-Z ]*PRIVATE KEY-----/],
 ['openai_style_key',/\bsk-[A-Za-z0-9]{20,}/],
 ['api_key_assignment',/\bapi[_-]?key\s*[:=]\s*["'`][^"'`]{8,}/i],
 ['apikey',/apikey/i],
 ['google_api_key',/AIza[0-9A-Za-z_-]{35}/],
 ['github_token',/gh[pousr]_[A-Za-z0-9]{36}/],
 ['slack_token',/xox[baprs]-[A-Za-z0-9-]{10,}/],
 ['hex_private_key_assignment',/(private|secret)[_-]?key\s*[:=]\s*["'`]?(0x)?[0-9a-f]{64}/i],
];
async function publicKeys(){const keys=new Set();for(const f of ['development-trust.json','trust/production-ethereum-v2.json','trust/production-ethereum-v2v3.json']){try{for(const k of JSON.parse(await readFile(resolve(snapDir,f),'utf8')).keys??[])keys.add(k.publicKeyHex);}catch{/* optional */}}return keys;}
async function files(p){const s=await stat(p);if(!s.isDirectory())return [p];const out=[];for(const e of await readdir(p))out.push(...await files(join(p,e)));return out;}
export async function scan(targets){
 const allow=await publicKeys();const findings=[];
 for(const t of targets)for(const f of await files(t)){let text=await readFile(f,'utf8');for(const k of allow)text=text.split(k).join('');
  for(const [id,re] of PATTERNS){const m=re.exec(text);if(m)findings.push({file:f,id,at:m.index});}}
 return findings;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const targets=process.argv.length>2?process.argv.slice(2).map(p=>resolve(p)):['dist/bundle.js','snap.manifest.json','src/poa'].map(p=>resolve(snapDir,p));
 const findings=await scan(targets);
 console.log(JSON.stringify({scanned:targets,patterns:PATTERNS.length,findings}));
 process.exit(findings.length?1:0);
}
