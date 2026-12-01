/**
 * @jest-environment ./e2e-task8/eip7702-environment.cjs
 */
// Review follow-up M1 in the built Snap (snaps-jest simulated wallet, MOCK preview server; not real MetaMask).
// The custom environment widens snaps-jest's transaction option struct (test-only) so a type-4 transaction with an
// authorizationList reaches the Snap.
const {installSnap}=require('@metamask/snaps-jest');
const H=require('./helpers.cjs');
let snap;
beforeAll(async()=>{await H.startServer();snap=await installSnap();});
afterAll(()=>H.stopServer());
const AUTH=[{chainId:'0x1',address:'0x'+'33'.repeat(20),nonce:'0x0',yParity:'0x1',r:'0x'+'1'.repeat(64),s:'0x'+'2'.repeat(64)}];
const last=async()=>(await H.requests()).at(-1).body;
test('M1 7702 authorizationList with unresolved delegated code: aggregate capped, no positive heading',async()=>{
 const h=await H.open(snap,'eip7702firm',{type:'0x4',authorizationList:AUTH});
 expect((await last()).tx.authorizationList).toEqual(AUTH);
 const s=H.text(h.ui());
 expect(s).toContain('Unable to verify complete coverage');expect(s).not.toContain('Review evidence available at stated scope');
 expect(s).toContain('EIP-7702 authorization present: delegated code is not verified by this preview.');
 expect(s).toContain('2 observed EVM frames | 1 with applicable evidence | 1 unresolved');
 const w=await H.click(h,'poa8:why');expect(H.text(w)).toContain('delegated code was not resolved to an exact runtime');
 await H.click(h,'poa8:summary');await H.click(h,'poa8:tree');const f=await H.click(h,'poa8:frame:1');expect(H.text(f)).toContain('Delegated code not resolved; no earlier review is borrowed.');expect(H.text(f)).not.toContain('Firm-attested function scope');
});
test('M1 7702 authorizationList with exact delegated code keeps the Task 7 aggregate',async()=>{
 const h=await H.open(snap,'eip7702exact',{type:'0x4',authorizationList:AUTH});
 expect(H.text(h.ui())).toContain('Review evidence available at stated scope');
});
