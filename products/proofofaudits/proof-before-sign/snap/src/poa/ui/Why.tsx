/** Why-result page: gate and reason codes as short prose. */
import { Box, Divider, Heading, Text } from '@metamask/snaps-sdk/jsx';
import type { SafePreviewDisplay } from '../presentation';
import { gateText, reasonText } from '../reasons';
import { clean } from '../text';
import { caption, disclaimer, navButton, type El } from './common';

export function whyScreen(d: SafePreviewDisplay, fixture: boolean): El {
  return (
    <Box>
      {caption(fixture)}
      <Heading>{`Why: ${d.aggregateLabel}`}</Heading>
      {d.failures.length ? d.failures.map((c) => <Text>{gateText(c)}</Text>) : <Text>All integrity checks passed for this preview.</Text>}
      {d.aggregateReasons.map((c) => (
        <Text>{clean(reasonText(c), 200)}</Text>
      ))}
      {d.previewReasons.slice(0, 16).map((c) => (
        <Text size="sm">{clean(`Simulation: ${reasonText(c)}`, 200)}</Text>
      ))}
      <Text size="sm">Coverage labels come from the POA evidence policy. Review evidence available at stated scope means each observed frame has some valid scope; it is not a function-level attestation for every frame and not a security guarantee.</Text>
      <Text size="sm">Preview service response · not signed. Its integrity rests on TLS and the checks above.</Text>
      {d.aggregate === 'no_evidence_found' ? <Text size="sm">No applicable POA evidence does not mean no review ever existed.</Text> : null}
      <Text size="sm">Findings are listed separately from scope. A reviewed function can still have an open finding.</Text>
      <Divider />
      {navButton('poa8:summary', 'Back to summary')}
      {disclaimer()}
    </Box>
  );
}
