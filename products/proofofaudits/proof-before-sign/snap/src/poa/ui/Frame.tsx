/** FrameInspector page and the separate internal source analysis page. */
import { Box, Divider, Heading, Text } from '@metamask/snaps-sdk/jsx';
import type { DisplayFrame } from '../presentation';
import { frameDetail, sourceRegions } from '../inspector';
import { FINDING_STATE } from '../proofs';
import { clean } from '../text';
import { caption, line, navButton, type El } from './common';

export function frameScreen(f: DisplayFrame, fixture: boolean): El {
  const regions = sourceRegions(f);
  return (
    <Box>
      {caption(fixture)}
      <Heading>{`Frame ${f.ordinal}`}</Heading>
      {frameDetail(f).map((r) => line(r.label, r.value, r.copy))}
      {f.findings.length ? (
        <Box>
          <Text fontWeight="bold">Findings (separate from scope)</Text>
          {f.findings.slice(0, 16).map((x) => (
            <Text>{`${x.severity.toUpperCase()} ${clean(x.findingId, 64)}: ${FINDING_STATE[x.state]}`}</Text>
          ))}
        </Box>
      ) : null}
      <Text size="sm">{regions.length ? `Internal source analysis: ${regions.length} region(s), separate from the EVM call tree` : 'Internal source analysis: none reported'}</Text>
      <Divider />
      {regions.length ? navButton(`poa8:source:${f.index}`, 'Internal source analysis') : null}
      {navButton(`poa8:proofs:${f.index}`, 'Evidence for this frame')}
      {navButton('poa8:tree', 'Back to call tree')}
      {navButton('poa8:summary', 'Back to summary')}
    </Box>
  );
}
export function sourceScreen(f: DisplayFrame, fixture: boolean): El {
  return (
    <Box>
      {caption(fixture)}
      <Heading>{`Internal source analysis · frame ${f.ordinal}`}</Heading>
      <Text size="sm">These regions come from source maps and static analysis. They are not EVM frames and are not counted as executed calls.</Text>
      {sourceRegions(f).map((r) => line(r.label, `${r.functionId} · ${r.proofRefs} proof ref(s)`))}
      {navButton(`poa8:frame:${f.index}`, 'Back to frame')}
    </Box>
  );
}
