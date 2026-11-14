import {auditSummary} from './audit-summary.mjs';
// Contract facts for a proof without a released audit. Pure; reads ONLY fields of an already verified
// proof (components[].sourceStatus/source/authority, resolution, authority). Source verification is not an
// audit, and an upgrade controller is a fact about control, not a vulnerability. Missing facts stay null.
const lower=v=>typeof v==='string'?v.toLowerCase():'';
const isAddress=v=>typeof v==='string'&&/^0x[0-9a-fA-F]{40}$/.test(v);
const UPGRADEABLE=new Set(['ERC1967','BEACON','ERC1822','KNOWN_CUSTOM','DIAMOND','DIAMOND_SELECTOR','TRANSPARENT','UUPS']);
const PROXY_LABEL={ERC1967:'ERC-1967 proxy',BEACON:'beacon proxy',ERC1822:'UUPS (ERC-1822) proxy',ERC1167:'minimal clone (ERC-1167)',KNOWN_CUSTOM:'custom proxy',DIAMOND:'diamond proxy',DIAMOND_SELECTOR:'diamond proxy',DIRECT:'not a proxy',UNKNOWN:'proxy type not established'};
export function proxyLabel(kind){return Object.hasOwn(PROXY_LABEL,kind)?PROXY_LABEL[kind]:'proxy type not established';}
function sourceProvider(c){if(c?.sourceStatus!=='SOURCE_VERIFIED')return null;const s=lower(c.source);return s.includes('sourcify')?'sourcify':s.includes('etherscan')?'etherscan':'other';}
export const SOURCE_LABEL={sourcify:'Sourcify',etherscan:'Etherscan',other:'a public verifier'};
export function contractFacts(proof){
 const target=lower(proof?.target),list=Array.isArray(proof?.components)?proof.components:[];
 const atTarget=list.filter(c=>lower(c.context)===target&&c.codeHash);
 const implementationComponent=atTarget.find(c=>lower(c.address)!==target),targetComponent=atTarget.find(c=>lower(c.address)===target)??atTarget[0];
 // The implementation's source is what executes; fall back to the target code itself.
 const sourced=implementationComponent??targetComponent;
 const verified=sourced?sourceProvider(sourced):null;
 // Only a Sourcify match is a positive fact. UNKNOWN covers no match, a Sourcify timeout and Etherscan-only
 // verification (Etherscan is not consulted on this path), so it never becomes "not verified".
 const established=verified!==null;
 const resolution=proof?.resolution&&typeof proof.resolution==='object'?proof.resolution:null;
 // An unsupported pattern resolves to proxy UNKNOWN; the routing observation may still name the adapter it saw.
 const observed=resolution?.routingObservation&&typeof resolution.routingObservation==='object'?resolution.routingObservation:null;
 const kind=typeof resolution?.proxy==='string'&&resolution.proxy!=='UNKNOWN'?resolution.proxy:typeof observed?.adapter==='string'&&observed.adapter!=='UNKNOWN'?observed.adapter:typeof resolution?.proxy==='string'?resolution.proxy:null;
 const implementation=[resolution?.implementation,observed?.codeAddress,implementationComponent?.address].find(a=>isAddress(a)&&lower(a)!==target);
 const proxy=kind?{kind,label:proxyLabel(kind),implementation:implementation?lower(implementation):null,upgradeable:UPGRADEABLE.has(kind)}:null;
 const a=(targetComponent??implementationComponent)?.authority??proof?.authority;
 const controller=[a?.controller,a?.admin,a?.owner,resolution?.admin].find(isAddress);
 const capability=typeof a?.capability==='string'?a.capability:'unknown';
 // Only an ERC-1967 admin (capability 'upgrade') or a beacon owner proves upgrade power. A plain owner() does not.
 const canUpgrade=capability==='upgrade'||(capability==='owner'&&kind==='BEACON'&&isAddress(a?.controller));
 const upgrade=controller?{capability,canUpgrade,controller:lower(controller),controllerKind:a?.controllerKind==='WALLET'||a?.controllerKind==='CONTRACT'?a.controllerKind:null,
  safeThreshold:Number.isSafeInteger(a?.threshold)&&Array.isArray(a?.owners)?{threshold:a.threshold,owners:a.owners.length}:null,timelockSeconds:Number.isSafeInteger(a?.timelockSeconds)?a.timelockSeconds:null}:null;
 // Suppress the "No released audit" headline whenever a human audit component OR a firm auto-release covers the target.
 const hasReleasedAudit=auditSummary(proof).hasReleasedAudit;
 const parts=['No released audit'];
 if(!established)parts.push('source verification not established');
 else parts.push('source verified ('+SOURCE_LABEL[verified]+'), not audited');
 if(proxy?.upgradeable)parts.push('upgradeable '+proxy.label);
 else if(kind==='DIRECT')parts.push('not upgradeable by proxy');
 if(upgrade?.controllerKind==='WALLET')parts.push(upgrade.canUpgrade?'upgradeable by a single wallet':'owner is a single wallet');
 return {target,source:{verified,established},proxy,upgrade,hasReleasedAudit,headline:hasReleasedAudit?null:parts.join(' · ')};
}
