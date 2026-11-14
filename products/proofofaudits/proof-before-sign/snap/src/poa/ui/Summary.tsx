/** VerdictSummary: the compact first screen. */
import { Banner, Box, Copyable, Divider, Heading, Text } from '@metamask/snaps-sdk/jsx';
import type { SafePreviewDisplay } from '../presentation';
import { caption, disclaimer, navButton, type El } from './common';
import { clean } from '../text';

export function countsLine(d: SafePreviewDisplay): string {
  const incomplete = !d.treeValid || d.failures.includes('TRACE_PARTIAL') || d.failures.includes('NO_TRUSTED_TRACE') || d.failures.includes('FRAME_COUNT_MISMATCH') || d.failures.includes('FRAME_LIMIT_EXCEEDED');
  if (!d.treeValid) return `Call tree failed integrity checks; observed ${d.observedCount}, complete coverage unknown`;
  if (incomplete) return `Call tree incomplete; observed ${d.observedCount}, complete coverage unknown`;
  const c = d.counts;
  const opt = (n: number, label: string): string => (n ? ` | ${n} ${label}` : '');
  const rest = opt(c.withoutApplicableEvidence, 'without applicable evidence') + opt(c.notEvaluated, 'not evaluated') + opt(c.nonSolidity, 'without Solidity code');
  return `${d.observedCount} observed EVM frames | ${c.withApplicableEvidence} with applicable evidence | ${c.unresolved} unresolved${rest}`;
}
export function topFunction(d: SafePreviewDisplay): string {
  const root = d.frames[0];
  if (!root) return 'No execution observed';
  if (root.functionKind === 'verified_abi') return `${root.functionLabel}   [verified ABI]`;
  // functionView sets these kinds only for Task 6 'source_entry_proven' (with a signature) and
  // 'verified_receive_or_fallback'; the label already names the proof basis.
  if (root.functionKind === 'proven_source_entry' || root.functionKind === 'receive_or_fallback') return root.functionLabel;
  return root.functionLabel.startsWith('Unknown selector') || root.functionLabel.startsWith('Candidate') ? root.functionLabel : 'Function identity unresolved';
}
/** "As of simulated block N · preview valid until T". Null without a simulated block number: no block is invented. */
export function validityLine(d: SafePreviewDisplay): string | null {
  if (!d.anchorNumber) return null;
  const until = d.expiresAtIso ? ` · preview valid until ${d.expiresAtIso}` : '';
  return `As of simulated block ${d.anchorNumber}${until}`;
}
export function summaryScreen(d: SafePreviewDisplay, fixture: boolean): El {
  const validity = validityLine(d);
  const outcome = d.outcome === 'revert' ? 'Simulation result: the transaction reverted' : d.outcome === 'success' ? 'Simulation result: the transaction succeeded' : 'Simulation result: not completed';
  return (
    <Box>
      {caption(fixture)}
      <Heading>{d.aggregateLabel}</Heading>
      {validity ? <Text size="sm">{clean(validity, 200)}</Text> : null}
      <Text>{countsLine(d)}</Text>
      {d.openSerious > 0 ? (
        <Banner title="Open serious finding" severity="warning">
          <Text>{`${d.openSerious} critical or high finding(s) are open or not independently rechecked. This is separate from review scope.`}</Text>
        </Banner>
      ) : null}
      {d.inputNotes.map((n) => (
        <Banner title="Input limitation" severity="info">
          <Text>{clean(n, 200)}</Text>
        </Banner>
      ))}
      {!d.positiveAllowed && d.task7 ? <Text>Evidence below is shown as of the simulated block only, not as current coverage.</Text> : null}
      <Text>{clean(topFunction(d), 200)}</Text>
      <Text>{`${d.chainName} (${d.chainCaip2}) · simulated block ${d.anchorNumber ?? 'unknown'}`}</Text>
      {d.anchorHash ? <Copyable value={d.anchorHash} /> : <Text>Simulation block hash unknown</Text>}
      <Text size="sm">{outcome}</Text>
      <Divider />
      {navButton('poa8:tree', 'Show all observed calls')}
      {navButton('poa8:why', 'Why?')}
      {navButton('poa8:evidence', 'Evidence')}
      {disclaimer()}
    </Box>
  );
}
