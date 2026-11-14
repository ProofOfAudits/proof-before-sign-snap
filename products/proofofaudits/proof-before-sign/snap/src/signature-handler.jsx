import {Box,Heading,Text,Row} from '@metamask/snaps-sdk/jsx';
import {safeText} from './validate.mjs';
import {fetchWithDeadline} from './fetch-deadline.mjs';
import {fetchFailureText} from './reason-text.mjs';
import {statusAuditRows} from '../../web/released-audit.mjs';
import {proxyLabel} from '../../web/contract-facts.mjs';
import {chainLabel} from './chain-names.mjs';
import {RequestListing} from './contract-facts-view.jsx';
// Signature panels (onSignature) for a signatureModel() from signature-insight.mjs. Mainnet declarations that name
// contracts get an UNSIGNED status lookup, never a transaction proof or verdict. The request body is exactly
// {chainId:1,addresses}: no owner, amount, nonce, deadline, message or signature. Everything else renders offline.
const text=value=>safeText(value);
export const SIGNATURE_DEADLINE_MS=8000;
const isAddress=v=>typeof v==='string'&&/^0x[0-9a-fA-F]{40}$/.test(v);
export function statusAddresses(parsed){return [...new Set([parsed.spender,parsed.verifyingContract,...(parsed.tokens??[])].filter(isAddress).map(a=>a.toLowerCase()))].slice(0,10);}
// At most 5 addresses per contract-status request, so a cold Permit2 batch stays within the runtime's RPC budget.
export const STATUS_BATCH_SIZE=5;
export function statusBatches(addresses,size=STATUS_BATCH_SIZE){const out=[];for(let i=0;i<addresses.length;i+=size)out.push(addresses.slice(i,i+size));return out;}
function roles(parsed,address){const out=[];if(parsed.spender===address)out.push('spender');if((parsed.tokens??[]).includes(address))out.push('token');if(parsed.verifyingContract===address)out.push('verifying contract');return out.join(' · ')||'contract';}
const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const yesNo=v=>v===true?'yes':v===false?'no':'unknown';
// Untrusted, unsigned response: only well-formed fields for requested addresses are shown.
export function statusEntries(body,addresses){
 if(!plain(body)||body.schemaVersion!=='poa.contract-status/1'||body.signed!==false||!Array.isArray(body.contracts)||body.contracts.length>10)return null;
 const out=new Map();
 for(const c of body.contracts){if(!plain(c)||typeof c.address!=='string'||!addresses.includes(c.address.toLowerCase()))continue;out.set(c.address.toLowerCase(),c);}
 return out;
}
const PROVIDER={sourcify:'Sourcify',etherscan:'Etherscan'};
function sourceLine(v){if(!plain(v))return 'unknown';if(v.value===true)return 'Source verified'+(Object.hasOwn(PROVIDER,String(v.provider).toLowerCase())?' ('+PROVIDER[String(v.provider).toLowerCase()]+')':'')+', not audited';return v.value===false?'not verified':'unknown';}
function proxyLine(p){if(!plain(p)||typeof p.kind!=='string')return 'not established';const kind=p.kind==='UNRESOLVED'?'UNKNOWN':p.kind;return proxyLabel(kind)+(isAddress(p.implementation)?' · implementation '+p.implementation.toLowerCase():'');}
// failures: Map address -> failure text for addresses whose batch failed; the other entries still render.
const UNAVAILABLE='PoA unavailable — could not check';
// Offline lines of a model: bold alerts (heuristic hits), short notes (SIWE domain, message, Seaport offer items).
function ModelLines({model}){
 return <Box>
  {(model.alerts??[]).map(line=><Text fontWeight="bold" color="error">{text(line)}</Text>)}
  {(model.notes??[]).map(line=><Text size="sm">{text(line)}</Text>)}
 </Box>;
}
export function SignatureStatus({parsed,addresses,entries,failure,failures}){
 const spender=parsed.spender?entries?.get(String(parsed.spender).toLowerCase()):undefined;
 return <Box>
  <Text size="sm" color="muted">PROOF BEFORE SIGN</Text>
  <Heading size="sm">Status lookup, not a transaction proof</Heading>
  <Text>{text(parsed.title)}</Text>
  {parsed.unlimited&&<Text fontWeight="bold" color="error">Unlimited approval: the spender can move all of this token</Text>}
  {spender?.hasCode===false&&<Text fontWeight="bold" color="error">Spender is a wallet (EOA), not a contract</Text>}
  <ModelLines model={parsed}/>
  <Text size="sm">{text(parsed.warning)}</Text>
  {failure?<Box><Text fontWeight="bold">{UNAVAILABLE}</Text><Text size="sm">{text(failure)}</Text></Box>:addresses.map(address=>{const c=entries?.get(address),failed=failures?.get(address);return <Box>
   <Text fontWeight="medium">{text(roles(parsed,address)+' · '+address)}</Text>
   {failed?<Text size="sm">{text(UNAVAILABLE+' · '+failed)}</Text>:!c?<Text size="sm">Status not established</Text>:c.hasCode===false?<Text size="sm">No contract code at this address</Text>:<Box>
    {statusAuditRows(c).map(row=><Row label={row.label}><Text>{text(row.value)}</Text></Row>)}
    <Row label="Source verified"><Text>{text(yesNo(c.sourceVerified?.value)+' (source verified ≠ audited)')}</Text></Row>
    {c.sourceVerified?.value===true&&<Text size="sm">{text(sourceLine(c.sourceVerified))}</Text>}
    <Row label="Proxy"><Text>{text(proxyLine(c.proxy))}</Text></Row>
    {isAddress(c.proxy?.admin)&&<Row label="Upgrade admin"><Text>{text(c.proxy.admin.toLowerCase())}</Text></Row>}
    {!plain(c.latestReleasedAudit)&&<RequestListing address={address}/>}
   </Box>}
  </Box>;})}
  <Text size="sm" color="muted">Unsigned PoA lookup over HTTPS. It does not simulate this signature or establish what it authorizes.</Text>
 </Box>;
}
// MetaMask opens a confirmation modal for critical insights; a lookup failure keeps the model's severity.
const withSeverity=(severity,content)=>severity?{severity,content}:{content};
export async function signatureStatusPanel(parsed,apiUrl,severity='critical'){
 const addresses=statusAddresses(parsed),batches=statusBatches(addresses);
 const results=await Promise.all(batches.map(batch=>fetchWithDeadline(apiUrl+'/api/proof/contract-status',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chainId:1,addresses:batch})},SIGNATURE_DEADLINE_MS,{json:true})));
 const entries=new Map(),failures=new Map();
 results.forEach((result,i)=>{
  const batch=batches[i],found=result.ok?statusEntries(result.body,batch):null;
  const reason=!result.ok?fetchFailureText(result,SIGNATURE_DEADLINE_MS/1000):!found?'invalid response':null;
  if(reason){for(const a of batch)failures.set(a,reason);return;}
  for(const [a,c] of found)entries.set(a,c);
 });
 // Every batch failed: one failure panel, as before.
 if(failures.size===addresses.length)return withSeverity(severity,<SignatureStatus parsed={parsed} addresses={addresses} failure={failures.get(addresses[0])}/>);
 return withSeverity(severity,<SignatureStatus parsed={parsed} addresses={addresses} entries={entries} failures={failures}/>);
}
// Offline panel: no request. chainNote names a declared chain PoA does not check yet.
export function SignatureNotice({model}){
 const other=!!model.chainId&&model.chainId!=='1';
 return <Box>
  <Text size="sm" color="muted">PROOF BEFORE SIGN</Text>
  <Heading size="sm">{text(model.title)}</Heading>
  {model.unlimited&&<Text fontWeight="bold" color="error">Unlimited approval: the spender can move all of this token</Text>}
  <ModelLines model={model}/>
  {other&&<Box><Text fontWeight="bold">Chain not yet covered</Text><Text>{text('Chain '+model.chainId+' not yet covered: no status lookup was made.')}</Text><Row label="Network"><Text>{text(chainLabel(model.chainId))}</Text></Row></Box>}
  {model.rows.slice(0,24).map(row=><Row label={row.label}><Text>{text(row.value)}</Text></Row>)}
  <Text size="sm">{text(model.warning)}</Text>
  <Text size="sm" color="muted">No PoA request was made for this signature. PoA does not simulate signatures.</Text>
 </Box>;
}
// One panel for every signatureModel(): a mainnet status lookup when the model names contracts, otherwise offline.
export async function signaturePanel(model,apiUrl){
 if(model.lookup&&model.chainId==='1'&&statusAddresses(model).length)return signatureStatusPanel(model,apiUrl,model.severity);
 return withSeverity(model.severity,<SignatureNotice model={model}/>);
}
export function signatureInternalError(){
 return {severity:'critical',content:<Box><Text size="sm" color="muted">PROOF BEFORE SIGN</Text><Heading size="sm">Not checked: internal error</Heading><Text size="sm">No status is shown. Review the full wallet request before signing.</Text></Box>};
}
