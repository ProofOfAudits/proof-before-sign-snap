# Tests, reproducible build and evidence

`README.md` and the files listed in `SOURCE_MANIFEST.json` are the exported release source of Proof Before Sign 0.13.0. Nothing in that list was edited (`evidence/tools/check-source-manifest.mjs`). The test suites, evidence files and the agent rules adapter were added next to it, and CI runs all of them (`.github/workflows/ci.yml`).

## What CI checks

| Step | Command (see the workflow for the working directory) | Result on 2026-12-02 |
| --- | --- | --- |
| Release source unchanged | `node evidence/tools/check-source-manifest.mjs` | 104 files match |
| Frozen mainnet set unchanged | `node evidence/tools/frozen-set.mjs` | 12 recordings, 97 call frames |
| Schemas | `node evidence/tools/check-schemas.mjs` | case file and 12 signed payloads valid |
| Labelled evidence cases | `node --test test/evidence-cases.test.mjs` | 29 tests (27 cases, 93 executions) pass |
| Snap unit and handler tests | `node --test test/*.test.mjs` | 432 + 20 pass; 1 skipped (the analyzer wording check reads a private source file) |
| Bundle audit, secret scan | `node scripts/bundle-audit.mjs`, `node scripts/secret-scan.mjs` | 0 failures, 0 findings |
| MetaMask Snaps simulator | `npx jest --config jest.config.cjs` | 31 pass; 3 skipped (firm-release and monitoring suites need a live local pipeline) |
| Transaction preview build | `npx jest --config jest.task8.config.cjs` | 77 pass |
| Agent rules adapter | `node --test agent-rules/test/*.test.mjs` | 20 pass |
| Release build equals committed manifest | `node scripts/build.mjs` with the production trust, then `git diff --exit-code snap.manifest.json` | shasum `aN3zioTGtmckABNE66wES0Y6VTW9ssiX9IyC/aiM0c8=` |
| npm archive reproduces | `node scripts/reproduce-release.mjs` | archive SHA-256 `929d5399…238df49`, 90,812 bytes, equal to `release-hashes.json` (0.13.0 is not published yet) |

A manual run (`workflow_dispatch` with `live_check`) also sends the 12 frozen-set transactions to the production analyzer through the release bundle and uploads the result.

## Run everything locally

Node.js 22 or later.

```sh
npm ci --prefix products/proofofaudits/proof-before-sign
npm ci --prefix products/proofofaudits/proof-before-sign/snap
cd products/proofofaudits/proof-before-sign/snap
node scripts/build.mjs
node --test $(ls test/*.test.mjs | grep -v /review-handler.test.mjs) && node --test test/review-handler.test.mjs
POA_SNAP_TEST_HOOKS=1 node scripts/build.mjs && npx jest --config jest.config.cjs
node scripts/reproduce-release.mjs
```

Test builds rewrite `snap.manifest.json`. Run the release build again to restore it:

```sh
POA_API_URL=https://proofofaudits.com POA_PASSPORT_URL=https://proofofaudits.com POA_RUNTIME_TRUST_FILE=../../../../runtime-trust.json node scripts/build.mjs
```

## Test data

- `evidence/`: the schema, the labelled cases and the frozen mainnet set. See `evidence/README.md`.
- `products/proofofaudits/frontend/public/evidence/demos/analyses/`: the 12 recorded production analyses, byte-identical to the files served by proofofaudits.com.
- `products/proofofaudits/proof-before-sign/docs/release/`: two recorded production responses used by the trust-overlap tests (a USDC transfer simulated from `0x…dead`).
- `products/proofofaudits/proof-before-sign/outputs/wallet-acceptance/runtime-trust.json`: an expired staging trust that the build must refuse.
- `snap/test/dev-runtime-signer.mjs`: the **public** development signing key, derived from a fixed public seed. Every positive match in the tests is SYNTHETIC evidence signed with this key. It is not a production or wallet key, and release builds refuse it.

## Agent rules adapter

`products/proofofaudits/proof-before-sign/agent-rules/`. See its README.
