# Task 8: transaction preview and evidence explorer

Read-only before-sign insight for MetaMask. On `onTransaction` the Snap makes one request to the Task 6 preview
endpoint, checks the response, and shows an interactive in-wallet explorer: summary, every observed EVM frame
(paged), frame details, internal source regions, and per-frame report claims. MetaMask's own confirmation decides
whether the transaction goes ahead; this code never signs, sends or blocks.

## Build flag

The release build is unchanged. The preview path is compiled in but active only when built with
`POA_TASK8_PREVIEW=1`:

| Variable | Meaning |
|---|---|
| `POA_TASK8_PREVIEW=1` | turn the preview path on |
| `POA_PREVIEW_URL` | HTTPS origin (no path, no userinfo); `http://localhost:<port>` only for a local build |
| `POA_PROOF_LINK_HOSTS` | comma list of hostnames whose HTTPS original-report links may be shown (default none) |
| `POA_TASK8_MOCK_PROOF_METADATA_FILE` | MOCK Task 3 metadata, accepted only in a local http build |

## Commands (from the Snap package)

- `npm run typecheck:poa`: strict TypeScript check of `src/poa`
- `npm test`: build, all node:test files (including `test/poa-*.test.mjs`), bundle audit, secret scan
- `npm run test:e2e:task8`: local Task 8 build, `@metamask/snaps-jest` suite in `e2e-task8/` against the MOCK
  preview server on port 4101, then restores the default build
- `npm run secret-scan`: scan `dist/bundle.js`, `snap.manifest.json` and `src/poa`
- Lint: see the header of `eslint.poa.config.cjs`

## MOCK vs real

- Task 6 types and Task 7 types are copied from the real committed sources (provenance in `contracts/task6.ts`,
  `contracts/task7.ts`; Task 6 is `codex/poa-task6-continuation` 40e58a89). The Task 6 HTTP route exists there but
  requires a bearer token and sends no CORS headers, so this Snap cannot reach it yet; Task 6 also never embeds Task 7
  results. Network tests therefore run against MOCK fixtures (`test/poa-mock-fixtures.mjs`,
  `e2e-task8/preview-server.mjs`), plus one REAL committed Task 6 example response for contract conformance.
- Task 3 proof metadata (`contracts/task3.ts`) is a MOCK adapter; the Snap never calls Task 3.
- Local builds label every screen "Fixture data (MOCK services, local build only)".

## Privacy

The unsigned transaction fields go to the POA preview service and its infrastructure providers. The transaction
origin is never sent. Nothing is written to `snap_manageState`; sessions live in memory (max 16, at most 120 s or
the preview expiry) and are dropped on expiry. Nothing is logged.
