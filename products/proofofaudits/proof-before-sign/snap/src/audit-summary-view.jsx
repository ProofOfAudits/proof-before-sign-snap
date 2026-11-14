import {Box,Text,Row} from '@metamask/snaps-sdk/jsx';
import {safeText} from './validate.mjs';
import {releasedAuditRows} from '../../web/released-audit.mjs';
// Audit summary block (FR-S3) built by ../../web/audit-summary.mjs from signed proof fields only, rendered
// through the shared released-audit rows (../../web/released-audit.mjs), the same words as the signature panel.
const text=value=>safeText(value);
export function AuditSummary({summary}){
 if(!summary)return null;
 return <Box>
  {releasedAuditRows(summary).map(line=><Row label={line.label}><Text>{text(line.value)}</Text></Row>)}
  {(Array.isArray(summary.firmReported)?summary.firmReported:[]).map(line=><Text size="sm" color="muted">{text(line)}</Text>)}
 </Box>;
}
export function ChangedBadge({summary}){return summary?.changed?<Text fontWeight="bold" color="warning">CHANGED since the audited build</Text>:null;}
