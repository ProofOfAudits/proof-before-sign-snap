import {test} from 'node:test';import assert from 'node:assert/strict';
import {scenario} from './poa-helpers.mjs';
import {claim,wide,A} from './poa-mock-fixtures.mjs';
import {elements,textOf,buttonNames,buttonLabels,walk} from './poa-load.mjs';
// Every Task 8 screen, rendered from MOCK fixtures, for the wording/button/structure rules.
async function allScreens(){
 const s=await scenario({frames:[{ta:[]},{ta:[0],callType:'DELEGATECALL',codeAddress:A.impl,storageContextAddress:A.proxy,sourceAttributions:[{kind:'pc_source_attributed',functionId:'fn:<script>',proofRefs:[]}]},{ta:[1]}],
  t7:{results:[{frames:[0],verdict:'firm_attested_function',claims:[claim({firmId:'firm-1',findings:[{findingId:'C-1',severity:'critical',state:'open',recheckProofRefs:[]}]}),claim({claimId:'c2',auditReportId:'r2',firmId:'firm-2',result:'inapplicable',exclusions:['fn:x']})]},{frames:[1],verdict:'changed'},{frames:[2],verdict:'unable_to_verify'}]}});
 const p=s.poa,d=s.display;const out={summary:p.summaryScreen(d,false),tree:p.treeScreen(d,0,10,false),why:p.whyScreen(d,false),evidence:p.evidenceScreen(d,false),home:p.previewPrivacySection()};
 d.frames.forEach((f,i)=>{out['frame'+i]=p.frameScreen(f,false);out['source'+i]=p.sourceScreen(f,false);out['proofs'+i]=p.proofsScreen(d,f,[],[],false);f.claims.forEach((_,c)=>{out[`claim${i}.${c}`]=p.claimScreen(d,f,c,[],[],false);});});
 for(const k of ['timeout','http','CHAIN_UNSUPPORTED','TX_MALFORMED','ERC4337_USEROP_NOT_RAW_TX','SCHEMA_INCOMPATIBLE','INPUT_HASH_MISMATCH','SESSION_EXPIRED','internal'])out['fallback-'+k]=p.fallbackScreen(k,{retryable:true,fixture:false});
 const stale=await scenario({t7:{results:[{frames:[0],verdict:'firm_attested_function'}],snapshot:{fences:['f:1']}}});out.staleSummary=stale.poa.summaryScreen(stale.display,false);
 return {s,out};
}
test('T8-057 no Sign/Reject/Confirm/Cancel button names or labels in any panel',async()=>{const {out}=await allScreens();
 for(const [k,ui] of Object.entries(out)){for(const n of buttonNames(ui))assert.match(n,/^poa8:/,k);for(const l of buttonLabels(ui))assert.doesNotMatch(l,/\b(sign|reject|confirm|cancel|approve|send)\b/i,k+': '+l);}});
test('T8-057 forbidden wording: no safe, 100%, audited blanket claim, no risk on any Task 8 screen',async()=>{const {out}=await allScreens();
 for(const [k,ui] of Object.entries(out)){const t=textOf(ui);assert.doesNotMatch(t,/\bsafe\b|100%|\baudited\b|no risk|safe to sign/i,k);}});
test('T8-063 title with tags/script rendered as literal Text',async()=>{
 const s=await scenario({t7:{results:[{frames:[0],verdict:'firm_attested_function',claims:[claim({firmId:'</Text><Button_name=x>'.replace(/[<>]/g,'_')})]}]},frames:[{ta:[],functionResolution:{kind:'exact_verified_abi_selector_match',canonicalSignature:'</Text><Button name="poa8:retry">x</Button><script>alert(1)</script>',selector:'0x12345678',confidenceReasons:[],proofRefs:[]}}]});
 const ui=s.poa.frameScreen(s.display.frames[0],false);let types=new Set();walk(ui,n=>types.add(n.type));
 assert.ok(!types.has('script'));assert.match(textOf(ui),/<\/Text><Button name="poa8:retry">x<\/Button><script>/);assert.deepEqual(buttonNames(ui).filter(n=>n==='poa8:retry'),[]);
 for(const t of elements(ui,'Text'))walk(t.props.children,n=>assert.ok(n.type==='#text'||n.type==='Link',n.type));
 assert.equal(s.poa.clean('a\u202eb\u0000c'),'abc');});
test('T8-071 T8-072 every status has a text label (no color-only meaning)',async()=>{const {out}=await allScreens();
 assert.match(textOf(out.summary),/Unable to verify complete coverage|Coverage incomplete|Review evidence available/);assert.match(textOf(out.summary),/Open serious finding/);
 for(const [k,ui] of Object.entries(out))for(const t of elements(ui,'Text'))if(t.props.color&&t.props.color!=='muted')assert.fail(k+' uses color '+t.props.color);
 for(const r of (await allScreens()).s.poa.treePage((await allScreens()).s.display,0,10).rows)assert.ok(r.scope.length>0);});
test('T8-073 every Button has visible text label',async()=>{const {out}=await allScreens();for(const [k,ui] of Object.entries(out))for(const l of buttonLabels(ui))assert.ok(l.trim().length>=3,k);});
test('T8-075 responses never include severity',async()=>{const {out}=await allScreens();for(const ui of Object.values(out))assert.doesNotMatch(JSON.stringify(ui),/"severity":"critical"/);
 for(const b of elements(out.summary,'Banner'))assert.equal(b.props.severity,'warning');});
test('T8-014 the Why page states that the preview response is not signed',async()=>{const {out}=await allScreens();assert.match(textOf(out.why),/Preview service response · not signed/);});
test('T8-079 home privacy section renders',async()=>{const {s}=await allScreens();const t=textOf(s.poa.previewPrivacySection());assert.match(t,/keeps no copy of your transactions/);});
test('T8-081 install/update/home copy discloses unsigned tx egress',async()=>{const {s}=await allScreens();assert.match(s.poa.PRIVACY_TEXT,/unsigned fields .* are sent to the POA preview service and its infrastructure providers/);});
test('T8-057 the first screen shows simulation disclaimer and points to MetaMask for the decision',async()=>{const {out}=await allScreens();assert.match(textOf(out.summary),/This is a simulation; inclusion state may differ\. MetaMask itself controls/);void wide;});
