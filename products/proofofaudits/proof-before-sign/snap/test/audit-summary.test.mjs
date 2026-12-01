import {test} from 'node:test';import assert from 'node:assert/strict';
import {auditSummary,unknownContractFacts} from '../../web/audit-summary.mjs';
import {reviewCoverage} from '../../web/review-coverage.mjs';
// Pure FR-S3 summary over signed proof fields. Synthetic components; no network.
const hash=n=>'0x'+String(n).repeat(64).slice(0,64);
const audit=(firm,extra={})=>({firmId:firm+'-id',firmName:firm,reportTitle:firm+' report',reportUri:'https://example.invalid/'+firm,reportSha256:null,auditedCommit:'abcdef0123456789'.repeat(2)+'abcdef01',auditDate:'2026-03-04',...extra});
const covered=(i,a,u={value:false,observedBlock:null,source:'RUNTIME_HASH'})=>({address:'0x'+String(i).repeat(40),context:'0x'+String(i).repeat(40),selector:'0x12345678',state:'VERIFIED',currentMatch:'MATCH',codeHash:hash(i),snapshot:{id:'s'+i},audit:a,upgradedSinceAudit:u});
const changed=(i,a,u={value:true,observedBlock:null,source:'RUNTIME_HASH'})=>({address:'0x'+String(i).repeat(40),context:'0x'+String(i).repeat(40),selector:'0x12345678',state:'CHANGED',currentMatch:'CHANGED',codeHash:hash(i),previousReview:{id:'p'+i},audit:a,upgradedSinceAudit:u});
const unknown=i=>({address:'0x'+String(i).repeat(40),context:'0x'+String(i).repeat(40),selector:'0x12345678',state:'UNKNOWN',codeHash:hash(i),upgradedSinceAudit:null});
const proof=(components,extra={})=>({components,traceFrames:components.map(c=>({address:c.address,context:c.context,input:c.selector,depth:0})),traceComplete:true,...extra});
test('all six lines from signed fields: audited by, implementation match, upgraded since audit, open findings',()=>{
 const s=auditSummary(proof([covered(1,audit('Alpha',{findingsOpen:{critical:0,high:1,medium:2,low:3}})),covered(2,audit('Alpha',{findingsOpen:{critical:1,high:0,medium:0,low:0}}))]));
 assert.equal(s.changed,false);
 assert.deepEqual(s.auditedBy,['Alpha · Alpha report · commit abcdef012345 · 2026-03-04'],'one line per distinct firm');
 assert.deepEqual(s.lines,[{label:'Audited by',value:'Alpha · Alpha report · commit abcdef012345 · 2026-03-04'},{label:'Implementation matches audited build',value:'yes'},{label:'Upgraded since audit',value:'no'},{label:'Open findings at audit release',value:'C 1 / H 1 / M 2 / L 3'}]);
});
// AC31 (unit): proof.firmReleases add an "Audited by" verdictLine for contracts not already shown as component audits, and set
// hasReleasedAudit. A MATCHES Aave V4 item reads "live code matches audited commit"; a NOT_CHECKED item reads "code match not checked".
const firmRelease=over=>({releaseId:'r1',firmId:'f1',firmName:'ChainSecurity',reportTitle:'Aave V4 audit',reportUri:'https://example.invalid/a.pdf',auditedCommit:'cdacec509e4f'.padEnd(40,'0'),verifiedCommit:'cdacec509e4f'.padEnd(40,'0'),auditDate:'2026-03-23',contractAddress:'0x'+'7'.repeat(40),codeAddress:'0x'+'8'.repeat(40),matchStatus:'MATCHES',reasonCode:null,upgradedSinceAudit:{value:false,observedBlock:null},findingsOpen:{critical:0,high:0,medium:0,low:0},releasedAt:'2026-10-20T10:00:00.000Z',...over});
test('firm auto-releases add an Audited by line and set hasReleasedAudit (AC31)',()=>{
 const matches=auditSummary({components:[],firmReleases:[firmRelease()]});
 assert.equal(matches.hasReleasedAudit,true);
 const line=matches.lines.find(l=>l.label==='Audited by');
 assert.match(line.value,/^Audited by ChainSecurity · commit cdacec509e4f · live code matches audited commit/);
 assert.doesNotMatch(line.value,/Human/);
 const notChecked=auditSummary({components:[],firmReleases:[firmRelease({matchStatus:'NOT_CHECKED',reasonCode:'NO_VERIFIED_SOURCE',verifiedCommit:null,findingsOpen:null})]});
 assert.match(notChecked.lines.find(l=>l.label==='Audited by').value,/code match not checked/);
 assert.equal(auditSummary({components:[]}).hasReleasedAudit,false);
});
test('firms are grouped; a CHANGED component keeps its previous audit and makes the badge, match=no and upgraded=yes',()=>{
 const s=auditSummary(proof([covered(1,audit('Alpha')),changed(2,audit('Beta'),{value:true,observedBlock:19000001,source:'UPGRADE_NOTICE'}),changed(3,audit('Beta'),{value:true,observedBlock:19000000,source:'CONTINUITY'})]));
 assert.equal(s.changed,true);assert.equal(s.auditedBy.length,2);assert.match(s.auditedBy[1],/^Beta · /);
 assert.equal(s.implementationMatch,'no');assert.equal(s.upgradedSinceAudit,'yes (first observed at block 19000000)');
 assert.equal(auditSummary(proof([changed(2,audit('Beta'))])).upgradedSinceAudit,'yes (block not recorded)');
});
test('missing or partial evidence is unknown or not established, never yes',()=>{
 const none=auditSummary(proof([unknown(1)]));
 assert.deepEqual(none.lines,[{label:'Audited by',value:'not established'},{label:'Implementation matches audited build',value:'unknown'},{label:'Upgraded since audit',value:'unknown'},{label:'Open findings',value:'not established'}]);
 const mixed=auditSummary(proof([covered(1,audit('Alpha',{findingsOpen:{critical:0,high:0,medium:0,low:0}})),covered(2,audit('Gamma'),{value:null,observedBlock:null,source:'RUNTIME_HASH'})]));
 assert.equal(mixed.upgradedSinceAudit,'unknown');assert.equal(mixed.openFindings,null);assert.deepEqual(mixed.lines.at(-1),{label:'Open findings',value:'not established'});
 const excluded=auditSummary(proof([{...covered(1,audit('Alpha')),state:'UNKNOWN',coverageLevel:'EXPLICITLY_OUT_OF_SCOPE'}]));assert.equal(excluded.implementationMatch,'unknown');
 assert.deepEqual(auditSummary(null).auditedBy,[]);
});
test('firm-reported lines are muted text and never change the verdict or any summary line',()=>{
 const base=proof([covered(1,audit('Alpha'))]),withFirm={...base,firmReported:[{firmName:'Candidate Firm',auditedCommit:'f'.repeat(40),contractAddress:'0x'+'1'.repeat(40),submittedAt:'2026-10-20T00:00:00.000Z'}]};
 const a=auditSummary(base),b=auditSummary(withFirm);
 assert.deepEqual(b.firmReported,['Firm-reported, not verified by PoA: Candidate Firm, commit ffffffffffff']);
 assert.deepEqual(b.lines,a.lines);assert.deepEqual(reviewCoverage(withFirm),reviewCoverage(base));
});
test('unknown-contract facts only when no component has review evidence; never FULLY; source verified is not audited',()=>{
 const proxy={...unknown(1),address:'0x'+'2'.repeat(40),sourceStatus:'SOURCE_VERIFIED'};
 const facts=unknownContractFacts(proof([proxy,{...unknown(3),codeHash:undefined}]));
 assert.equal(reviewCoverage(proof([proxy])).verdict,'UNKNOWN');assert.notEqual(reviewCoverage(proof([proxy,{...unknown(3),codeHash:undefined}])).verdict,'FULLY_REVIEW_COVERED');
 assert.deepEqual(facts.contracts,[{context:'0x'+'1'.repeat(40),address:'0x'+'2'.repeat(40),implementation:'0x'+'2'.repeat(40),reason:'no_released_review',sourceVerified:'yes'},{context:'0x'+'3'.repeat(40),address:'0x'+'3'.repeat(40),implementation:null,reason:'routing_unresolved',sourceVerified:'unknown'}]);
 assert.equal(unknownContractFacts(proof([covered(1,audit('Alpha'))])),null);
 assert.equal(unknownContractFacts(proof([unknown(1),changed(2,audit('Beta'))])),null);
});
// 0.10.0: auditSummary() data (also used by the Explorer API) is unchanged; the Snap renders it through
// web/released-audit.mjs with the decision-4 words.
import {releasedAuditRows} from '../../web/released-audit.mjs';
test('the Snap renders auditSummary() through the shared released-audit rows',()=>{
 const s=auditSummary(proof([covered(1,audit('Alpha',{findingsOpen:{critical:0,high:1,medium:2,low:3}})),covered(2,audit('Alpha',{findingsOpen:{critical:1,high:0,medium:0,low:0}}))]));
 assert.deepEqual(releasedAuditRows(s).map(r=>r.value),['Alpha · Alpha report · commit abcdef012345 · 2026-03-04','matches','no','C 1 / H 1 / M 2 / L 3']);
 assert.deepEqual(releasedAuditRows(auditSummary(proof([unknown(1)]))),[{label:'Audited by',value:'No released audit'}]);
 const c=auditSummary(proof([changed(2,audit('Beta'),{value:true,observedBlock:19000000,source:'CONTINUITY'})]));
 assert.deepEqual(releasedAuditRows(c).slice(1).map(r=>r.value),['not matched','yes (first observed at block 19000000)','not reported']);
});
