// Shared by the backend signer and the shipped Snap verifier.
export const RUNTIME_SCHEMA='poa-runtime-v1';
export const runtimeFields=['schemaVersion','analysisId','requestBinding','transactionFingerprintSha256','chainId','analysisBlock','evidenceSnapshots','evidenceEpoch','controllerManifest','evidenceRootSha256','policyVersion','policy','executionGraphRootSha256','coverageDecisions','controlResult','overallResult','userState','weakestLink','warnings','proof','issuedAt','expiresAt','nonce'];
export function userState(state){return state==='VERIFIED'?'VERIFIED':state==='CHANGED'?'CHANGED':state==='PARTIAL'?'PARTIAL':'NOT VERIFIED';}
export function weakestLink(proof){return proof.components.find(c=>c.state==='CHANGED')?.reason??proof.components.find(c=>c.state!=='VERIFIED')?.reason??proof.reasons[0]??null;}
// 0.8.0 additive signed fields inside proof.components[] (audit, upgradedSinceAudit) and proof.firmReported.
// Every field is optional; older verifiers ignore them. Exact key sets are enforced by the Snap's validateProof.
export const componentAuditFields=['firmId','firmName','reportTitle','reportUri','reportSha256','auditedCommit','auditDate','findingsOpen'];
export const findingsOpenFields=['critical','high','medium','low'];
export const upgradedSinceAuditFields=['value','observedBlock','source'];
export const upgradedSinceAuditSources=['RUNTIME_HASH','UPGRADE_NOTICE','CONTINUITY'];
export const firmReportedFields=['firmName','auditedCommit','contractAddress','submittedAt'];
export const FIRM_REPORTED_LIMIT=10;
// 0.9.1 additive signed field proof.firmReleases[] (firm auto-releases, capability header only). Optional; older verifiers ignore it.
// Exact key set enforced by the Snap's validateProof. matchStatus is read-time (no MATCHES in the proof build path uses live routing).
export const firmReleaseFields=['releaseId','firmId','firmName','reportTitle','reportUri','auditedCommit','verifiedCommit','auditDate','contractAddress','codeAddress','matchStatus','reasonCode','upgradedSinceAudit','findingsOpen','releasedAt'];
export const firmMatchStatuses=['MATCHES','UPGRADED_SINCE_AUDIT','NOT_MATCHED','NOT_CHECKED','LIVE_UNKNOWN','MATCHED_AT_RELEASE'];
export const FIRM_RELEASE_LIMIT=10;
// Additive signed field proof.callEvidence (schema poa-call-evidence-v1, CALL_EVIDENCE_NEGOTIATION only; src/call-evidence.ts). Optional; older verifiers ignore it.
