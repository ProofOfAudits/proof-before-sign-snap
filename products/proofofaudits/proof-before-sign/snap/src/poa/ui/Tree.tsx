/** ExecutionTree page: every observed EVM frame, paged; source regions are not rows. */
import { Box, Divider, Heading, Text } from '@metamask/snaps-sdk/jsx';
import type { SafePreviewDisplay } from '../presentation';
import { treePage } from '../tree';
import { clean } from '../text';
import { caption, navButton, type El } from './common';
import { countsLine } from './Summary';

export function treeScreen(d: SafePreviewDisplay, page: number, size: number, fixture: boolean): El {
  const t = treePage(d, page, size);
  return (
    <Box>
      {caption(fixture)}
      <Heading>All observed calls</Heading>
      <Text>{`Frames ${t.first}-${t.last} of ${t.total} · page ${t.page + 1} of ${t.pages}`}</Text>
      <Text size="sm">{countsLine(d)}</Text>
      {t.rows.map((r) => (
        <Box>
          {navButton(`poa8:frame:${r.index}`, clean(`${'· '.repeat(r.indent)}${r.text}`, 160))}
          <Text size="sm">{`[${clean(r.scope, 120)}]`}</Text>
        </Box>
      ))}
      <Divider />
      {t.page > 0 ? navButton('poa8:prev', 'Previous page') : null}
      {t.page + 1 < t.pages ? navButton('poa8:next', 'Next page') : null}
      {navButton('poa8:summary', 'Back to summary')}
    </Box>
  );
}
