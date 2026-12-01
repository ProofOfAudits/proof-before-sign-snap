# Task 8 fixtures

- `task7-example-response.REAL.json`: REAL Task 7 example, copied verbatim from Codex branch
  `codex/poa-task7-evidence-matcher` commit `157d4670e3baa71283b88a5d70636e58c70d50d1`,
  `docs/task7/examples/response.json` (sha256 `167aa7783cb59d7e3cad84e28d83445e917df7af04390595e80129fbf514b84c`).
  Used only for contract conformance (T8-084).
- `task6-canonical-preview-response.REAL.json`: REAL Task 6 example response, copied verbatim from Codex branch
  `codex/poa-task6-continuation` commit `40e58a891f710dcb130bdb43fd32623c843c3d32`,
  `products/proofofaudits/backend/src/txPreview/__tests__/fixtures/canonical-preview-response.json`
  (sha256 `e49cde77885fc5c41cabb4c6fa93b371147f78495b5cbe3ad50ab853f3f2bd4a`). Produced by Task 6 `scripts/task6-example.ts`
  from synthetic Task 4 receipts; contract conformance only (T8-084), not real chain evidence.
- `mock-proof-metadata.MOCK.json`: MOCK Task 3 proof metadata for local builds. Not a real Task 3 response.
- Every other Task 6 preview body in the tests is built by `../../poa-mock-fixtures.mjs` (MOCK).
