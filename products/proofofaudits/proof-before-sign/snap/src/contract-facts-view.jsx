import {Box,Text,Row,Link} from '@metamask/snaps-sdk/jsx';
import {safeText} from './validate.mjs';
import {SOURCE_LABEL} from '../../web/contract-facts.mjs';
// Contract facts, approval warnings and the audit-listing link for panels without a released audit.
// Facts come from the verified proof; the spender type comes from an UNSIGNED contract-status lookup.
const text=value=>safeText(value);
const short=a=>String(a??'').slice(0,8)+'…'+String(a??'').slice(-6);
function duration(seconds){if(seconds>=86400)return Math.round(seconds/86400)+' d';if(seconds>=3600)return Math.round(seconds/3600)+' h';return seconds+' s';}
// Result of the unsigned spender lookup: EOA, CONTRACT or UNCHECKED. Malformed or missing answers are UNCHECKED.
export function spenderStatus(result,spender){
 const body=result?.ok?result.body:null,address=String(spender??'').toLowerCase();
 if(!body||typeof body!=='object'||body.schemaVersion!=='poa.contract-status/1'||body.signed!==false||!Array.isArray(body.contracts))return {state:'UNCHECKED'};
 const entry=body.contracts.find(c=>c&&typeof c==='object'&&typeof c.address==='string'&&c.address.toLowerCase()===address);
 if(!entry||typeof entry.hasCode!=='boolean')return {state:'UNCHECKED'};
 return {state:entry.hasCode?'CONTRACT':'EOA'};
}
export function sourceLine(facts){
 // No Sourcify match (or a Sourcify timeout) is not a negative fact: Etherscan is not checked on this path.
 if(!facts?.source?.established||!facts.source.verified)return 'verification not established';
 return 'verified on '+SOURCE_LABEL[facts.source.verified]+' · source verified ≠ audited';
}
export function upgradeLine(upgrade){
 if(!upgrade)return 'not established';
 const who=upgrade.safeThreshold?'Safe '+upgrade.safeThreshold.threshold+'-of-'+upgrade.safeThreshold.owners:upgrade.controllerKind==='WALLET'?'wallet (EOA)':upgrade.controllerKind==='CONTRACT'?'contract':'type not established';
 return short(upgrade.controller)+' · '+who+(upgrade.timelockSeconds!=null?' · timelock '+duration(upgrade.timelockSeconds):'');
}
// "Can be upgraded by" names a controller only when the runtime proved upgrade power (ERC-1967 admin or beacon
// owner). A plain owner() is shown in its own "Owner" row.
export function upgradeRow(facts){
 if(facts?.upgrade?.canUpgrade)return upgradeLine(facts.upgrade);
 return facts?.proxy&&!facts.proxy.upgradeable?'no proxy upgrade path observed':'not established';
}
export function ContractFacts({facts}){
 if(!facts)return null;
 return <Box>
  <Row label="Source"><Text>{text(sourceLine(facts))}</Text></Row>
  <Row label="Proxy"><Text>{text(facts.proxy?facts.proxy.label+(facts.proxy.implementation?' · implementation '+short(facts.proxy.implementation):''):'not established')}</Text></Row>
  <Row label="Can be upgraded by"><Text>{text(upgradeRow(facts))}</Text></Row>
  {facts.upgrade&&!facts.upgrade.canUpgrade&&<Row label="Owner"><Text>{text(upgradeLine(facts.upgrade))}</Text></Row>}
 </Box>;
}
const VIA={SAFE:'Found inside a Safe (multisig) execTransaction',MULTICALL:'Found inside a multicall'};
// spender: the unsigned lookup result, or null when no lookup was made (chains PoA does not check yet).
export function ApprovalWarning({approval,spender}){
 if(!approval)return null;
 return <Box>
  {!!approval.delegatecall&&<Text fontWeight="bold" color="error">{text('Safe (multisig) executes a DELEGATECALL to '+approval.delegatecall)}</Text>}
  {Object.hasOwn(VIA,approval.via??'')&&!!approval.spender&&<Text fontWeight="bold">{VIA[approval.via]}</Text>}
  {approval.unlimited&&<Text fontWeight="bold" color="error">{approval.kind==='SET_APPROVAL_FOR_ALL'?'Approval for all: the spender can move every token of this collection':'Unlimited approval: the spender can move all of this token'}</Text>}
  {spender?.state==='EOA'&&<Text fontWeight="bold" color="error">Spender is a wallet (EOA), not a contract</Text>}
  {spender?.state==='UNCHECKED'&&<Text size="sm">Spender type not checked</Text>}
  {!!approval.spender&&<Text size="sm">{text('Spender '+approval.spender+(spender?(spender.state==='CONTRACT'?' · contract':'')+' · unsigned lookup':' · not looked up'))}</Text>}
 </Box>;
}
// The runtime decodes proof.interaction.market only for Morpho Blue calls (src/morpho-interaction.ts).
const hex32=v=>typeof v==='string'&&/^0x[0-9a-fA-F]{64}$/.test(v);
const isAddr=v=>typeof v==='string'&&/^0x[0-9a-fA-F]{40}$/.test(v);
// LLTV is an 18-decimal fraction; shown as a percentage with up to 2 decimals.
export function lltvPercent(lltv){
 if(typeof lltv!=='string'||!/^[0-9]{1,30}$/.test(lltv))return null;
 const bp=BigInt(lltv)*10000n/10n**18n;if(bp>10000n)return null;
 const whole=bp/100n,frac=bp%100n;return whole+(frac?'.'+String(frac).padStart(2,'0').replace(/0$/,''):'')+'%';
}
// Morpho Blue market line from the signed proof.interaction.market (pinned chain reads, not review evidence).
export function MorphoMarketLine({interaction}){
 const m=interaction?.market;
 if(!m||typeof m!=='object'||!hex32(m.marketId))return null;
 const lltv=lltvPercent(m.lltv);
 return <Box>
  <Text fontWeight="bold">{text('Morpho Blue · market '+m.marketId.slice(0,10)+'…'+m.marketId.slice(-6))}</Text>
  {typeof interaction.title==='string'&&<Text size="sm">{text(interaction.title)}</Text>}
  <Row label="LLTV"><Text>{text(lltv??'not established')}</Text></Row>
  {isAddr(m.loanToken)&&<Row label="Loan token"><Text>{text(short(m.loanToken.toLowerCase()))}</Text></Row>}
  {isAddr(m.collateralToken)&&<Row label="Collateral token"><Text>{text(short(m.collateralToken.toLowerCase()))}</Text></Row>}
  <Text size="sm">Market parameters are read from the chain, not audited.</Text>
 </Box>;
}
export function RequestListing({address}){
 if(!/^0x[0-9a-fA-F]{40}$/.test(String(address??'')))return null;
 return <Link href={POA_PASSPORT_URL+'/request-audit?chain=1&address='+String(address).toLowerCase()}>Request an audit listing →</Link>;
}
