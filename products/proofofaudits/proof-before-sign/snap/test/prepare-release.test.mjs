import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFile,rm} from 'node:fs/promises';import {resolve} from 'node:path';import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {getSnapChecksum,VirtualFile} from '@metamask/snaps-utils';
import {RELEASE_PACKAGE_NAME,releasePackageName,stageReleaseBuild} from '../scripts/release-stage.mjs';
const snap=fileURLToPath(new URL('..',import.meta.url)),proof=resolve(snap,'..');
test('the release name must be exactly the published package name',()=>{
 assert.equal(RELEASE_PACKAGE_NAME,'@proofofaudits/proof-before-sign-snap');
 for(const env of [{},{POA_SNAP_PACKAGE_NAME:'@poa/proof-before-sign-snap'},{POA_SNAP_PACKAGE_NAME:'@proofofaudits/proof-before-sign-snap '}])assert.throws(()=>releasePackageName(env),/release_package_name_required/);
 assert.equal(releasePackageName({POA_SNAP_PACKAGE_NAME:RELEASE_PACKAGE_NAME}),RELEASE_PACKAGE_NAME);
});
test('prepare-release refuses to stage anything without POA_SNAP_PACKAGE_NAME',()=>{
 const {POA_SNAP_PACKAGE_NAME:_omit,...env}=process.env;
 const r=spawnSync(process.execPath,['scripts/prepare-release.mjs'],{cwd:snap,encoding:'utf8',timeout:60000,env:{...env,POA_API_URL:'https://proofofaudits.com',POA_PASSPORT_URL:'https://proofofaudits.com',POA_RUNTIME_TRUST_FILE:resolve(snap,'trust/production-ethereum-v2v3.json')}});
 assert.notEqual(r.status,0);assert.match(r.stderr,/release_package_name_required/);
});
test('the staged release build carries the release name and a shasum recomputed after the rename',async()=>{
 const {POA_API_URL:_a,POA_PASSPORT_URL:_b,POA_RUNTIME_TRUST_FILE:_c,...env}=process.env;
 const staged=await stageReleaseBuild({snap,proof,packageName:RELEASE_PACKAGE_NAME,env});
 try{
  const pkg=JSON.parse(await readFile(resolve(staged.destination,'package.json'),'utf8'));
  assert.equal(staged.manifest.source.location.npm.packageName,RELEASE_PACKAGE_NAME);assert.equal(pkg.name,RELEASE_PACKAGE_NAME);assert.equal(staged.manifest.version,pkg.version);
  const text=await readFile(resolve(staged.destination,'snap.manifest.json'),'utf8');
  const checksum=await getSnapChecksum({manifest:new VirtualFile({value:text,result:JSON.parse(text),path:'snap.manifest.json'}),sourceCode:new VirtualFile({value:await readFile(resolve(staged.destination,'dist/bundle.js')),path:'dist/bundle.js'}),svgIcon:new VirtualFile({value:await readFile(resolve(staged.destination,'images/icon.svg')),path:'images/icon.svg'}),auxiliaryFiles:[],localizationFiles:[]});
  assert.equal(staged.manifest.source.shasum,checksum);
  const source=JSON.parse(await readFile(resolve(snap,'snap.manifest.json'),'utf8'));
  // Private source tree: its manifest carries the private name, so the rename must change the checksum.
  // Public source tree (github.com/ProofOfAudits/proof-before-sign-snap): the committed manifest is the release manifest.
  if(source.source.location.npm.packageName!==RELEASE_PACKAGE_NAME)assert.notEqual(staged.manifest.source.shasum,source.source.shasum,'the name is inside the checksummed manifest');
  else assert.equal(staged.manifest.source.location.npm.packageName,source.source.location.npm.packageName);
 }finally{await rm(staged.stage,{recursive:true,force:true});}
});
