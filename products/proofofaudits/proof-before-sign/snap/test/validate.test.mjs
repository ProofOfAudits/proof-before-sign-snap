import { test } from 'node:test';import assert from 'node:assert/strict';import {validateProof,transactionPassport,safeText}from '../src/validate.mjs';
test('partial trace cannot claim verified coverage',()=>{assert.throws(()=>validateProof({schemaVersion:'poa_transaction_evidence_v1',state:'VERIFIED',components:[],covered:0,total:0,traceComplete:false}));});
test('claims without reviewer provenance are rejected',()=>{assert.throws(()=>validateProof({schemaVersion:'poa_transaction_evidence_v1',state:'PARTIAL',components:[{state:'VERIFIED'}],covered:1,total:1}));});
test('unknown result remains unknown',()=>{assert.equal(validateProof({schemaVersion:'poa_transaction_evidence_v1',state:'UNKNOWN',components:[],covered:0,total:0,traceComplete:false}).state,'UNKNOWN');});
// AC31 (unit): optional proof.firmReleases. The Aave V4 MATCHES item and a NOT_CHECKED item both validate; a bad entry is rejected.
const firmRelease=over=>({releaseId:'0b6f3a4e-2a8c-4f43-9d1e-5b7a1c2d3e4f',firmId:'7a8b9c0d-1e2f-4a3b-8c5d-6e7f8a9b0c1d',firmName:'ChainSecurity',reportTitle:'Aave V4 Smart Contract Audit',reportUri:'https://example.invalid/aave.pdf',auditedCommit:'cdacec509e4f848bff1a5556f503afa83eee3b79',verifiedCommit:'cdacec509e4f848bff1a5556f503afa83eee3b79',auditDate:'2026-03-23',contractAddress:'0x94e7a5dcbe816e498b89ab752661904e2f56c485',codeAddress:'0xabd0e26fe17bde4f1f1187ed8aa80c274e03d8b5',matchStatus:'MATCHES',reasonCode:null,upgradedSinceAudit:{value:false,observedBlock:null},findingsOpen:{critical:0,high:0,medium:0,low:0},releasedAt:'2026-10-20T10:00:00.000Z',...over});
test('optional proof.firmReleases validates for MATCHES and NOT_CHECKED, and rejects a malformed entry',()=>{
 const base={schemaVersion:'poa_transaction_evidence_v1',state:'UNKNOWN',chainId:'1',components:[],covered:0,total:0,traceComplete:false};
 assert.equal(validateProof({...base,firmReleases:[firmRelease(),firmRelease({contractAddress:'0x'+'1'.repeat(40),codeAddress:null,verifiedCommit:null,matchStatus:'NOT_CHECKED',reasonCode:'NO_VERIFIED_SOURCE',findingsOpen:null})]}).state,'UNKNOWN');
 assert.throws(()=>validateProof({...base,firmReleases:[firmRelease({matchStatus:'DEFINITELY'})]}));
 assert.throws(()=>validateProof({...base,firmReleases:[firmRelease({extra:1})]}));
 assert.throws(()=>validateProof({...base,firmReleases:Array.from({length:11},()=>firmRelease())}));
});
test('native JSX labels preserve readable punctuation and strip invisible overrides',()=>{
 assert.equal(safeText('withdraw(uint256)'), 'withdraw(uint256)');
 assert.equal(safeText('[fake](https://bad.example)'), '[fake](https://bad.example)');
 assert.equal(safeText('\u202Ewithdraw\u0000()'),'withdraw()');
});
test('coverage cannot move to another chain, storage context or selector-collision signature',()=>{
  const component={state:'VERIFIED',context:'proxy',address:'implementation',codeHash:'hash',selector:'selector',signature:'withdraw(uint256)',snapshot:{chainId:'1',deployment:'proxy',implementation:'implementation',runtimeHash:'hash',reviewer:'human',report:'https://example.com/report',functions:[{selector:'selector',signature:'withdraw(uint256)'}]}};
  const proof={schemaVersion:'poa_transaction_evidence_v1',chainId:'1',state:'VERIFIED',components:[component],covered:1,total:1,traceComplete:true};
  assert.equal(validateProof(proof).state,'VERIFIED');
  for(const snapshot of [{...component.snapshot,chainId:'2'},{...component.snapshot,deployment:'another-proxy'},{...component.snapshot,functions:[{selector:'selector',signature:'other(uint256)'}]}])assert.throws(()=>validateProof({...proof,components:[{...component,snapshot}]}));
});

test('historical reviewer is bound to the same deployment and function, without becoming current coverage',()=>{
 const prior={chainId:'31337',deployment:'proxy',implementation:'old-code',runtimeHash:'old-hash',auditor:'Demo reviewer',reviewer:'human',report:'https://example.com/report',demo:true,functions:[{selector:'selector',signature:'withdraw(uint256)'}]};
 const component={state:'CHANGED',context:'proxy',address:'new-code',codeHash:'new-hash',selector:'selector',signature:'withdraw(uint256)',previousReview:prior};
 const proof={schemaVersion:'poa_transaction_evidence_v1',chainId:'31337',state:'CHANGED',components:[component],covered:0,total:1,traceComplete:true};
 assert.equal(validateProof(proof).covered,0);
 for(const previousReview of [{...prior,deployment:'different-proxy'},{...prior,chainId:'1'},{...prior,functions:[{selector:'selector',signature:'other(uint256)'}]},{...prior,implementation:'new-code',runtimeHash:'new-hash'}])assert.throws(()=>validateProof({...proof,components:[{...component,previousReview}]}));
});
test('exact transaction proof cannot silently open a generic deployment page or another transaction',()=>{
 const tx={chainId:'31337',from:'0x'+'1'.repeat(40),to:'0x'+'2'.repeat(40),value:'0x0',data:'0x12345678'};
 const proof={chainId:tx.chainId,target:tx.to,transaction:{...tx,value:'0'},passportUrl:'/proof/transaction/12345678-1234-1234-1234-123456789012'};
 assert.equal(transactionPassport(proof,tx),proof.passportUrl);
 for(const transaction of [{...tx,from:tx.to},{...tx,value:'1'},{...tx,data:'0x87654321'}])assert.throws(()=>transactionPassport({...proof,transaction},tx));
 assert.throws(()=>transactionPassport({...proof,passportUrl:'/proof/passport/31337/'+tx.to},tx));
});

test('wallet wording cannot promote a code-version review to an exact-function claim',()=>{
 const mapping={selector:'selector',signature:'withdraw(uint256)',coverageLevel:'COVERED_BY_REVIEWED_CODE_VERSION'};
 const component={state:'VERIFIED',coverageLevel:'FUNCTION_REVIEW_CONFIRMED',context:'proxy',address:'implementation',codeHash:'hash',selector:'selector',signature:mapping.signature,snapshot:{chainId:'1',deployment:'proxy',implementation:'implementation',runtimeHash:'hash',reviewer:'human',report:'https://fixture.invalid/report',functions:[mapping]}};
 const proof={schemaVersion:'poa_transaction_evidence_v1',chainId:'1',state:'PARTIAL',components:[component],covered:1,total:1,traceComplete:true};
 assert.throws(()=>validateProof(proof),/exceeds_scope/);component.coverageLevel='COVERED_BY_REVIEWED_CODE_VERSION';assert.equal(validateProof(proof).covered,1);
});

test('continuity cannot overstate block-end history, current equality or incomplete-path impact',()=>{
 const proof={schemaVersion:'poa_transaction_evidence_v1',state:'UNKNOWN',components:[],covered:0,total:0,traceComplete:false,block:{hash:'anchor'}};
 const history={schemaVersion:'poa_since_review_v1',state:'UNKNOWN',currentMatch:'UNKNOWN',transactionImpact:'IMPACT_UNKNOWN',historyComplete:false,coverageBasis:'BLOCK_END_OBSERVATIONS_ONLY',freshness:'UNKNOWN',relevantChanges:[],limitations:['Earlier history is unknown']};
 assert.equal(validateProof({...proof,sinceReview:history}).sinceReview.state,'UNKNOWN');
 for(const change of [{historyComplete:true},{state:'CONTINUOUSLY_OBSERVED'},{currentMatch:'MATCH'},{transactionImpact:'DOES_NOT_AFFECT_THIS_TRANSACTION'},{freshness:'FRESH',checkedThrough:{hash:'other'}}])assert.throws(()=>validateProof({...proof,sinceReview:{...history,...change}}));
});
// 0.8.0 optional signed fields: absent is valid; present must match the exact shape (invalid_proof_shape).
const auditBase={firmId:'7d1c2f8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f',firmName:'Example Firm',reportTitle:'Example audit',reportUri:'https://example.invalid/report',reportSha256:'d'.repeat(64),auditedCommit:'a'.repeat(40),auditDate:'2026-01-02',findingsOpen:{critical:0,high:1,medium:2,low:3}};
const withFields=(audit=auditBase,upgradedSinceAudit={value:true,observedBlock:5,source:'UPGRADE_NOTICE'},firmReported=[{firmName:'Candidate',auditedCommit:'b'.repeat(40),contractAddress:'0x'+'1'.repeat(40),submittedAt:'2026-10-20T00:00:00.000Z'}])=>({schemaVersion:'poa_transaction_evidence_v1',state:'UNKNOWN',chainId:'1',components:[{state:'UNKNOWN',audit,upgradedSinceAudit}],covered:0,total:1,traceComplete:false,firmReported});
test('new audit fields: valid shapes, null and absent are accepted',()=>{
 assert.equal(validateProof(withFields()).state,'UNKNOWN');
 assert.equal(validateProof(withFields(null,null,[])).state,'UNKNOWN');
 assert.equal(validateProof(withFields({...auditBase,reportSha256:null,auditDate:'Date not established',findingsOpen:undefined})).state,'UNKNOWN');
 const legacy=withFields();delete legacy.firmReported;delete legacy.components[0].audit;delete legacy.components[0].upgradedSinceAudit;assert.equal(validateProof(legacy).state,'UNKNOWN');
 for(const source of ['RUNTIME_HASH','UPGRADE_NOTICE','CONTINUITY'])assert.equal(validateProof(withFields(auditBase,{value:null,observedBlock:null,source})).state,'UNKNOWN');
});
test('new audit fields: malformed shapes fail as invalid_proof_shape',()=>{
 const bad=[
  withFields({...auditBase,extra:1}),withFields({...auditBase,auditedCommit:'A'.repeat(40)}),withFields({...auditBase,auditedCommit:'a'.repeat(39)}),
  withFields({...auditBase,reportSha256:'D'.repeat(64)}),withFields({...auditBase,auditDate:'02/01/2026'}),withFields({...auditBase,reportUri:'http://example.invalid'}),
  withFields({...auditBase,reportUri:'https://example.invalid/'+'a'.repeat(2048)}),withFields({...auditBase,firmName:'x'.repeat(201)}),withFields({...auditBase,firmName:''}),
  withFields({...auditBase,findingsOpen:{critical:-1,high:0,medium:0,low:0}}),withFields({...auditBase,findingsOpen:{critical:0,high:0,medium:0,low:100001}}),withFields({...auditBase,findingsOpen:{critical:0,high:0,medium:0}}),
  withFields(auditBase,{value:'true',observedBlock:null,source:'RUNTIME_HASH'}),withFields(auditBase,{value:true,observedBlock:-1,source:'RUNTIME_HASH'}),withFields(auditBase,{value:true,observedBlock:null,source:'GUESS'}),withFields(auditBase,{value:true,observedBlock:null}),
  withFields(auditBase,undefined,Array(11).fill({firmName:'Candidate',auditedCommit:'b'.repeat(40),contractAddress:'0x'+'1'.repeat(40),submittedAt:'2026-10-20T00:00:00.000Z'})),
  withFields(auditBase,undefined,[{firmName:'Candidate',auditedCommit:'b'.repeat(40),contractAddress:'0x'+'1'.repeat(40)}]),withFields(auditBase,undefined,'not-an-array'),
  withFields([]),
 ];
 for(const proof of bad)assert.throws(()=>validateProof(proof),/invalid_proof_shape/);
});
