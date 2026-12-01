// @metamask/snaps-jest against a locally running firm-auto-release runtime (POA_FIRM_RELEASES=true), driven by
// scripts/firm-autorelease-local.ts in full mode. It installs the local-runtime build and sends a
// supply(uint256,uint256,address) call to the seeded Aave V4 Spoke proxy, then writes the signature panel text
// to $TASK/evidence/panel-aave-v4.txt so the later E2E stage can inspect the released-audit rendering.
//
// PIPELINE acceptance only, and skipped unless POA_FIRM_E2E=1 (the driver sets it with the proxy address and the
// runtime origin). It is never an installed-MetaMask delivery test and never connects to production.
const fs=require('node:fs');
const path=require('node:path');
const {installSnap}=require('@metamask/snaps-jest');
jest.setTimeout(120000);

const env=process.env.POA_FIRM_E2E?JSON.parse(process.env.POA_FIRM_E2E):null;
const run=env?describe:describe.skip;
// supply(uint256,uint256,address) selector = keccak256(signature)[:4].
const SELECTOR='0x852a56a5';
const word=v=>v.replace(/^0x/,'').padStart(64,'0');
const SPOKE=(env&&env.spoke)||'0x94e7a5dcbe816e498b89ab752661904e2f56c485';
const data=SELECTOR+word('64')+word('0')+word('f325666f330817319dacaaaa4d4e1e1aa705f20c');
const text=ui=>JSON.stringify(ui.content);
const EVIDENCE=path.resolve(__dirname,'../../../../.agents/tasks/poa-firm-autorelease/evidence/panel-aave-v4.txt');

run('firm auto-release: the signature panel shows the released firm audit with its code-match status',()=>{
  test('supply(...) to the Aave V4 Spoke shows an "Audited by" firm line, never a bare "audited"',async()=>{
    const {onSignature,onTransaction}=await installSnap();
    const handler=onSignature||onTransaction;
    const response=await handler({chainId:'eip155:1',from:'0xf325666f330817319dacaaaa4d4e1e1aa705f20c',to:SPOKE,value:'0x0',data});
    const screen=text(response.getInterface());
    fs.mkdirSync(path.dirname(EVIDENCE),{recursive:true});
    fs.writeFileSync(EVIDENCE,screen);
    expect(screen).toContain('Audited by');
    // The verdict must state the match status honestly; a bare "audited" with no match status is never shown.
    expect(screen).toMatch(/live code matches audited commit|code match not checked|live code does NOT match audited commit|code matched .* at release/);
  });
});
