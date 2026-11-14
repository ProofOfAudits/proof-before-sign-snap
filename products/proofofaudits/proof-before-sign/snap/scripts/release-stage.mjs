// Release staging shared by prepare-release.mjs and test/prepare-release.test.mjs: copy the Snap source into a clean
// tree, write the release package.json under the published name, and build there so the manifest's packageName
// and shasum are computed after the rename.
import {mkdtemp,mkdir,cp,symlink,readFile,writeFile,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
// The published 0.7.0 name. Releasing under any other name would publish a different Snap.
export const RELEASE_PACKAGE_NAME='@proofofaudits/proof-before-sign-snap';
export function releasePackageName(env){if(env.POA_SNAP_PACKAGE_NAME!==RELEASE_PACKAGE_NAME)throw Error('release_package_name_required');return RELEASE_PACKAGE_NAME;}
export function runIn(cwd){return (command,args,env=process.env,dir=cwd,timeout=60000)=>{const result=spawnSync(command,args,{cwd:dir,env,encoding:'utf8',timeout});if(result.status!==0)throw Error('Release preparation failed: '+command+' '+args.join(' ')+'\n'+(result.stderr??'').slice(-2000));return result.stdout;};}
export async function stageReleaseBuild({snap,proof,packageName,license,trust,env=process.env}){
 const stage=await mkdtemp(resolve(tmpdir(),'poa-snap-release-'));
 const destination=resolve(stage,'products/proofofaudits/proof-before-sign/snap');
 await mkdir(destination,{recursive:true});
 for(const folder of ['src','scripts'])await cp(resolve(snap,folder),resolve(destination,folder),{recursive:true});
 await cp(resolve(proof,'web'),resolve(destination,'../web'),{recursive:true});
 await copyFile(resolve(snap,'tsconfig.json'),resolve(destination,'tsconfig.json'));
 await copyFile(resolve(snap,'development-trust.json'),resolve(destination,'development-trust.json'));
 await symlink(resolve(snap,'node_modules'),resolve(destination,'node_modules'),'dir');
 await mkdir(resolve(stage,'products/proofofaudits/frontend/public/logos'),{recursive:true});
 await copyFile(resolve(proof,'../frontend/public/logos/proofofaudits-mark.svg'),resolve(stage,'products/proofofaudits/frontend/public/logos/proofofaudits-mark.svg'));
 const original=JSON.parse(await readFile(resolve(snap,'package.json'),'utf8'));
 if(!/^@[a-z0-9-]+\/[a-z0-9-]+$/.test(packageName))throw Error('Invalid Snap package name');
 const pkg={name:packageName,version:original.version,description:original.description,...(license?{license}:{}),main:'dist/bundle.js',private:false,repository:{type:'git',url:'https://github.com/ProofOfAudits/proof-before-sign-snap.git'},files:['dist/bundle.js','snap.manifest.json','images/icon.svg','README.md'],publishConfig:{access:'public'}};
 await writeFile(resolve(destination,'package.json'),JSON.stringify(pkg,null,2)+'\n');
 const readme='# Proof Before Sign\n\nTransaction-specific security-review evidence inside MetaMask. Review evidence does not guarantee security. Missing evidence stays unknown. The proposed transaction is sent to the POA evidence service; recovery phrases and private keys are never requested.\n\nThis package is a release candidate. Publishing alone does not establish MetaMask allowlisting or mainnet wallet acceptance.\n';
 await writeFile(resolve(destination,'README.md'),readme);
 const run=runIn(destination);
 run(process.execPath,['scripts/build.mjs'],{...env,...(trust?{POA_RUNTIME_TRUST_FILE:trust}:{})});
 const manifest=JSON.parse(await readFile(resolve(destination,'snap.manifest.json'),'utf8'));
 if(manifest.version!==pkg.version||manifest.source.location.npm.packageName!==pkg.name||!manifest.source.shasum)throw Error('Release manifest mismatch');
 const bundle=await readFile(resolve(destination,'dist/bundle.js'),'utf8');
 return {stage,destination,original,pkg,readme,manifest,bundle,run};
}
