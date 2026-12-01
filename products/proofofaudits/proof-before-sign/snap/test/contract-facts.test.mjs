import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {contractFacts} from '../../web/contract-facts.mjs';
import {readProofFixture} from './dev-runtime-signer.mjs';
// Three proofs without a released audit give three different headlines: a source-verified custom proxy (USDC, real
// production v3 proof), an ERC-1967 proxy with an upgrade controller (recorded Aave V3 borrow, controller added) and
// an unverified, non-proxy contract (MEV-bot-like: source UNKNOWN, DIRECT).
const clone=v=>JSON.parse(JSON.stringify(v));
const usdcEnvelope=JSON.parse(readFileSync(new URL('../../docs/release/0.7.0/evidence/launch/mainnet-launch-usdc-transfer.json',import.meta.url),'utf8'));
const usdc=JSON.parse(Buffer.from((usdcEnvelope.response?.body??usdcEnvelope.body??usdcEnvelope).runtimeProof.payload,'base64').toString()).proof;
const aave=readProofFixture('aave-v3-pool-borrow').proof;
test('USDC: source verified on Sourcify, custom proxy with its implementation, upgrade controller not established',()=>{
 const f=contractFacts(usdc);
 assert.equal(f.hasReleasedAudit,false);assert.equal(f.source.verified,'sourcify');
 assert.deepEqual(f.proxy,{kind:'KNOWN_CUSTOM',label:'custom proxy',implementation:'0x43506849d7c04f9138d1a2050bbf3a0c054402dd',upgradeable:true});
 assert.equal(f.upgrade,null);
 assert.equal(f.headline,'No released audit · source verified (Sourcify), not audited · upgradeable custom proxy');
});
// AC31 (unit): a firm auto-release for the target suppresses the "No released audit" headline, even with an unknown source.
test('a firm auto-release suppresses the No released audit headline',()=>{
 const f=contractFacts({...clone(usdc),firmReleases:[{releaseId:'r',firmId:'f',firmName:'ChainSecurity',reportTitle:'Aave V4 audit',reportUri:'https://example.invalid/a.pdf',auditedCommit:'c'.repeat(40),verifiedCommit:'c'.repeat(40),auditDate:'2026-03-23',contractAddress:usdc.target,codeAddress:'0x'+'8'.repeat(40),matchStatus:'MATCHES',reasonCode:null,upgradedSinceAudit:{value:false,observedBlock:null},findingsOpen:{critical:0,high:0,medium:0,low:0},releasedAt:'2026-10-20T10:00:00.000Z'}]});
 assert.equal(f.hasReleasedAudit,true);assert.equal(f.headline,null);
});
test('Aave pool with a Safe timelocked controller: ERC-1967 facts and the controller',()=>{
 const p=clone(aave);const c=p.components[0];c.authority={capability:'upgrade',controller:'0x'+'7'.repeat(40),controllerKind:'CONTRACT',owners:['0x'+'1'.repeat(40),'0x'+'2'.repeat(40),'0x'+'3'.repeat(40)],threshold:2,timelockSeconds:86400,notes:[]};
 const f=contractFacts(p);
 assert.equal(f.proxy.kind,'ERC1967');assert.equal(f.proxy.implementation,'0x728a138a4823392c2efa55e028d434f526fe03cf');
 assert.deepEqual(f.upgrade,{capability:'upgrade',canUpgrade:true,controller:'0x'+'7'.repeat(40),controllerKind:'CONTRACT',safeThreshold:{threshold:2,owners:3},timelockSeconds:86400});
 assert.equal(f.headline,'No released audit · source verified (Sourcify), not audited · upgradeable ERC-1967 proxy');
});
const direct=(sourceStatus,authority)=>{const p=clone(aave);p.resolution={implementation:p.target,proxy:'DIRECT',runtimeHash:'0x'+'1'.repeat(64)};
 p.components=p.components.filter(c=>c.context===p.target&&c.address===p.target).map(c=>({...c,sourceStatus,source:undefined,authority}));return p;};
test('DIRECT Ownable contract: the owner is not an upgrade controller; no Sourcify match is not "not verified"',()=>{
 const f=contractFacts(direct('UNKNOWN',{capability:'owner',controller:'0x'+'9'.repeat(40),owner:'0x'+'9'.repeat(40),controllerKind:'WALLET',notes:[]}));
 assert.equal(f.source.verified,null);assert.equal(f.source.established,false);assert.equal(f.proxy.upgradeable,false);
 assert.equal(f.upgrade.controllerKind,'WALLET');assert.equal(f.upgrade.capability,'owner');assert.equal(f.upgrade.canUpgrade,false);
 assert.equal(f.headline,'No released audit · source verification not established · not upgradeable by proxy · owner is a single wallet');
 assert.doesNotMatch(f.headline,/not verified|upgradeable by a single/);
});
test('UNKNOWN and LOCAL_SOURCE never yield a negative source fact',()=>{
 for(const status of ['UNKNOWN','LOCAL_SOURCE']){const f=contractFacts(direct(status,undefined));
  assert.equal(f.source.established,false);assert.equal(f.upgrade,null);
  assert.equal(f.headline,'No released audit · source verification not established · not upgradeable by proxy');}
});
test('ERC-1967 admin that is a wallet, and a beacon owner, are upgrade controllers',()=>{
 const p=clone(aave);p.components[0].authority={capability:'upgrade',controller:'0x'+'8'.repeat(40),controllerKind:'WALLET',notes:[]};
 const f=contractFacts(p);assert.equal(f.upgrade.canUpgrade,true);assert.match(f.headline,/upgradeable by a single wallet$/);
 const b=clone(aave);b.resolution={...b.resolution,proxy:'BEACON'};b.components[0].authority={capability:'owner',controller:'0x'+'6'.repeat(40),controllerKind:'CONTRACT',notes:[]};
 assert.equal(contractFacts(b).upgrade.canUpgrade,true);
 const o=clone(aave);o.components[0].authority={capability:'owner',controller:'0x'+'5'.repeat(40),owner:'0x'+'5'.repeat(40),controllerKind:'WALLET',notes:[]};
 const fo=contractFacts(o);assert.equal(fo.upgrade.canUpgrade,false);assert.match(fo.headline,/upgradeable ERC-1967 proxy · owner is a single wallet$/);
});
test('no component at the target: source verification is not established; a released audit clears the headline',()=>{
 assert.match(contractFacts({target:'0x'+'1'.repeat(40),components:[]}).headline,/source verification not established/);
 const p=clone(aave);p.components[0].audit={firmId:'f',firmName:'Firm',reportTitle:'Report',reportUri:'https://example.invalid/r',reportSha256:null,auditedCommit:'c'.repeat(40),auditDate:'2026-01-01'};
 const f=contractFacts(p);assert.equal(f.hasReleasedAudit,true);assert.equal(f.headline,null);
 assert.equal(contractFacts(null).headline,'No released audit · source verification not established');
});
