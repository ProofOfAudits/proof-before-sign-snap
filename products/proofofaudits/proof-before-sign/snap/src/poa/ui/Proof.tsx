/** ProofExplorer pages: evidence index, per-frame claims, one claim. */
import { Box, Divider, Heading, Link, Text } from '@metamask/snaps-sdk/jsx';
import type { Task3ProofMetadataV1 } from '../contracts/task3';
import type { DisplayFrame, SafePreviewDisplay } from '../presentation';
import { asOfLabel, claimView, reportsDisagree } from '../proofs';
import { clean } from '../text';
import { caption, line, navButton, type El } from './common';

export function evidenceScreen(d: SafePreviewDisplay, fixture: boolean): El {
  const withClaims = d.frames.filter((f) => f.claims.length > 0).slice(0, 20);
  return (
    <Box>
      {caption(fixture)}
      <Heading>Evidence</Heading>
      <Text>{d.task7 ? asOfLabel(d) : 'Audit evidence not evaluated for this preview.'}</Text>
      {d.task7 ? <Text size="sm">{`Policy ${clean(d.task7.policyVersion, 64)} · monitor freshness ${clean(d.task7.watchFreshness, 16)}`}</Text> : null}
      {withClaims.length ? withClaims.map((f) => navButton(`poa8:proofs:${f.index}`, clean(`Frame ${f.ordinal}: ${f.claims.length} report claim(s)`, 120))) : <Text>No report claims are attached to any observed frame.</Text>}
      <Divider />
      {navButton('poa8:retry', 'Re-run preview')}
      {navButton('poa8:summary', 'Back to summary')}
    </Box>
  );
}
export function proofsScreen(d: SafePreviewDisplay, f: DisplayFrame, meta: readonly Task3ProofMetadataV1[], hosts: readonly string[], fixture: boolean): El {
  return (
    <Box>
      {caption(fixture)}
      <Heading>{`Evidence · frame ${f.ordinal}`}</Heading>
      <Text>{`Scope: ${f.coverageLabel}`}</Text>
      <Text size="sm">{asOfLabel(d)}</Text>
      {reportsDisagree(f) ? <Text>Independent reports disagree for this frame. Each report is shown separately.</Text> : null}
      {f.claims.length === 0 ? <Text>No report claims for this frame.</Text> : null}
      {f.claims.slice(0, 32).map((c, i) => navButton(`poa8:claim:${f.index}:${i}`, clean(claimView(c, meta, hosts).title, 120)))}
      <Divider />
      {navButton(`poa8:frame:${f.index}`, 'Back to frame')}
      {navButton('poa8:summary', 'Back to summary')}
    </Box>
  );
}
export function claimScreen(d: SafePreviewDisplay, f: DisplayFrame, claimIndex: number, meta: readonly Task3ProofMetadataV1[], hosts: readonly string[], fixture: boolean): El {
  const c = f.claims[claimIndex];
  if (!c) return proofsScreen(d, f, meta, hosts, fixture);
  const v = claimView(c, meta, hosts);
  return (
    <Box>
      {caption(fixture)}
      <Heading>{clean(v.title, 80)}</Heading>
      <Text size="sm">{asOfLabel(d)}</Text>
      {v.lines.map((l) => line(l.label, l.value, l.copy))}
      {v.findings.length ? (
        <Box>
          <Text fontWeight="bold">Findings and rechecks</Text>
          {v.findings.map((x) => (
            <Text>{x}</Text>
          ))}
        </Box>
      ) : (
        <Text>No findings recorded in this claim.</Text>
      )}
      <Text>{v.originalLabel}</Text>
      {v.link ? <Link href={v.link}>Open original report</Link> : null}
      <Divider />
      {navButton('poa8:retry', 'Re-run preview')}
      {navButton(`poa8:proofs:${f.index}`, 'Back to frame evidence')}
    </Box>
  );
}
