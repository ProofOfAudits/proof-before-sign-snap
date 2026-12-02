import {test} from 'node:test';import {readFileSync,existsSync} from 'node:fs';import assert from 'node:assert/strict';
import {callEvidenceModel,callEvidenceRows,callEvidenceSummary,unavailableText,CALL_EVIDENCE_STATUSES,CALL_EVIDENCE_SCHEMA,SHOWN_LABELS,SHOWN_GLYPHS,SHOWN_ORDER,SHOWN_COLORS,SAME_CODE_NOTES,DRAFT_NOTE,shownStatus,shownCounts} from '../../web/call-evidence-view.mjs';
import {AAVE_RECORD,FIRM_A,FIRM_B,STATUS_PLAN,syntheticCallEvidence} from './call-evidence-fixture.mjs';
// The model is built only from proof.callEvidence + proof.traceFrames. The evidence here is SYNTHETIC test data over
// the 14 recorded production frames of aave-v3-supply-usdc (call-evidence-fixture.mjs).
const clone=v=>JSON.parse(JSON.stringify(v));
const base=()=>{const proof=clone(AAVE_RECORD.body);delete proof.runtimeProof;proof.callEvidence=syntheticCallEvidence(proof);return proof;};
test('fixture: 14 recorded frames, all four statuses present',()=>{
 const p=base();assert.equal(p.traceFrames.length,14);assert.equal(CALL_EVIDENCE_SCHEMA,'poa-call-evidence-v1');
 for(const s of CALL_EVIDENCE_STATUSES)assert.ok(STATUS_PLAN.includes(s),s);
});
test('a valid synthetic callEvidence is accepted; rows are in execution order with the shown labels',()=>{
 const p=base(),m=callEvidenceModel(p);
 assert.equal(m.available,true);assert.deepEqual(m.counts,{total:14,byteMatch:1,inScope:5,noAudit:4,notChecked:4});assert.deepEqual(m.shownCounts,{sameCode:1,notConfirmed:5,earlierVersion:0,noReport:4,external:0,notChecked:4,library:0});assert.deepEqual(m.reviewers,[FIRM_A,FIRM_B]);
 const rows=callEvidenceRows(m);assert.equal(rows.length,14);
 rows.forEach((r,i)=>{const f=p.traceFrames[i];
  assert.equal(r.title,'↳ '.repeat(Math.min(f.depth,6))+'Call '+(i+1)+' · '+p.callEvidence.calls[i].contractName+' · '+p.callEvidence.calls[i].functionShort);
  const key={'byte-match':'same-code','in-scope':'not-confirmed','no-audit':'no-report','not-checked':'not-checked'}[STATUS_PLAN[i]];
  assert.ok(r.lines[0].startsWith(SHOWN_GLYPHS[key]+' '+SHOWN_LABELS[key]+' · '),r.lines[0]);
  assert.notEqual(r.tone,'success');assert.equal(r.tone,key==='same-code'?'default':'warning');
 });
 assert.equal(rows[1].lines[0],'✓ Audited, same code · '+FIRM_B+', '+FIRM_A);assert.equal(rows[1].lines[1],'Reason: Byte-for-byte match');
 assert.equal(rows[0].lines[0],'? Audit found, code not confirmed · '+FIRM_A);assert.equal(rows[0].lines[1],'Reason: Audit credit, code comparison not recorded yet');
 assert.equal(rows[3].lines[0],'⊘ No report found yet · No firm');assert.equal(rows[3].lines[1].startsWith('Reason:'),false);assert.equal(rows[5].lines[0],'○ Not checked · No firm');
 assert.ok(rows[1].lines.includes('Commit '+'e'.repeat(40)+' · runtime 0x'+'f'.repeat(64)));
 assert.ok(rows[0].lines.includes('File: src/Synthetic0.sol · page 2'));assert.ok(rows[0].lines.some(l=>l.startsWith('Quote: “SYNTHETIC test quote')));
 assert.ok(rows[0].lines.includes('Document SHA-256: '+'a'.repeat(64)));assert.ok(rows[0].lines.includes('Report: https://example.invalid/synthetic-report-a.pdf'));
 assert.ok(rows[1].lines.includes('Code 0x4295fe69b3e978eb511e4558b4407ad871612fcb · storage 0x87870bca3f3fd6335c3f4ce8392d69350b4fa4e2'));
 // The only permitted "audited" words are the two exact labels; the fixture's synthetic notes never say verified or safe.
 const text=JSON.stringify(rows).replaceAll('Audited, same code','').replaceAll('Audited earlier version, code changed','');assert.doesNotMatch(text,/\baudited\b|\bverified\b|\bsafe\b|unaudited|In audit scope|No audit found/i);
});
test('each source row names its basis and reviewed version; a commit stands in for a missing version; not recorded only when neither is; status lines unchanged',()=>{
 const p=base(),rows=callEvidenceRows(callEvidenceModel(p));
 // Scope source with a reviewed commit and no version note: the commit is the reviewed version.
 assert.ok(rows[0].lines.includes('Basis: file named in the report\'s scope list'));assert.ok(rows[0].lines.includes('Reviewed: commit '+'c'.repeat(12)));
 assert.ok(!rows[0].lines.includes('Reviewed: not recorded'));
 const b=base(),bm=b.callEvidence.calls[1].sources.find(s=>s.kind==='byte-match');bm.reviewedVersion=null;
 assert.ok(callEvidenceRows(callEvidenceModel(b))[1].lines.includes('Reviewed: commit '+'e'.repeat(12)));
 const z=base();Object.assign(z.callEvidence.calls[0].sources[0],{reviewedCommit:null,reviewedVersion:null});
 assert.ok(callEvidenceRows(callEvidenceModel(z))[0].lines.includes('Reviewed: not recorded'));
 assert.ok(rows[1].lines.includes('Reviewed: v1'));assert.ok(!rows[1].lines[0].includes('Reviewed'));
 const q=base();q.callEvidence.calls[0].sources[0].basis='finding';q.callEvidence.calls[0].sources[0].reviewedVersion='V3.0 (SYNTHETIC)';
 const r=callEvidenceRows(callEvidenceModel(q))[0].lines;assert.equal(r[0],'? Audit found, code not confirmed · '+FIRM_A);
 assert.ok(r.includes('Basis: named in a finding'));assert.ok(r.includes('Reviewed: V3.0 (SYNTHETIC)'));
 const n=base();n.callEvidence.calls[0].sources[0].basis=null;assert.ok(callEvidenceRows(callEvidenceModel(n))[0].lines.includes('Basis: not recorded'));
});
test('long quotes are cut at 180 characters and omitted sources are counted',()=>{
 const p=base();p.callEvidence.calls[0].sources[0].quote='q'.repeat(400);p.callEvidence.calls[0].sourcesOmitted=3;
 const rows=callEvidenceRows(callEvidenceModel(p));
 assert.ok(rows[0].lines.includes('Quote: “'+'q'.repeat(180)+'…”'));assert.ok(rows[0].lines.includes('+3 more sources in the Passport'));
});
test('missing field and server UNAVAILABLE are unavailable with their reason; rows are empty',()=>{
 const p=base();delete p.callEvidence;assert.deepEqual(callEvidenceModel(p),{available:false,reason:'missing'});assert.deepEqual(callEvidenceRows(callEvidenceModel(p)),[]);
 for(const reason of ['evidence_data_unavailable','trace_unavailable','size_limit','evaluation_failed']){
  const u=base();u.callEvidence={...u.callEvidence,status:'UNAVAILABLE',reason,counts:null,reviewers:[],calls:[],excluded:[]};
  assert.deepEqual(callEvidenceModel(u),{available:false,reason});assert.ok(unavailableText(reason).length>10);
 }
 const bad=base();bad.callEvidence={...bad.callEvidence,status:'UNAVAILABLE',reason:'size_limit'};assert.equal(callEvidenceModel(bad).reason,'invalid','UNAVAILABLE with calls is malformed');
 assert.deepEqual(callEvidenceSummary(callEvidenceModel(p)),{available:false,reason:'missing'});
});
const mutations={
 'missing top-level field':e=>{delete e.dataSha256;},
 'extra top-level key':e=>{e.extra=true;},
 'extra call key':e=>{e.calls[0].extra=1;},
 'extra source key':e=>{e.calls[0].sources[0].extra=1;},
 'wrong schema':e=>{e.schemaVersion='poa-call-evidence-v2';},
 'wrong method':e=>{e.method='ai';},
 'unknown status':e=>{e.calls[3].status='audited';},
 'wrong counts':e=>{e.counts.noAudit++;},
 'wrong total':e=>{e.counts.total=13;},
 'wrong reviewers':e=>{e.reviewers=[FIRM_B,FIRM_A];},
 'extra reviewer':e=>{e.reviewers.push('Another firm');},
 'wrong per-call firms':e=>{e.calls[1].firms=[FIRM_A,FIRM_B];},
 'sources on no-audit':e=>{e.calls[3].sources=[structuredClone(e.calls[0].sources[0])];e.calls[3].firms=[FIRM_A];},
 'sources on not-checked':e=>{e.calls[5].sources=[structuredClone(e.calls[0].sources[0])];},
 'in-scope without sources':e=>{e.calls[0].sources=[];e.calls[0].firms=[];},
 'byte-match not first':e=>{e.calls[1].sources.reverse();e.calls[1].firms.reverse();},
 'in-scope with a byte-match source':e=>{e.calls[0].sources[0]=structuredClone(e.calls[1].sources[0]);e.calls[0].firms=[FIRM_B];},
 'byte-match source with a quote':e=>{e.calls[1].sources[0].quote='x';},
 'release approvals 1':e=>{e.release.approvals=1;},
 'release released true':e=>{e.release.released=true;},
 'release required 1':e=>{e.release.required=1;},
 'index mismatch':e=>{e.calls[2].index=20;},
 'duplicate index':e=>{e.calls[2].index=1;},
 'calls out of order':e=>{[e.calls[2],e.calls[3]]=[e.calls[3],e.calls[2]];},
 'address mismatch':e=>{e.calls[2].address='0x'+'1'.repeat(40);},
 'context mismatch':e=>{e.calls[1].context=e.calls[1].address;},
 'selector mismatch':e=>{e.calls[0].selector='0x00000000';},
 'upper-case address':e=>{e.calls[0].address=e.calls[0].address.toUpperCase().replace('0X','0x');},
 'missing call':e=>{e.calls.pop();e.counts.total--;e.counts.noAudit--;},
 'non-hex document sha':e=>{e.calls[0].sources[0].documentSha256='z'.repeat(64);},
 'short document sha':e=>{e.calls[0].sources[0].documentSha256='a'.repeat(63);},
 'http url':e=>{e.calls[0].sources[0].url='http://example.invalid/report.pdf';},
 'non-integer depth':e=>{e.calls[0].depth=0.5;},
 'oversize quote':e=>{e.calls[0].sources[0].quote='q'.repeat(2001);},
 'too many sources':e=>{e.calls[0].sources=Array(9).fill(e.calls[0].sources[0]);},
 'counts null while AVAILABLE':e=>{e.counts=null;},
 'reason while AVAILABLE':e=>{e.reason='size_limit';},
};
for(const [name,mutate] of Object.entries(mutations))test('rejects: '+name,()=>{
 const p=base();mutate(p.callEvidence);const m=callEvidenceModel(p);
 assert.deepEqual(m,{available:false,reason:'invalid'});assert.deepEqual(callEvidenceRows(m),[]);
});
test('rejects when the signed trace frames do not match the call list',()=>{
 const p=base();p.traceFrames=p.traceFrames.slice(0,13);assert.equal(callEvidenceModel(p).reason,'invalid');
 const q=base();delete q.traceFrames;assert.equal(callEvidenceModel(q).reason,'invalid');
});
test('excluded frames are bound by index and address and counted separately',()=>{
 const p=base(),e=p.callEvidence,gone=e.calls.splice(13,1)[0];e.counts.total--;e.counts.noAudit--;
 e.excluded=[{index:13,address:gone.address,reason:'no code'}];
 const m=callEvidenceModel(p);assert.equal(m.available,true);assert.equal(callEvidenceSummary(m).excludedCount,1);
 e.excluded[0].address='0x'+'2'.repeat(40);assert.equal(callEvidenceModel(p).reason,'invalid');
});

// Display classification of every signed group over the unchanged schema.
const call=(over={})=>({status:'in-scope',weak:undefined,note:'SYNTHETIC test note.',protocolName:'P',sources:[{kind:'scope',basis:'scope-list'}],...over});
test('shownStatus classifies every group',()=>{
 const k=c=>{const x=shownStatus(c);return x.key+'|'+x.reason+'|'+x.library;};
 assert.equal(k(call({status:'byte-match',sources:[{kind:'byte-match',basis:null}]})),'same-code|Byte-for-byte match|false');
 assert.equal(k(call({weak:'earlier-version'})),'earlier-version|Audited, code changed since|false');
 assert.equal(k(call({weak:'commit-not-public'})),"not-confirmed|Audit reported, can't verify code|false");
 assert.equal(k(call({weak:'inferred'})),'not-confirmed|Audit likely covers it|false');
 for(const n of SAME_CODE_NOTES)assert.equal(k(call({note:'A reviewed it. '+n})),'same-code||false');
 assert.equal(k(call({note:SAME_CODE_NOTES[0]+' '+DRAFT_NOTE})),'same-code|draft report|false');
 assert.equal(k(call()),'not-confirmed|Audit credit, code comparison not recorded yet|false');
 assert.equal(k(call({sources:[{kind:'scope',basis:'scope-folder'},{kind:'scope',basis:'contract-named'}]})),'not-confirmed|Audit credit, code comparison not recorded yet · covered by a folder, import or contract name, not by the file name|false');
 assert.equal(k(call({sources:[{kind:'scope',basis:'scope-folder'},{kind:'scope',basis:'scope-list'}]})),'not-confirmed|Audit credit, code comparison not recorded yet|false');
 assert.equal(k(call({sources:[{kind:'scope',basis:'library-same-version'}],note:SAME_CODE_NOTES[1]})),'same-code||true');
 assert.equal(k(call({status:'no-audit',sources:[]})),'no-report||false');
 assert.equal(k(call({status:'no-audit',protocolName:null,sources:[]})),'external||false');
 assert.equal(k(call({status:'not-checked',sources:[]})),'not-checked||false');
 assert.equal(k(call({status:'not-checked',protocolName:null,sources:[]})),'external||false');
});
test('rows show the Library tag and the draft reason; summary carries shownCounts',()=>{
 const p=base(),c=p.callEvidence.calls[0];c.sources[0].basis='library-same-version';c.note=SAME_CODE_NOTES[0]+' '+DRAFT_NOTE;
 p.callEvidence.calls[3].protocolName=null;p.callEvidence.calls[5].protocolName=null;
 const m=callEvidenceModel(p),rows=callEvidenceRows(m);
 assert.equal(rows[0].lines[0],'✓ Audited, same code · Library · '+FIRM_A);assert.equal(rows[0].lines[1],'Reason: draft report');assert.equal(rows[0].tone,'default');
 assert.equal(rows[3].lines[0],'↗ External contract · No firm');assert.equal(rows[3].tone,'default');
 assert.deepEqual(callEvidenceSummary(m).shownCounts,{sameCode:2,notConfirmed:4,earlierVersion:0,noReport:3,external:2,notChecked:3,library:1});
 assert.deepEqual(shownCounts(m.calls),m.shownCounts);
});
test('the display order, glyphs and colours match the spec and are distinct',()=>{
 assert.deepEqual(SHOWN_ORDER,['same-code','not-confirmed','earlier-version','no-report','external','not-checked']);
 assert.deepEqual(SHOWN_ORDER.map(k=>SHOWN_LABELS[k]),['Audited, same code','Audit found, code not confirmed','Audited earlier version, code changed','No report found yet','External contract','Not checked']);
 assert.deepEqual(SHOWN_ORDER.map(k=>SHOWN_GLYPHS[k]),['✓','?','◐','⊘','↗','○']);
 assert.deepEqual(SHOWN_ORDER.map(k=>SHOWN_COLORS[k]),['success','warning','error','error','alternative','muted']);
});
// The analyzer source is private and is not part of the public source tree, so this check runs only in the private tree.
const analyzerSource=new URL('../../src/call-evidence.ts',import.meta.url);
test('the analyzer wording that the Snap reads as same code is unchanged in src/call-evidence.ts',{skip:!existsSync(analyzerSource)&&'src/call-evidence.ts is not in the public source tree'},()=>{
 const src=readFileSync(analyzerSource,'utf8');
 for(const n of [...SAME_CODE_NOTES,DRAFT_NOTE])assert.ok(src.includes(JSON.stringify(n)),n);
});

// Forbidden phrases: none may appear in rendered rows or in the built Snap bundle.
const FORBIDDEN=[/unaudited/i,/not audited/i,/In audit scope/,/No audit found/,/the deployed code was not compared/i];
test('no rendered row and no bundled Snap text uses the old statuses or says unaudited',()=>{
 const p=base();p.callEvidence.calls[0].weak='x';
 const variants=[base()];
 for(const weak of ['earlier-version','commit-not-public','inferred']){const q=base();q.callEvidence.calls[0].weak=weak;q.callEvidence.calls[0].sources[0].weak=weak;variants.push(q);}
 for(const v of variants){const text=JSON.stringify(callEvidenceRows(callEvidenceModel(v)));for(const re of FORBIDDEN)assert.doesNotMatch(text,re);}
 // "not audited" remains in source-verification and market-parameter strings, which are about source or chain reads, not call evidence (out of scope).
 const bundle=readFileSync(new URL('../dist/bundle.js',import.meta.url),'utf8').replaceAll('"), not audited"','").').replaceAll(', not audited"','"').replaceAll('read from the chain, not audited.','read from the chain.');
 for(const re of FORBIDDEN)assert.doesNotMatch(bundle,re,String(re));
});
test('weak credits show their reason lines and the Audited earlier version label',()=>{
 const q=base();for(const [i,weak] of [[0,'earlier-version'],[2,'commit-not-public'],[6,'inferred']]){q.callEvidence.calls[i].weak=weak;q.callEvidence.calls[i].sources[0].weak=weak;}
 const rows=callEvidenceRows(callEvidenceModel(q));
 assert.equal(rows[0].lines[0],'◐ Audited earlier version, code changed · '+FIRM_A);assert.equal(rows[0].lines[1],'Reason: Audited, code changed since');assert.equal(rows[0].tone,'warning');
 assert.equal(rows[2].lines[1],"Reason: Audit reported, can't verify code");assert.equal(rows[6].lines[1],'Reason: Audit likely covers it');
 assert.ok(rows[0].lines.includes('Basis: file named in the report\'s scope list · an earlier version was reviewed'));
});
