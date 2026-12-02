import {Box,Heading,Row,Text} from '@metamask/snaps-sdk/jsx';
import {safeText} from './validate.mjs';
import {callEvidenceSummary,unavailableText,SHOWN_ORDER,SHOWN_LABELS,SHOWN_COLORS,SHOWN_COUNT_KEY,LIBRARY_TAG} from '../../web/call-evidence-view.mjs';
// Summary of the signed per-call audit evidence (proof.callEvidence). Colours are Text tokens per status; none of them is a release.
const text=value=>safeText(value);
export function CallEvidenceSummary({model}){
 const s=callEvidenceSummary(model);
 if(!s.available)return <Box><Heading size="sm">Audit evidence by call</Heading>
  <Text>{text('Audit evidence by call is unavailable for this response. Treat every call as Not checked.')}</Text>
  <Text size="sm">{text(unavailableText(s.reason))}</Text></Box>;
 const c=s.counts,n=s.shownCounts;
 // A summary without shownCounts never falls back to the old labels.
 if(!n)return <Box><Heading size="sm">Audit evidence by call</Heading>
  <Row label="Calls checked"><Text>{text(String(c.total))}</Text></Row>
  <Text size="sm">{text('The per-call statuses are not available in this summary. Treat every call as Not checked.')}</Text></Box>;
 const shown=SHOWN_ORDER.filter(k=>['same-code','not-confirmed','earlier-version','no-report'].includes(k)||n[SHOWN_COUNT_KEY[k]]>0);
 return <Box><Heading size="sm">Audit evidence by call</Heading>
  <Row label="Calls checked"><Text>{text(String(c.total))}</Text></Row>
  {shown.map(k=><Row label={SHOWN_LABELS[k]}><Text color={SHOWN_COLORS[k]}>{text(String(n[SHOWN_COUNT_KEY[k]]))}</Text></Row>)}
  {n.library>0&&<Row label={LIBRARY_TAG}><Text>{text(String(n.library))}</Text></Row>}
  <Text>{text(n.sameCode+' of '+c.total+' calls audited, same code')}</Text>
  <Row label="Firms named across calls"><Text>{text(s.reviewers.join(', ')||'None named')}</Text></Row>
  <Text size="sm">{text('Only "Audited, same code" means a public report credits the file and the deployed file has the same code as the reviewed commit.')}</Text>
  <Text size="sm">{text('"Audit found, code not confirmed" means a report credits the file but we could not confirm the deployed code is the reviewed code. Each call\'s reason is in its row under Audit evidence by call.')}</Text>
  <Text size="sm">{text('None of these is a Proof of Audits release (0 of 2 independent human reviewers).')}</Text>
  {!!s.excludedCount&&<Text size="sm">{text(s.excludedCount+' frames are precompiles or have no code and are not counted.')}</Text>}
  {!s.traceComplete&&<Text size="sm">{text('Some calls were not returned by the trace. They are Not checked.')}</Text>}
 </Box>;
}
