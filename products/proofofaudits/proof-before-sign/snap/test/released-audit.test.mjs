import {test} from 'node:test';import assert from 'node:assert/strict';
import {auditSummary} from '../../web/audit-summary.mjs';
import {releasedAuditRows,statusAuditRows,releasedAuditHeadline,findingsWords,matchWords} from '../../web/released-audit.mjs';
// One released-audit rendering (decision 4) for verified proofs (auditSummary) and unsigned contract-status entries.
const hash=n=>'0x'+String(n).repeat(64).slice(0,64);
const audit=(firm,extra={})=>({firmId:firm+'-id',firmName:firm,reportTitle:firm+' report',reportUri:'https://example.invalid/'+firm,reportSha256:null,auditedCommit:'abcdef0123456789'.repeat(2)+'abcdef01',auditDate:'2026-03-04',...extra});
const covered=(i,a,u={value:false,observedBlock:null,source:'RUNTIME_HASH'})=>({address:'0x'+String(i).repeat(40),context:'0x'+String(i).repeat(40),selector:'0x12345678',state:'VERIFIED',currentMatch:'MATCH',codeHash:hash(i),snapshot:{id:'s'+i},audit:a,upgradedSinceAudit:u});
const changed=(i,a,u={value:true,observedBlock:21000000,source:'UPGRADE_NOTICE'})=>({address:'0x'+String(i).repeat(40),context:'0x'+String(i).repeat(40),selector:'0x12345678',state:'CHANGED',currentMatch:'CHANGED',codeHash:hash(i),previousReview:{id:'p'+i},audit:a,upgradedSinceAudit:u});
const unknown=i=>({address:'0x'+String(i).repeat(40),context:'0x'+String(i).repeat(40),selector:'0x12345678',state:'UNKNOWN',codeHash:hash(i),upgradedSinceAudit:null});
const proof=components=>({components,traceFrames:components.map(c=>({address:c.address,context:c.context,input:c.selector,depth:0})),traceComplete:true});
const LINE='Alpha · Alpha report · commit abcdef012345 · 2026-03-04';
const rows=(...values)=>[{label:'Audited by',value:values[0]},{label:'Implementation matches audited build',value:values[1]},{label:'Upgraded since audit',value:values[2]},{label:'Open findings at audit release',value:values[3]}];
test('matches: an exact released review renders matches, no upgrade and the findings at release',()=>{
 const p=proof([covered(1,audit('Alpha',{findingsOpen:{critical:0,high:1,medium:2,low:3}}))]);
 assert.deepEqual(releasedAuditRows(auditSummary(p)),rows(LINE,'matches','no','C 0 / H 1 / M 2 / L 3'));
 assert.equal(releasedAuditHeadline(p),'Released audit by Alpha · live code matches the audited build');
});
test('not matched: a changed component renders not matched, the upgrade block and the findings at release',()=>{
 const p=proof([changed(1,audit('Alpha',{findingsOpen:{critical:1,high:2,medium:0,low:3}}))]);
 assert.deepEqual(releasedAuditRows(auditSummary(p)),rows(LINE,'not matched','yes (first observed at block 21000000)','C 1 / H 2 / M 0 / L 3'));
 assert.equal(releasedAuditHeadline(p),'Released audit by Alpha · live code does not match the audited build');
 assert.equal(releasedAuditRows(auditSummary(proof([changed(1,audit('Alpha'),{value:true,observedBlock:null,source:'RUNTIME_HASH'})])))[2].value,'yes (block not recorded)');
});
test('not checked: an audited component that is neither covered nor changed, and unknown upgrade status',()=>{
 const p=proof([{...covered(1,audit('Alpha'),{value:null,observedBlock:null,source:'RUNTIME_HASH'}),state:'UNKNOWN',coverageLevel:'EXPLICITLY_OUT_OF_SCOPE'}]);
 assert.deepEqual(releasedAuditRows(auditSummary(p)),rows(LINE,'not checked','not checked','not reported'));
 assert.equal(releasedAuditHeadline(p),'Released audit by Alpha · match not checked');
});
test('findings: missing counts on any audited component are not reported',()=>{
 const p=proof([covered(1,audit('Alpha',{findingsOpen:{critical:0,high:0,medium:0,low:0}})),covered(2,audit('Beta'))]);
 const r=releasedAuditRows(auditSummary(p));assert.equal(r.length,5,'one Audited by row per firm');assert.equal(r.at(-1).value,'not reported');
 assert.equal(releasedAuditHeadline(p),'Released audit by Alpha, Beta · live code matches the audited build');
 assert.equal(findingsWords({critical:1,high:-1,medium:0,low:0}),'not reported');assert.equal(findingsWords(null),'not reported');
});
test('no audit: one row "Audited by: No released audit" and no headline',()=>{
 const p=proof([unknown(1)]);
 assert.deepEqual(releasedAuditRows(auditSummary(p)),[{label:'Audited by',value:'No released audit'}]);
 assert.equal(releasedAuditHeadline(p),null);assert.equal(releasedAuditHeadline(proof([])),null);
});
test('malformed input renders not checked, never yes or matches',()=>{
 for(const s of [null,undefined,42,'x',[],{}, {auditedBy:'Alpha'}])assert.deepEqual(releasedAuditRows(s),[{label:'Audited by',value:'not checked'}],String(s));
 assert.deepEqual(releasedAuditRows({auditedBy:[LINE],implementationMatch:'maybe',upgradedSinceAudit:'yes!',openFindings:{critical:'1'}}),rows(LINE,'not checked','not checked','not reported'));
 for(const v of ['yes','no','unknown',undefined,'toString'])assert.ok(['matches','not matched','not checked'].includes(matchWords(v)));
 assert.equal(releasedAuditHeadline({components:[{audit:{firmName:''}}]}),null);
 assert.equal(releasedAuditHeadline({components:'x'}),null);
});
test('contract-status entries use the same rows and words',()=>{
 const a={firmId:'f',firmName:'Alpha',reportTitle:'Alpha report',auditedCommit:'abcdef0123456789'.repeat(2)+'abcdef01',auditDate:'2026-03-04'};
 assert.deepEqual(statusAuditRows({latestReleasedAudit:{...a,findingsOpen:{critical:0,high:1,medium:2,low:3}},matchesAuditedBuild:true,upgradedSinceAudit:{value:false,observedBlock:null}}),rows(LINE,'matches','no','C 0 / H 1 / M 2 / L 3'));
 assert.deepEqual(statusAuditRows({latestReleasedAudit:a,matchesAuditedBuild:false,upgradedSinceAudit:{value:true,observedBlock:20999999}}),rows(LINE,'not matched','yes (first observed at block 20999999)','not reported'));
 assert.deepEqual(statusAuditRows({latestReleasedAudit:a,matchesAuditedBuild:null,upgradedSinceAudit:{value:true,observedBlock:null}}),rows(LINE,'not checked','yes (block not recorded)','not reported'));
 assert.deepEqual(statusAuditRows({latestReleasedAudit:a,matchesAuditedBuild:'yes',upgradedSinceAudit:'no'}),rows(LINE,'not checked','not checked','not reported'));
 assert.deepEqual(statusAuditRows({latestReleasedAudit:null,matchesAuditedBuild:null}),[{label:'Audited by',value:'No released audit'}]);
 for(const e of [null,'x',[],{latestReleasedAudit:{firmName:'Alpha'}},{latestReleasedAudit:'Alpha'}])assert.deepEqual(statusAuditRows(e),[{label:'Audited by',value:'not checked'}]);
});
