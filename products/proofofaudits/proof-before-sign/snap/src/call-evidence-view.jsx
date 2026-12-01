import {Box,Heading,Row,Text} from '@metamask/snaps-sdk/jsx';
import {safeText} from './validate.mjs';
import {callEvidenceSummary,unavailableText} from '../../web/call-evidence-view.mjs';
// Summary of the signed per-call audit evidence (proof.callEvidence). Default colours only: neither status is a release.
const text=value=>safeText(value);
export function CallEvidenceSummary({model}){
 const s=callEvidenceSummary(model);
 if(!s.available)return <Box><Heading size="sm">Audit evidence by call</Heading>
  <Text>{text('Audit evidence by call is unavailable for this response. Treat every call as Not checked.')}</Text>
  <Text size="sm">{text(unavailableText(s.reason))}</Text></Box>;
 const c=s.counts;
 return <Box><Heading size="sm">Audit evidence by call</Heading>
  <Row label="Calls checked"><Text>{text(String(c.total))}</Text></Row>
  <Row label="Byte-for-byte match"><Text>{text(String(c.byteMatch))}</Text></Row>
  <Row label="In audit scope"><Text>{text(String(c.inScope))}</Text></Row>
  <Row label="No audit found"><Text>{text(String(c.noAudit))}</Text></Row>
  <Row label="Not checked"><Text>{text(String(c.notChecked))}</Text></Row>
  <Row label="Firms named across calls"><Text>{text(s.reviewers.join(', ')||'None named')}</Text></Row>
  <Text size="sm">{text('In audit scope means a public report names the file; the deployed code was not compared. Neither status is a Proof of Audits release (0 of 2 independent human reviewers).')}</Text>
  {!!s.excludedCount&&<Text size="sm">{text(s.excludedCount+' frames are precompiles or have no code and are not counted.')}</Text>}
  {!s.traceComplete&&<Text size="sm">{text('Some calls were not returned by the trace. They are Not checked.')}</Text>}
 </Box>;
}
