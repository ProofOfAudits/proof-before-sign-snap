import {Box,Heading,Text,Row} from '@metamask/snaps-sdk/jsx';
import {safeText} from './validate.mjs';
import {chainLabel} from './chain-names.mjs';
import {ApprovalWarning} from './contract-facts-view.jsx';
// Notices that never carry a verdict: paused checks, chains not covered yet, contract deployment, PoA unavailable,
// and status notices for a signed UNKNOWN proof (plain transfer to a wallet, server busy). Every onTransaction and
// onSignature path that has no proof to show renders one of these (or a panel in unknown-view.jsx).
const text=value=>safeText(value);
const Header=()=><Text size="sm" color="muted">PROOF BEFORE SIGN</Text>;
export function PausedNotice(){
 return <Box><Header/><Heading size="sm">Checks paused</Heading><Text>Nothing was sent to PoA for this request.</Text><Text size="sm">Resume checks from the Proof Before Sign home page. MetaMask signing continues normally.</Text></Box>;
}
// chainId: decimal string (or null when the wallet sent a malformed id). approval: offline approvalInsight() result.
export function ChainNotCovered({chainId,approval=null}){
 return <Box><Header/><Heading size="sm">Chain not yet covered</Heading>
  <Row label="Network"><Text>{text(chainLabel(chainId))}</Text></Row>
  <Text>Proof Before Sign checks Ethereum mainnet in this version. No PoA request was made.</Text>
  <ApprovalWarning approval={approval} spender={null}/>
  {!!approval&&<Text size="sm">Approval warnings above are decoded on this device from the transaction data.</Text>}
 </Box>;
}
export function UnavailableNotice({detail}){
 return <Box><Header/><Heading size="sm">PoA unavailable — could not check</Heading>{!!detail&&<Text>{text(detail)}</Text>}<Text size="sm" color="muted">No verdict is shown. MetaMask signing continues normally.</Text></Box>;
}
export function DeploymentNotice(){
 return <Box><Header/><Heading size="sm">Contract deployment: not checked</Heading><Text>New contracts have no deployed review baseline to compare.</Text><Text size="sm">No PoA request was made.</Text></Box>;
}
const BUSY=['analysis_deadline_exceeded','rpc_capacity_unavailable','rpc_http_429'];
// Which status notice a verified, signed proof needs instead of the facts headline: 'EOA', 'BUSY' or null.
export function statusNoticeKind(proof){
 const reasons=Array.isArray(proof?.reasons)?proof.reasons:[],components=Array.isArray(proof?.components)?proof.components:null;
 if(reasons.includes('no_contract_code')&&components?.length===0)return 'EOA';
 if(reasons.some(r=>BUSY.includes(r)))return 'BUSY';
 return null;
}
export function StatusNotice({proof,kind=statusNoticeKind(proof)}){
 if(kind==='EOA')return <Box><Heading size="sm">Plain transfer to a wallet (EOA)</Heading><Text>The recipient has no contract code, so no contract runs and there is no audit to check.</Text><Text size="sm">Check the recipient address and amount in MetaMask before signing.</Text></Box>;
 if(kind==='BUSY')return <Box><Heading size="sm">PoA busy — check did not finish</Heading><Text>The PoA runtime did not finish this check within its time limit. No audit result is shown.</Text><Text size="sm">Close and reopen the confirmation to retry.</Text></Box>;
 return null;
}
