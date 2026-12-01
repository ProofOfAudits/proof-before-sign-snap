# Proof Before Sign evidence contract

This folder holds the versioned evidence schema, the labelled cases and the frozen mainnet test set for Proof Before Sign 0.12.0. Every file here is checked by CI (`.github/workflows/ci.yml`).

## How the check works

1. MetaMask calls the Snap's `onTransaction` with the **unsigned** transaction (from, to, data, value) before the user signs.
2. The Snap sends that transaction to the Proof of Audits analyzer (`POST /api/proof/analyze`) with a fresh random nonce and SHA-256 commitments to the request and calldata. Nothing is signed or broadcast.
3. The analyzer simulates the transaction at a pinned Ethereum mainnet block, traces every call (CALL, DELEGATECALL, STATICCALL) through proxies to the code that runs, and compares that code with released review evidence and with public audit reports. It signs the whole result with an Ed25519 key held in Google Cloud KMS.
4. The Snap verifies the signature against the public key embedded at build time (`runtime-trust.json`), checks that the response is bound to this exact transaction and nonce, that it has not expired, and that the evidence epoch has not gone backwards. Any failure shows "POA proof could not be authenticated" and no verdict.
5. The panel then shows, from the signed facts only:
   - the verdict, which counts **released** review evidence only (VERIFIED, PARTIAL, CHANGED or NOT VERIFIED);
   - for each call, in execution order, whether the deployed code is a byte-for-byte build of the reviewed commit, sits in a file that a public audit report names, has no audit found, or was not checked (`poa-call-evidence-v1`, Snap 0.12.0);
   - what is unknown: incomplete traces, unresolved proxies and missing facts stay unknown and never count as reviewed.

Per-call rows are evidence, not a release. They never change the verdict (case `E02`).

## Files

| File | What it is |
| --- | --- |
| `schema/poa-runtime-v1.schema.json` | Schema of the signed runtime payload the analyzer returns. |
| `schema/poa-evidence-cases-v1.schema.json` | Schema of the labelled case file. |
| `cases-v1.json` | 27 labelled cases: 4 POSITIVE and 23 NEGATIVE. |
| `frozen-mainnet-set-v1.json` | The frozen test set: 12 real mainnet transactions, 97 call frames, with the hash of each recording and the facts read from its signed payload. |
| `tools/check-schemas.mjs` | Validates `cases-v1.json` and the signed payload of every frozen recording against the schemas. No dependencies. |
| `tools/frozen-set.mjs` | Fails if any frozen recording changed; `--write` regenerates the manifest. |
| `tools/check-source-manifest.mjs` | Fails if any released source file differs from `SOURCE_MANIFEST.json`. |
| `tools/live-check.mjs` | Manual: sends the 12 transactions to the production analyzer through the built release bundle. Not part of the frozen set. |

The recordings themselves are in `products/proofofaudits/frontend/public/evidence/demos/analyses/`, byte-identical to the files served at `https://proofofaudits.com/evidence/demos/analyses/<id>.json`.

## The labelled cases

`products/proofofaudits/proof-before-sign/snap/test/evidence-cases.test.mjs` runs every case through the built Snap entry point and checks the exact panel text. It also enforces one rule for the whole file: **no NEGATIVE case may show a match marker** (`live code matches the audited build`, `FULLY REVIEW-COVERED`, `PARTIALLY REVIEW-COVERED`).

Two harnesses are used:

- `synthetic-signed`: SYNTHETIC review evidence signed with the **public development key** (`development-trust.json`), and a Snap built to trust that key. This is the only way to test a positive match today, because no Proof of Audits release has passed its two-reviewer gate yet. The development key is never in a release build (`test/trust-gate.test.mjs`).
- `production-replay`: the 12 recorded **production** responses, the production trust (`trust/production-ethereum-v2v3.json`, the same key as `runtime-trust.json`), the recorded nonce and a clock fixed one second after each response was issued. These are real production signatures verified offline.

| Group | Cases | What must happen |
| --- | --- | --- |
| Positive match | A01, A02 | Released review evidence for the exact live code is shown as matched or fully covered. A02 also shows that the overall check is still not VERIFIED, because the closure gates are not proven. |
| Per-call evidence | E01 (positive), E02, E04 | The breakdown is shown with exact counts; all-byte-match rows still leave the verdict NOT VERIFIED; a response without per-call evidence says to treat every call as Not checked. |
| Changed code | C01 | Shown as CHANGED, with "live code does not match the audited build". |
| Missing evidence | M01, M02, M03 | No review: UNKNOWN. A signed VERIFIED claim without proven gates: refused. Demo evidence on mainnet: refused. |
| Unsupported | U01, U02, U03 | Truncated trace: INCOMPLETE. Transfer to a wallet: no audit to check. Other chain: no request is sent. |
| Tampered | T01–T04, E03, P02, P05 | Flipped signature bit, edited signed content, unknown key under the trusted key id, unsigned body, edited per-call evidence, edited production content, a Snap that trusts only the development key: all refused. |
| Binding | B01–B03, P03, P04, P06 | Wrong nonce (replay), different calldata, expired response: all refused, for synthetic and for all 12 production recordings. |
| Availability | V01 | Service unavailable: no verdict. |
| Authentic production | P01 | All 12 production recordings authenticate, show NOT VERIFIED, and show the call count and execution status recorded in the frozen manifest. |

Cases marked "for all 12 production recordings" run once per recording, so the file produces 93 case executions.

## The frozen mainnet set

| Recording | Block | Call frames | Trace | Proxy routing observed | Unresolved routing |
| --- | --- | --- | --- | --- | --- |
| aave-v3-supply-usdc | 26,404,833 | 14 | complete | ERC1967, KNOWN_CUSTOM | 0 |
| aave-v4-supply | 26,403,765 | 3 | **incomplete** (simulation reverted at the outer call) | ERC1967 | 0 |
| compound-v3-supply-usdc | 26,404,834 | 8 | complete | ERC1967, KNOWN_CUSTOM | 0 |
| eigenlayer-deposit-steth | 26,404,864 | 23 | complete | ERC1967, UNKNOWN | **3** |
| euler-evc-deposit-usdc | 26,404,835 | 15 | **incomplete** (one inner call reverted) | BEACON, KNOWN_CUSTOM | 0 |
| lido-submit | 26,403,766 | 4 | complete | UNKNOWN | **2** |
| morpho-blue-supply-usdc | 26,404,834 | 4 | complete | KNOWN_CUSTOM | 0 |
| morpho-set-authorization | 26,403,765 | 1 | complete | none (direct) | 0 |
| safe-exec-self | 26,404,835 | 4 | complete | UNKNOWN | **2** |
| sky-susds-deposit | 26,404,834 | 9 | complete | ERC1967 | 0 |
| uniswap-v2-approve | 26,403,765 | 1 | complete | none (direct) | 0 |
| uniswap-v4-swap-eth-usdc | 26,404,835 | 11 | complete | KNOWN_CUSTOM | 0 |

Totals: 12 transactions, 97 call frames, 10 complete traces, 7 unresolved routing observations in 3 transactions. Every unresolved case is reported as unknown by the Snap, never as reviewed. All 12 recordings were made with Snap header 0.7.0, so none carries per-call evidence.

## Run it

```sh
npm ci --prefix products/proofofaudits/proof-before-sign
npm ci --prefix products/proofofaudits/proof-before-sign/snap
node evidence/tools/check-source-manifest.mjs
node evidence/tools/frozen-set.mjs
node evidence/tools/check-schemas.mjs
cd products/proofofaudits/proof-before-sign/snap && node --test test/evidence-cases.test.mjs
```

## Limits

- Positive matches use SYNTHETIC evidence signed with the public development key. No real Proof of Audits release exists yet.
- The frozen set checks authentication, binding and what the wallet shows for recorded responses. It does not re-run the analyzer: a fresh analysis of the same transactions can differ because mainnet state changes (`tools/live-check.mjs`).
- A matching audit is evidence about which code was reviewed. It is not a statement that a transaction is safe.
