import {Box,Heading,Text,Row} from '@metamask/snaps-sdk/jsx';
import {safeText} from './validate.mjs';
import {reasonText} from './reason-text.mjs';
// Panels that never carry a verdict: unknown contract, not checked (rejected / internal) and proof failure.
// Every failure path in onTransaction renders one of these or a notice from notice-view.jsx.
const text=value=>safeText(value);
const Header=()=><Text size="sm" color="muted">PROOF BEFORE SIGN</Text>;
export function UnknownContracts({facts}){
 if(!facts)return null;
 return <Box>
  <Heading size="sm">Unknown contract</Heading>
  {facts.reason&&!facts.contracts.length&&<Text>{text(reasonText(facts.reason))}</Text>}
  {facts.contracts.slice(0,8).map(c=><Box>
   <Text fontWeight="medium">{text(reasonText(c.reason))}</Text>
   <Text size="sm">{text('Contract '+c.context)}</Text>
   {c.implementation&&<Text size="sm">{text('Resolved implementation '+c.implementation)}</Text>}
   <Row label="Source verified"><Text>{text(c.sourceVerified)}</Text></Row>
  </Box>)}
  {facts.contracts.length>8&&<Text size="sm">{text('+'+(facts.contracts.length-8)+' more contracts without released review evidence')}</Text>}
  <Text size="sm">Source verified ≠ audited</Text>
 </Box>;
}
export function NotCheckedPanel({title,detail}){
 return <Box><Header/><Heading size="sm">{text(title)}</Heading>{detail&&<Text>{text(detail)}</Text>}<Text size="sm" color="muted">No verdict is shown. MetaMask signing continues normally.</Text></Box>;
}
export function ProofFailedPanel({code}){
 return <Box><Header/><Heading size="sm">Proof failed verification</Heading><Text>{text('POA proof could not be authenticated. Code: '+code)}</Text><Text size="sm" color="muted">No audit verdict is shown. Request a fresh check.</Text></Box>;
}
