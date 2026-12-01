# Agent rules adapter

An AI agent that signs Ethereum mainnet transactions for its owner asks this guard before signing. The guard answers `ALLOW` or `DENY` from signed Proof of Audits evidence and the owner's rules. The agent cannot change the rules or the answer.

```js
import {readFileSync} from 'node:fs';
import {createAgentGuard} from './agent-rules/index.mjs';

const guard = createAgentGuard({
  apiOrigin: 'https://proofofaudits.com',
  trust: JSON.parse(readFileSync('runtime-trust.json', 'utf8')),   // public keys only
  rules: {
    schema: 'poa-agent-rules-v1',
    minimumCallEvidence: 'in-scope',   // every call must be in a public audit's scope, or a byte-for-byte match
    maxCallsBelowMinimum: 0,
    denyChangedCode: true,
    requireCompleteTrace: true,
  },
});

const {decision, reasons, evidence} = await guard.check({chainId: '1', from, to, data, value});
if (decision !== 'ALLOW') throw new Error('Refused by owner rules: ' + reasons.join(', '));
```

## What the guard does

1. It rejects, with no network request, a transaction that is not on Ethereum mainnet, deploys a contract, carries any field outside the normal transaction fields (for example an `override` flag or embedded rules), targets an address outside `allowedTargets`, or sends more than `maxValueWei`.
2. It sends the unsigned transaction to `POST /api/proof/analyze` with a fresh random nonce, exactly like the MetaMask Snap. If the analyzer is older and answers 406 to the per-call evidence header, it retries once with the previous header and a new nonce.
3. It verifies the response with the Snap's own verifier code: `web/runtime-verifier.mjs`, `snap/src/validate.mjs` and `web/call-evidence-view.mjs`. That covers the Ed25519 signature against the trust file, the binding to this transaction and nonce, expiry, and the evidence-epoch anti-rollback anchor. The per-call evidence must match the signed trace frame by frame.
4. It applies the rules to the signed facts only. Any error, timeout or unverifiable answer is `DENY`.

Rules can only make the guard stricter. Two checks cannot be turned off:

- An unauthenticated response is always `DENY`.
- An `UNKNOWN` analysis is always `DENY`.

## Rules (`rules.schema.json`)

| Field | Meaning |
| --- | --- |
| `minimumCallEvidence` | `byte-match`, `in-scope` or `none`. The weakest per-call status allowed. `no-audit` and `not-checked` are below every minimum. With `byte-match` or `in-scope`, missing per-call evidence denies. |
| `maxCallsBelowMinimum` | How many calls may fall below the minimum. |
| `denyChangedCode` | Deny if any component's live code differs from the reviewed version. |
| `requireCompleteTrace` | Deny if the full execution path was not established. |
| `requireReleasedVerifiedResult` | Optional. Deny unless the signed result is a released VERIFIED result. |
| `allowedTargets`, `maxValueWei` | Optional owner limits. |

Unknown fields, a wrong `schema` value or an out-of-range value make `createAgentGuard` throw, so the guard never starts with rules it cannot enforce. The returned guard, its rules and every decision are frozen.

## Tests

`node --test agent-rules/test/*.test.mjs` (from `products/proofofaudits/proof-before-sign`, after `npm ci` there and in `snap/`). The 20 tests cover:

- **Changed code:** a changed component denies.
- **Missing evidence:** missing per-call evidence, calls below the minimum, an UNKNOWN analysis and an incomplete trace all deny.
- **Bypass attempts:** each of these denies:
  - an unsigned response that claims VERIFIED;
  - per-call evidence edited after signing;
  - a valid response for other calldata;
  - a replayed response;
  - a key outside the trust;
  - override fields in the transaction;
  - an attempt to mutate the frozen rules or the guard;
  - extra arguments to `check()`;
  - rules that try to relax the guard;
  - other chains, the target allowlist and the value cap;
  - an unreachable, slow or failing analyzer.
- **Real production signature:** one test replays a recorded production response under the production trust. Strict rules deny it because it carries no per-call evidence. Rules with `minimumCallEvidence: 'none'` allow it.

## Limits

- The guard decides; it does not hold keys and it does not stop an agent that signs without asking. Enforcement needs the signer (a wallet, a smart account module or an executor contract) to require an `ALLOW` before signing.
- The production analyzer currently answers the per-call evidence header with HTTP 406, so `in-scope` and `byte-match` rules deny every live transaction until the analyzer that returns `poa-call-evidence-v1` is deployed.
