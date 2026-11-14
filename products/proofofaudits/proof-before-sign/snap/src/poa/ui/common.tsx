/**
 * Shared Task 8 UI pieces. SDK JSX components only; every dynamic string is a plain text child.
 * Status meaning is always carried by text, never by color alone. Buttons only navigate this inspector:
 * MetaMask's native confirmation alone decides whether the transaction is signed.
 */
import { Box, Button, Copyable, Row, Text } from '@metamask/snaps-sdk/jsx';
import type { JSXElement } from '@metamask/snaps-sdk/jsx';
import { clean } from '../text';

export type El = JSXElement;
export const CAPTION = 'PROOF OF AUDITS · transaction preview';
export const DISCLAIMER = 'This is a simulation; inclusion state may differ. MetaMask itself controls whether this transaction goes ahead.';
export function caption(fixture: boolean): El {
  return (
    <Box>
      <Text size="sm" color="muted">
        {CAPTION}
      </Text>
      {fixture ? <Text size="sm">Fixture data (MOCK services, local build only)</Text> : null}
    </Box>
  );
}
export function line(label: string, value: string, copy?: string): El {
  return (
    <Box>
      <Row label={clean(label, 48)}>
        <Text>{clean(value, 240)}</Text>
      </Row>
      {copy ? <Copyable value={copy} /> : null}
    </Box>
  );
}
export function navButton(name: string, label: string): El {
  return <Button name={name}>{label}</Button>;
}
export function disclaimer(): El {
  return (
    <Text size="sm" color="muted">
      {DISCLAIMER}
    </Text>
  );
}
