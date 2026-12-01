// Checks that every file listed in SOURCE_MANIFEST.json (the exported release source) is present with the recorded
// SHA-256 and size. Files added later for tests and evidence are not part of the release source and are not listed.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const manifest=JSON.parse(await readFile(resolve(root,'SOURCE_MANIFEST.json'),'utf8'));
const failures=[];
for(const f of manifest.files){
  let bytes;try{bytes=await readFile(resolve(root,f.path));}catch{failures.push(`${f.path}: missing`);continue;}
  const sha256=createHash('sha256').update(bytes).digest('hex');
  if(sha256!==f.sha256||bytes.length!==f.bytes)failures.push(`${f.path}: sha256 ${sha256} (${bytes.length} bytes), recorded ${f.sha256} (${f.bytes} bytes)`);
}
if(failures.length){console.error(failures.join('\n'));process.exit(1);}
console.log(`release source ${manifest.version}: ${manifest.files.length} files match SOURCE_MANIFEST.json`);
