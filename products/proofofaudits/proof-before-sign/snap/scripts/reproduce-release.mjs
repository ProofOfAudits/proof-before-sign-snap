// Rebuilds the npm release archive from this public source and compares it with the recorded release hashes.
// Usage (from the snap folder, after `npm ci`): node scripts/reproduce-release.mjs [release-hashes.json]
// Exit 0 only when the manifest shasum, bundle SHA-256 and archive SHA-256 all equal the recorded values.
// The archive is packed with the npm version recorded in release-hashes.json (`npm`), because gzip output can
// differ between npm versions even when every packed file is identical.
import {readFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {RELEASE_PACKAGE_NAME,stageReleaseBuild} from './release-stage.mjs';

const snap=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const proof=resolve(snap,'..');
const repoRoot=resolve(snap,'../../../..');
const expectedFile=resolve(process.argv[2]??resolve(repoRoot,'release-hashes.json'));
const expected=JSON.parse(await readFile(expectedFile,'utf8'));
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const {version}=JSON.parse(await readFile(resolve(snap,'package.json'),'utf8'));
if(expected.version!==version)throw Error(`release-hashes.json records ${expected.version}, source is ${version}`);

const {stage,destination,manifest,run}=await stageReleaseBuild({
  snap,proof,packageName:RELEASE_PACKAGE_NAME,license:expected.license,trust:resolve(repoRoot,'runtime-trust.json'),
  env:{...process.env,POA_API_URL:expected.apiOrigin,POA_PASSPORT_URL:expected.passportOrigin},
});
try{
  const npm=['--yes',`npm@${expected.npm}`,'pack','--ignore-scripts','--loglevel=error'];
  run('npx',npm,{...process.env,npm_config_cache:resolve(stage,'npm-cache')},destination,180000);
  const archive=await readFile(resolve(destination,`proofofaudits-proof-before-sign-snap-${version}.tgz`));
  const bundle=await readFile(resolve(destination,'dist/bundle.js'));
  const actual={manifestShasum:manifest.source.shasum,bundleSha256:sha256(bundle),archiveSha256:sha256(archive),archiveBytes:archive.length};
  const checks=Object.entries(actual).map(([key,value])=>({key,expected:expected[key],actual:value,ok:expected[key]===value}));
  console.log(JSON.stringify({version,npm:expected.npm,checks},null,2));
  if(checks.some(c=>!c.ok)){console.error('Release archive does not reproduce.');process.exitCode=1;}
}finally{await rm(stage,{recursive:true,force:true});}
