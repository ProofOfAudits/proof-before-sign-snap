/** Privacy and help section for onHomePage / onInstall when the Task 8 preview is built in. Stores nothing. */
import { Section, Heading, Text } from '@metamask/snaps-sdk/jsx';
import type { El } from './common';

export const PRIVACY_TEXT =
  'When you open a transaction, its unsigned fields (from, to, data, value, gas, nonce and related fields) are sent to the POA preview service and its infrastructure providers for simulation. POA Snap keeps no copy of your transactions.';
export const HELP_TEXT = 'The preview shows every observed call with its evidence scope. Use Show all observed calls, then select a frame and Evidence. MetaMask itself controls whether a transaction goes ahead.';
export function previewPrivacySection(): El {
  return (
    <Section>
      <Heading size="sm">Transaction preview and privacy</Heading>
      <Text size="sm">{PRIVACY_TEXT}</Text>
      <Text size="sm">{HELP_TEXT}</Text>
    </Section>
  );
}
