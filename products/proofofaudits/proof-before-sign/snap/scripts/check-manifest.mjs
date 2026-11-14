// Official MetaMask manifest validation and SES bundle evaluation (as used by mm-snap manifest/eval).
// Usage: node scripts/check-manifest.mjs [snapDirectory]. Read-only: never rewrites the manifest.
// handlerEndowments enables the CLI's unused-exports/unused-endowments validator (exported handler without its permission and vice versa).
import {checkManifest,evalBundle} from '@metamask/snaps-utils/node';
import {getSnapChecksum,VirtualFile} from '@metamask/snaps-utils';
import {isDeepStrictEqual} from 'node:util';
import {handlerEndowments} from '@metamask/snaps-rpc-methods';
import {readFile} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=resolve(process.argv[2]??resolve(dirname(fileURLToPath(import.meta.url)),'..'));
const manifestPath=resolve(dir,'snap.manifest.json'),bundlePath=resolve(dir,'dist/bundle.js');
const summary={directory:dir,errors:[],warnings:[],evaluation:'FAIL',exports:[],platformVersion:null,shasum:null};
try{const output=await evalBundle(bundlePath);summary.evaluation='PASS';summary.exports=output.exports;}
catch(error){summary.errors.push({id:'bundle-evaluation',message:String(error?.message??error),stderr:error?.output?.stderr?.slice(0,2000)});}
try{
 const {reports}=await checkManifest(manifestPath,{updateAndWriteManifest:false,exports:summary.exports,handlerEndowments});
 // Errors always fail; a warning without an automatic fix also fails the release check.
 for(const r of reports)(r.severity==='error'||typeof r.fix!=='function'?summary.errors:summary.warnings).push({id:r.id,severity:r.severity,message:r.message});
 const manifest=JSON.parse(await readFile(manifestPath,'utf8'));summary.platformVersion=manifest.platformVersion??null;summary.shasum=manifest.source?.shasum??null;
}catch(error){summary.errors.push({id:'check-manifest',message:String(error?.message??error)});}
// Release gates beyond the official validator: the exact permission object (0.8.0 set, unchanged in 0.9.0), package/manifest version equality,
// the shasum recomputed with snaps-utils getSnapChecksum, and no test hook or Etherscan key name in the bundle.
try{
 const manifestText=await readFile(manifestPath,'utf8'),manifest=JSON.parse(manifestText);
 const expected=JSON.parse(await readFile(new URL('./release-permissions.json',import.meta.url),'utf8'));
 if(!isDeepStrictEqual(manifest.initialPermissions,expected))summary.errors.push({id:'release-permissions',message:'initialPermissions must equal scripts/release-permissions.json exactly'});
 const pkg=JSON.parse(await readFile(resolve(dir,'package.json'),'utf8'));
 if(manifest.version!==pkg.version)summary.errors.push({id:'release-version',message:'manifest version '+manifest.version+' differs from package.json '+pkg.version});
 const iconPath=manifest.source?.location?.npm?.iconPath;
 const checksum=await getSnapChecksum({manifest:new VirtualFile({value:manifestText,result:manifest,path:'snap.manifest.json'}),sourceCode:new VirtualFile({value:await readFile(bundlePath),path:'dist/bundle.js'}),svgIcon:iconPath?new VirtualFile({value:await readFile(resolve(dir,iconPath)),path:iconPath}):undefined,auxiliaryFiles:[],localizationFiles:[]});
 summary.computedShasum=checksum;
 if(checksum!==manifest.source?.shasum)summary.errors.push({id:'release-shasum',message:'manifest shasum differs from getSnapChecksum'});
 const bundle=await readFile(bundlePath,'utf8');
 for(const forbidden of ['poa_testHooks','test-hooks','apikey','ETHERSCAN'])if(bundle.includes(forbidden))summary.errors.push({id:'release-bundle-content',message:'bundle contains '+forbidden});
}catch(error){summary.errors.push({id:'release-gates',message:String(error?.message??error)});}
console.log(JSON.stringify(summary,null,2));
process.exit(summary.errors.length===0&&summary.evaluation==='PASS'?0:1);
